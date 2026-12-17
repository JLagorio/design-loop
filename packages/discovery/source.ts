// All application parsing happens on text inside one approved root. Never resolve
// application dependencies through Node, import config, or pass parser errors on.
import { closeSync, constants, fstatSync, lstatSync, openSync, opendirSync, readSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { parse, type ParserPlugin } from '@babel/parser'
import type { File, Node } from '@babel/types'

const generated = /^(?:node_modules|bower_components|coverage|build|out|dist|generated|vendor|target|temp|tmp|logs?|venv|cache|__snapshots__|__generated__|storybook-static|playwright-report|test-results)$/i
const sensitive = /(?:credential|password|secret|private|confidential|keyring|vault|certificate|backup|(?:^|[-_.])(?:env|keys?|certs?|data|token|(?:api|access|auth|refresh).?tokens?|id_rsa|dumps?|production|prod|local)(?:$|[-_.]))/i
const supported = /\.(?:[mc]?[jt]sx?|s?css|vue|svelte|html)$/i
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0

const caps = { directories: 2048, entries: 60000, width: 4096, depth: 24,
  fileBytes: 512 * 1024, totalBytes: 16 * 1024 * 1024 }

export function scan(root: string, opts: {maxFiles?: number} = {}): {
  files: Map<string, string>
  limits: string[]
  sourceDigest: string
} {
  const maximum = opts.maxFiles ?? 1500
  if (!Number.isInteger(maximum) || maximum < 1 || maximum > 10000)
    throw Error('maxFiles must be an integer from 1 to 10000')
  if (!root || !root.trim()) throw Error('Select a product directory')
  const home = resolve(root)
  try {
    if (!lstatSync(home).isDirectory()) throw Error()
  } catch {
    throw Error('Choose a readable directory rather than a file or link')
  }
  const limits = new Set<string>()
  const files = new Map<string, string>()
  const hashes = new Map<string, string>()
  const queue = [{ prefix: '', depth: 0 }]
  let entries = 0, bytes = 0
  directories: for (const {prefix, depth} of queue) {
    const dir = join(home, prefix)
    const names: string[] = []
    try {
      if (!lstatSync(dir).isDirectory()) continue
      const handle = opendirSync(dir)
      try {
        for (let row; (row = handle.readSync());) {
          if (++entries > caps.entries) {
            limits.add('Directory entry budget reached')
            break directories
          }
          if (names.length >= caps.width) {
            limits.add('Skipped oversized directory')
            continue directories
          }
          names.push(row.name)
        }
      } finally { handle.closeSync() }
    } catch {
      if (!prefix) throw Error('Cannot read product directory')
      limits.add('Unreadable directory')
      continue
    }
    for (const name of names.sort(compare)) {
      if (/^\.|[\\#:\x00-\x1f]/.test(name) || generated.test(name) || sensitive.test(name)) continue
      const relative = prefix + name
      const path = join(home, relative)
      try {
        const stat = lstatSync(path)
        if (stat.isSymbolicLink()) { limits.add('Links skipped'); continue }
        if (stat.isDirectory()) {
          if (depth >= caps.depth || queue.length >= caps.directories) limits.add('Directory budget reached')
          else queue.push({prefix: relative + '/', depth: depth + 1})
          continue
        }
        if (!stat.isFile() || !supported.test(name) || /\.(?:min|bundle|generated|d)\./i.test(name)) continue
        if (stat.nlink !== 1) { limits.add('Links skipped'); continue }
        if (files.size >= maximum) { limits.add('File budget reached'); break directories }
        if (stat.size > caps.fileBytes) { limits.add('Files over 512 KiB skipped'); continue }
        if (bytes + stat.size > caps.totalBytes) { limits.add('16 MiB content budget reached'); break directories }
        const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
        try {
          const opened = fstatSync(fd)
          if (!opened.isFile() || opened.nlink !== 1 || opened.dev !== stat.dev || opened.ino !== stat.ino || opened.size !== stat.size) {
            limits.add('Files changed during scan')
            continue
          }
          const buffer = Buffer.alloc(stat.size)
          const count = readSync(fd, buffer, 0, buffer.length, 0)
          bytes += count
          if (count !== stat.size || buffer.includes(0)) { limits.add('Incomplete or binary files skipped'); continue }
          files.set(relative, buffer.toString('utf8'))
          hashes.set(relative, createHash('sha256').update(buffer).digest('hex'))
        } finally { closeSync(fd) }
      } catch { limits.add('Unreadable source skipped') }
    }
  }
  const digest = createHash('sha256')
  for (const file of [...hashes.keys()].sort()) digest.update(JSON.stringify([file, hashes.get(file)]) + '\n')
  return {files, limits: [...limits].sort(), sourceDigest: digest.digest('hex')}
}

export function parseSource(file: string, source: string): File {
  const plugins: ParserPlugin[] = ['decorators-legacy']
  if (/\.[mc]?tsx?$/i.test(file)) plugins.push('typescript')
  if (!/\.[mc]?ts$/i.test(file)) plugins.push('jsx')
  try {
    return parse(source, {sourceType:'unambiguous', attachComment:false, createImportExpressions:true, plugins})
  } catch { throw Error('Unsupported or incomplete script syntax') }
}

// Iterative preorder traversal works for nested JSX without growing the JS stack.
export function walk(root: Node, callback: (node: Node, parent: Node | null) => void) {
  const stack: [Node, Node | null][] = [[root, null]]
  while (stack.length) {
    const [node, parent] = stack.pop()!
    callback(node, parent)
    const push = (child: unknown) => {
      if (child && typeof child === 'object' && 'type' in child && typeof child.type === 'string')
        stack.push([child as Node, node])
    }
    for (const field of Object.values(node).reverse()) {
      if (Array.isArray(field)) for (let i = field.length - 1; i >= 0; i--) push(field[i])
      else push(field)
    }
  }
}

// A Vite-style entry document can merely host the framework mount. Keep any
// visible body, embedded CSS, or executable inline script marked uninspected.
export function isHtmlShell(file: string, source: string): boolean {
  if (!/\.html$/i.test(file) || /<style\b|\sstyle\s*=/i.test(source)) return false
  const document = source.replace(/<script\b[^>]*>\s*<\/script\s*>/gi, '')
  if (/<script\b/i.test(document)) return false
  const body = /<body\s*>([\s\S]*?)<\/body\s*>/i.exec(document)?.[1]
  if (body === undefined) return false
  const content = body
    .replace(/<!--[^]*?-->/g, '')
    .replace(/<(div|main)\s+id\s*=\s*['"][\w-]+['"]\s*>\s*<\/\1\s*>/gi, '')
  return !content.trim()
}
