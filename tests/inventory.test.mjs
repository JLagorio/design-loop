import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const script = fileURLToPath(new URL('../skills/design-loop/scripts/inventory.mjs', import.meta.url))
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'unpublished-inventory-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const add = (name, content = 'secret-content') => {
    const path = join(root, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content)
  }
  const run = (...args) => {
    const result = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8' })
    assert.doesNotMatch(result.stdout + result.stderr, /unpublished|secret-content|hidden-name|confidential/)
    return result
  }
  const scan = () => {
    const result = run('--root', root)
    assert.equal(result.status, 0, result.stderr)
    return JSON.parse(result.stdout)
  }
  return { root, add, run, scan }
}

test('empty folder needs no repository, installation, or writes', t => {
  const { root, run, scan } = fixture(t)
  const report = scan()
  assert.equal(report.version, 1)
  assert.deepEqual(report.signals, [])
  assert.deepEqual(report.candidates, [])
  assert.equal(report.coverage.truncated, false)
  assert.deepEqual(JSON.parse(run().stdout), report)
  assert.deepEqual(readdirSync(root), [])
})

test('reports marker labels and both memory generations without executing or opening project sources', t => {
  const { add, scan, root } = fixture(t)
  add('package.json', '{"scripts":{"preinstall":"touch ran"}}')
  add('playwright.config.js', 'require("node:fs").writeFileSync("ran", "bad")')
  add('.env')
  add('.storybook/main.js')
  add('.design-loop/context.md')
  add('.design-loop/design/system.md')
  add('.design-loop/PRODUCT.md')
  add('.design-loop/DESIGN.md')
  const report = scan()
  assert.deepEqual(report.signals, ['browser-tests', 'legacy:context', 'legacy:system', 'local-memory',
    'manifest:node', 'memory:design', 'memory:product', 'storybook'])
  assert.equal(existsSync(join(root, 'ran')), false)
})

test('separates candidates and skips sensitive, generated, hidden and deeper directories', t => {
  const { add, scan } = fixture(t)
  add('apps/hidden-name/package.json')
  add('services/confidential/openapi.yaml')
  add('services/confidential/cmd/main.go')
  add('local-tool/Cargo.toml')
  for (const path of ['keys', '.git', 'node_modules', 'build', 'apps/secret-store', 'vault', 'a/b/c']) {
    add(path + '/pyproject.toml')
  }
  const report = scan()
  assert.deepEqual(report.candidates, [
    { id: 'candidate-1', group: 'apps', signals: ['manifest:node'] },
    { id: 'candidate-2', group: 'services', signals: ['commands', 'contract:api'] },
    { id: 'candidate-3', group: 'direct', signals: ['manifest:rust'] }
  ])
})

test('skips linked files, app roots and legacy memory links', { skip: process.platform === 'win32' }, t => {
  const { add, scan, root, run } = fixture(t)
  add('.elsewhere/Package.swift')
  add('.elsewhere/system.md')
  mkdirSync(join(root, '.design-loop'))
  mkdirSync(join(root, 'apps'))
  symlinkSync('.elsewhere/Package.swift', join(root, 'package.json'))
  symlinkSync('../.elsewhere', join(root, 'apps', 'linked'))
  symlinkSync('../.elsewhere', join(root, '.design-loop', 'design'))
  assert.deepEqual(scan().signals, ['group:apps', 'local-memory'])
  assert.deepEqual(scan().candidates, [])
  assert.equal(run('--root', 'apps/linked').status, 1)
})

test('signals limited coverage instead of claiming a complete scan', t => {
  const { root, scan, add } = fixture(t)
  const { limits } = scan()
  for (let i = 0; i < limits.directories + 2; i++) mkdirSync(join(root, 'sample-' + i))
  let report = scan()
  assert.equal(report.coverage.truncated, true)
  assert.equal(report.coverage.directories, limits.directories)
  for (let i = 0; i < limits.entriesPerDirectory + 1; i++) add('f-' + i)
  report = scan()
  assert.equal(report.coverage.truncated, true)
  assert.equal(report.coverage.entries, limits.entriesPerDirectory)
})

test('malformed arguments and inaccessible roots fail without printing paths', t => {
  const { add, run } = fixture(t)
  add('confidential.txt')
  assert.equal(run('--root', 'confidential.txt').status, 1)
  assert.equal(run('--root', 'hidden-name').status, 1)
  assert.equal(run('--root').status, 2)
  assert.equal(run('--unpublished').status, 2)
})
