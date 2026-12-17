import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const _meta = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {}
}
const request = (id: number | string, method: string, params: object = {}) =>
  ({ jsonrpc: '2.0', id, method, params })
const call = (id: number, name: string, args: unknown = {}) =>
  request(id, 'tools/call', { _meta, name, arguments: args })
const initialize = (protocolVersion: string) => request(1, 'initialize', {
  protocolVersion, capabilities: {}, clientInfo: { name: 'fixture', version: '1.0' }
})
const initialized = { jsonrpc: '2.0', method: 'notifications/initialized' }

function exchange(messages: unknown[], replaceDirectory = false) {
  const workspace = realpathSync(mkdtempSync(join(tmpdir(), 'design-loop-mcp-')))
  const root = join(workspace, 'product')
  try {
    mkdirSync(root)
    const entry = new URL('../../apps/mcp/index.ts', import.meta.url).href
    const script = `
      import { serve } from ${JSON.stringify(entry)}
      import { mkdirSync, renameSync } from 'node:fs'
      let count = 0
      await serve(process.argv[1], async (tool, args) => {
        count++
        if (${replaceDirectory} && count === 1) {
          renameSync(process.argv[1], process.argv[1] + '.old')
          mkdirSync(process.argv[1])
        }
        if (tool === 'design') throw Error('PRIVATE BACKEND DETAIL')
        return { tool, args, count }
      })
    `
    const input = messages.map(m => typeof m === 'string' ? m : JSON.stringify(m)).join('\r\n') + '\n'
    const child = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script, root],
      { input, encoding: 'utf8', timeout: 15_000 })
    assert.equal(child.status, 0, child.stderr || child.error?.message)
    assert.ok(!child.stdout.includes(root) && !child.stdout.includes('PRIVATE BACKEND DETAIL'))
    assert.deepEqual(readdirSync(root), [])
    return child.stdout.trimEnd().split('\n').map(line => JSON.parse(line))
  } finally { rmSync(workspace, { recursive: true, force: true }) }
}

test('modern requests stand alone and discovery reports the supported versions and read-only tools', () => {
  const [direct, discover, list, mismatch, missing, ping] = exchange([
    call(0, 'impact', { target: 'src/Button.tsx#Button' }),
    request('d', 'server/discover', { _meta }),
    request(2, 'tools/list', { _meta }),
    request(3, 'tools/list', { _meta: { ..._meta, 'io.modelcontextprotocol/protocolVersion': '2099-01-01' } }),
    request(4, 'tools/list', { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } }),
    request(5, 'ping', { _meta })
  ])
  assert.equal(direct.id, 0)
  assert.equal(direct.result.resultType, 'complete')
  assert.deepEqual(JSON.parse(direct.result.content[0].text).args, { target: 'src/Button.tsx#Button' })
  assert.equal(discover.id, 'd')
  assert.equal(discover.result._meta['io.modelcontextprotocol/serverInfo'].name, 'design-loop')
  assert.ok(discover.result.capabilities.tools)
  assert.deepEqual(list.result.tools.map((x: {name: string}) => x.name).sort(),
    ['design', 'impact', 'recall', 'scan', 'status'])
  for (const tool of list.result.tools) {
    assert.equal(tool.inputSchema.additionalProperties, false)
    assert.equal(tool.annotations.readOnlyHint, true)
  }
  assert.equal(mismatch.error.code, -32022)
  assert.deepEqual(mismatch.error.data.supported, discover.result.supportedVersions)
  assert.equal(missing.error.code, -32602)
  assert.equal(ping.result.resultType, 'complete')
})

test('legacy stdio requires initialization and negotiates the requested or newest legacy revision', () => {
  for (const revision of ['2025-06-18', '2099-01-01']) {
    const [early, init, waiting, valid, unknown] = exchange([
      request(0, 'tools/list'), initialize(revision), request(2, 'tools/list'), initialized,
      request(3, 'tools/call', { name: 'recall', arguments: { terms: ['résumé'] } }),
      request(4, 'write')
    ])
    assert.ok(early.error && waiting.error)
    assert.equal(init.result.protocolVersion, revision === '2099-01-01' ? '2025-11-25' : revision)
    assert.deepEqual(JSON.parse(valid.result.content[0].text).args, { terms: ['résumé'] })
    assert.equal(unknown.error.code, -32601)
  }
})

test('restricted tool surface never forwards extra fields, invalid paths, writes or arbitrary commands', () => {
  const rejected = [
    call(1, 'init'), call(2, '__proto__'), call(3, 'scan', { root: '/other' }),
    call(4, 'status', { command: 'example' }), call(5, 'impact', { target: '../other' }),
    call(6, 'impact', { target: '/etc/file' }), call(7, 'impact', { target: 'C:\\other' }),
    call(8, 'impact', { target: 'src/../file' }), call(9, 'impact', { target: '' }),
    call(10, 'recall', { terms: [0] }), call(11, 'recall', { terms: ['a'.repeat(300)] }),
    call(12, 'impact', { target: 'src/A.ts', save: true }), call(13, 'status', null),
    request(14, 'tools/call', { _meta, name: 'scan', root: '/other' })
  ]
  const replies = exchange([...rejected, { ...call(100, 'scan'), id: undefined }, call(101, 'status'), call(102, 'design')])
  assert.equal(replies.length, rejected.length + 2)
  for (const reply of replies.slice(0, -2)) assert.ok(reply.error?.code === -32602 || reply.result?.isError)
  assert.equal(JSON.parse(replies.at(-2).result.content[0].text).count, 1)
  assert.equal(replies.at(-1).result.isError, true)
})

test('bad JSON, invalid envelopes and oversized frames do not desynchronize stdio', () => {
  const replies = exchange(['{', [], request(1.2, 'ping'), 'x'.repeat(1024 * 1024 + 1), call(9, 'scan')])
  assert.deepEqual(replies.map(r => r.error?.code), [-32700, -32600, -32600, -32700, undefined])
  assert.equal(replies.at(-1).id, 9)
})

test('an open connection refuses a replacement directory at the same path', () => {
  const [before, after] = exchange([call(1, 'scan'), call(2, 'status')], true)
  assert.equal(before.result.isError, false)
  assert.equal(after.result.isError, true)
  assert.match(after.result.content[0].text, /directory changed/)
})

test('bursts of tool requests are limited without blocking discovery', () => {
  const burst = Array.from({ length: 61 }, (_, i) => call(i, 'scan'))
  const results = exchange([...burst, request(61, 'server/discover', { _meta })])
  assert.equal(results[59].result.isError, false)
  assert.equal(results[60].result.isError, true)
  assert.ok(results[61].result.capabilities.tools)
})
