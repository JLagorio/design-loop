// Single-product, stdio-only MCP. The CLI binds execute to the same canonical
// directory. Tool arguments are graph queries and never become filesystem paths.
import { once } from 'node:events'
import { lstatSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { stdin, stdout } from 'node:process'
import pkg from '../../package.json' with { type: 'json' }

type Fields = Record<string, unknown>
type Execute = (tool: string, args: Fields) => Promise<unknown>
const object = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const only = (record: Fields, ...fields: string[]) => Object.keys(record).every(k => fields.includes(k))
const serverInfo = { name: 'design-loop', version: pkg.version }
const capabilities = { tools: {} }
const modern = '2026-07-28'
const legacy = ['2025-11-25', '2025-06-18', '2025-03-26']
const supported = [modern, ...legacy]
const protocol = 'io.modelcontextprotocol/'
const maxBytes = 1024 * 1024
const target = /^(?!\/|[A-Za-z]:|.*:\/\/)(?!.*(?:^|\/)\.{1,2}(?:\/|$))(?=.*\S)[^\\\x00-\x1f\x7f]+$/
const term = /^(?=.*\S)[^\x00-\x1f\x7f]+$/

function tool(name: string, description: string, properties: Fields = {}, required: string[] = []) {
  return {
    name, description, inputSchema: { type: 'object', properties, required, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }
}

const tools = [
  tool('scan', 'Summarize the selected product’s source graph and analysis limits.'),
  tool('impact', 'Find reverse dependencies of a project-relative file or graph node ID.', {
    target: { type: 'string', minLength: 1, maxLength: 1024, pattern: target.source }
  }, ['target']),
  tool('design', 'Inspect static design signals in the selected product.'),
  tool('recall', 'Find matching project lesson IDs and scores, optionally filtered by search terms.', {
    terms: { type: 'array', maxItems: 16, items: { type: 'string', minLength: 1, maxLength: 128, pattern: term.source } }
  }),
  tool('status', 'Summarize project review IDs, kinds and states.')
]

function valid(name: string, args: Fields) {
  if (name === 'impact') return only(args, 'target') && typeof args.target === 'string' &&
    [...args.target].length <= 1024 && target.test(args.target)
  if (name === 'recall') return only(args, 'terms') && (args.terms === undefined ||
    (Array.isArray(args.terms) && args.terms.length <= 16 && args.terms.every(value =>
      typeof value === 'string' && [...value].length <= 128 && term.test(value))))
  return only(args)
}

// Bound partial frames before decoding. A malformed or oversized frame must
// not interfere with the next message on a long-lived client connection.
async function* frames() {
  let parts: Buffer[] = []
  let length = 0
  for await (const chunk of stdin) {
    let start = 0
    while (start < chunk.length) {
      const newline = chunk.indexOf(10, start)
      const end = newline === -1 ? chunk.length : newline
      length += end - start
      if (length <= maxBytes) parts.push(chunk.subarray(start, end))
      if (newline === -1) break
      yield length <= maxBytes ? Buffer.concat(parts, length) : null
      start = newline + 1
      parts = []
      length = 0
    }
  }
}

export async function serve(root: string, execute: Execute): Promise<void> {
  const path = resolve(root)
  const initial = lstatSync(path)
  if (!root.trim() || !initial.isDirectory())
    throw Error('Choose a canonical product directory')
  const canonical = realpathSync(path)
  let phase: 'new' | 'negotiated' | 'ready' = 'new'
  const calls: number[] = []

  async function handle(frame: Buffer | null) {
    let id: string | number | undefined
    const error = (code: number, message: string, data?: Fields) =>
      ({ jsonrpc: '2.0', id, error: { code, message, data } })
    let message: unknown
    try {
      if (frame === null) throw Error()
      message = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(frame))
    } catch { return error(-32700, 'Expected one UTF-8 JSON message of at most 1 MiB') }
    if (!object(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string')
      return error(-32600, 'Invalid request')
    const { method, params = {} } = message
    if (message.id === undefined) {
      if (phase === 'negotiated' && method === 'notifications/initialized' && object(params)) phase = 'ready'
      return // Notifications never execute a tool or produce a response.
    }
    if (typeof message.id !== 'string' && !(typeof message.id === 'number' && Number.isSafeInteger(message.id)))
      return error(-32600, 'Invalid request ID')
    id = message.id
    const invalid = () => error(-32602, 'Invalid request parameters')
    if (!object(params) || (params._meta !== undefined && !object(params._meta))) return invalid()
    const meta = params._meta ?? {}
    const version = meta[protocol + 'protocolVersion']
    const clientCapabilities = meta[protocol + 'clientCapabilities']
    const perRequest = version !== undefined || clientCapabilities !== undefined
    const reply = (body: Fields) => ({
      jsonrpc: '2.0', id,
      result: perRequest ? { ...body, resultType: 'complete', _meta: { [protocol + 'serverInfo']: serverInfo } } : body
    })

    // Modern clients may call any method without a prior handshake.
    if (perRequest) {
      if (typeof version !== 'string' || !object(clientCapabilities)) return invalid()
      if (version !== modern)
        return error(-32022, 'Unsupported protocol version', { supported, requested: version })
      if (method === 'server/discover') return reply({ supportedVersions: supported, capabilities })
    } else if (method === 'initialize') {
      const { protocolVersion, clientInfo } = params
      if (phase !== 'new' || typeof protocolVersion !== 'string' || !object(params.capabilities) ||
          !object(clientInfo) || typeof clientInfo.name !== 'string' || typeof clientInfo.version !== 'string')
        return invalid()
      phase = 'negotiated'
      return reply({ protocolVersion: legacy.includes(protocolVersion) ? protocolVersion : legacy[0],
        capabilities, serverInfo })
    } else if (phase !== 'ready' && method !== 'ping') {
      return error(-32602, 'Provide request metadata or complete legacy initialization')
    }

    if (method === 'ping') return reply({})
    if (method === 'tools/list') return only(params, '_meta') ? reply({ tools }) : invalid()
    if (method !== 'tools/call') return error(-32601, 'Method not found')
    const { name, arguments: args = {} } = params
    if (!only(params, 'name', 'arguments', '_meta') || !object(args) || typeof name !== 'string' ||
        !tools.some(t => t.name === name)) return invalid()
    const content = (text: string, isError = false) => reply({ content: [{ type: 'text', text }], isError })
    if (!valid(name, args)) return content('Check arguments against the tool’s input schema.', true)
    const now = Date.now()
    while (calls.length && now - calls[0] >= 60_000) calls.shift()
    if (calls.length >= 60) return content('Tool limit reached. Retry in one minute.', true)
    calls.push(now)
    try {
      const current = lstatSync(path)
      if (!current.isDirectory() || current.dev !== initial.dev || current.ino !== initial.ino || realpathSync(path) !== canonical)
        return content('The product directory changed. Reconnect to select it again.', true)
      const text = JSON.stringify(await execute(name, args))
      if (text === undefined || Buffer.byteLength(text) > maxBytes)
        return content('Result unavailable or over 1 MiB. Try a smaller product scope.', true)
      return content(text)
    } catch {
      return content('Analysis failed. Check the selected product locally.', true)
    }
  }

  for await (const frame of frames()) {
    const response = await handle(frame)
    if (response && !stdout.write(JSON.stringify(response) + '\n')) await once(stdout, 'drain')
  }
}
