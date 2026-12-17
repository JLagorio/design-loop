import { boundedFindings } from './findings.js'
import { posix } from 'node:path'
import { parse as parseCss } from 'postcss'
import { isHtmlShell, scan } from './source.js'
import { inspectScript, type Dependency } from './syntax.js'

interface GraphNode {id: string, kind: string, label: string, file: string, line: number}
interface Edge {from: string, to: string, kind: string}
interface Finding {
  rule: string
  severity: 'warning' | 'error' | 'info'
  file: string
  line: number
  message: string
}

export interface Graph {
  sourceDigest: string
  nodes: GraphNode[]
  edges: Edge[]
  findings: Finding[]
  limits: string[]
}

const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const budget = {nodes: 30000, edges: 80000, findings: 1000, bindings: 60000}
const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.css', '.scss', '.vue', '.svelte']

// Resolve against the in-memory allowlist. Even a relative reference which
// escapes the selected application can never cause another file to be read.
export function resolveFile(files: Map<string, string>, file: string, specifier: string) {
  const path = posix.join(posix.dirname(file), specifier.split(/[?#]/, 1)[0])
  if (files.has(path)) return path
  if (/\.[mc]?jsx?$/.test(path)) {
    const ts = path.replace(/j(sx?)$/, 't$1')
    for (const variant of [ts, ts + 'x']) if (files.has(variant)) return variant
  }
  for (const base of [path, posix.join(path, 'index')]) {
    for (const ext of extensions) if (files.has(base + ext)) return base + ext
  }
}

interface Ref {file: string, name: string}
interface Symbols {
  locals: Map<string, string>
  exports: Map<string, string>
  imports: Map<string, Ref>
  forwards: Map<string, Ref>
  stars: string[]
  stories: string[]
  component: string
  renders: Set<string>
}

export function analyze(root: string, opts: {maxFiles?: number, maxBytes?: number} = {}): Graph {
  const {files, limits: skipped, sourceDigest} = scan(root, opts)
  const limits = new Set(skipped)
  const nodes = new Map<string, GraphNode>()
  const edges = new Map<string, Edge>()
  const findings = boundedFindings<Finding>(budget.findings,limits,'Finding budget reached')
  const symbols = new Map<string, Symbols>()
  const tokens = new Map<string, Set<string>>()
  const tokenUses = new Map<string, Set<string>>()
  let bindings = 0

  function edge(from: string, to: string, kind: string) {
    if (from === to || !nodes.has(from) || !nodes.has(to)) return
    if (edges.size >= budget.edges) { limits.add('Edge budget reached'); return }
    edges.set(JSON.stringify([from, to, kind]), {from, to, kind})
  }
  function declare(file: string, kind: string, label: string, line: number) {
    if (!label || label.length > 200 || /[\x00-\x1f]/.test(label)) {
      limits.add('Unsupported symbol names skipped')
      return
    }
    const id = file + '#' + kind + ':' + label
    if (nodes.has(id)) return id
    if (nodes.size >= budget.nodes) { limits.add('Node budget reached'); return }
    nodes.set(id, {id, kind, label, file, line})
    edge(id, file, 'declared-in')
    return id
  }
  function warn(file: string, line: number, rule: string, message: string) {
    findings.add({rule, severity:'warning', file, line, message})
  }
  function depend(file: string, dep: Dependency, table?: Symbols) {
    if (!/^\.\.?\//.test(dep.source)) {
      if (/^(?:[@~#]\/|\/)/.test(dep.source)) limits.add('Path aliases not resolved')
      return
    }
    if (dep.source.length > 1024) { limits.add('Long import paths skipped'); return }
    const target = resolveFile(files, file, dep.source)
    if (!target) {
      const ext = posix.extname(dep.source.split(/[?#]/, 1)[0])
      if (!ext || extensions.includes(ext)) {
        warn(file, dep.line, 'unresolved-import', 'Relative dependency not found in scanned files')
      }
      return
    }
    edge(file, target, dep.reexport ? 'reexports' : 'imports')
    if (!table) return
    if (dep.reexport && !dep.bindings.length) table.stars.push(target)
    for (const {local, imported} of dep.bindings) {
      if (++bindings > budget.bindings) { limits.add('Binding budget reached'); break }
      const map = dep.reexport ? table.forwards : table.imports
      map.set(local, {file:target, name:imported})
    }
  }

  // Reserve all file nodes before linking. The emitted graph has no dangling
  // edges, including when a dependency is malformed or beyond the symbol cap.
  for (const file of files.keys()) {
    const kind = /\.s?css$/i.test(file) ? 'stylesheet' : 'module'
    nodes.set(file, {id:file, kind, file, line:1, label:posix.basename(file)})
  }

  for (const [file, source] of files) {
    if (nodes.size >= budget.nodes) { limits.add('Node budget reached'); break }
    if (isHtmlShell(file, source)) continue
    if (/\.s?css$/i.test(file)) {
      try {
        const sheet = parseCss(source, {from:undefined, map:false})
        sheet.walkAtRules(/^import$/i, rule => {
          const quoted = /^(?:url\(\s*)?(['"])([^'"]+)\1/i.exec(rule.params)
          const path = quoted?.[2] ?? /^url\(\s*([^\s'")]+)\s*\)/i.exec(rule.params)?.[1]
          if (!path) { limits.add('Unsupported CSS import syntax'); return }
          if (/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(path)) return
          // CSS resolves bare URLs against this stylesheet, unlike JS packages.
          const relative = path.startsWith('/') ? path : './' + path
          depend(file, {source:relative, line:rule.source?.start?.line ?? 1, bindings:[]})
        })
        const uses = new Set<string>()
        tokenUses.set(file, uses)
        sheet.walkDecls(decl => {
          if (decl.prop.startsWith('--')) {
            const id = declare(file, 'token', decl.prop, decl.source?.start?.line ?? 1)
            if (id) {
              if (!tokens.has(decl.prop)) tokens.set(decl.prop, new Set())
              tokens.get(decl.prop)!.add(id)
            }
          }
          // Quoted content and URL payloads may contain literal "var(...)" text.
          if (/["']|url\(/i.test(decl.value)) return
          for (const match of decl.value.matchAll(/\bvar\(\s*(--[\w-]{1,96})\s*[,)]/g)) {
            if (++bindings > budget.bindings) { limits.add('Binding budget reached'); break }
            uses.add(match[1])
          }
        })
      } catch {
        warn(file, 1, 'unsupported-css', 'Unable to parse stylesheet')
      }
      continue
    }
    if (!/\.[mc]?[jt]sx?$/i.test(file)) {
      limits.add('HTML, Vue and Svelte are indexed at file level only')
      continue
    }
    let facts
    try { facts = inspectScript(file, source) }
    catch {
      warn(file, 1, 'unsupported-script', 'Unable to parse script')
      continue
    }
    if (facts.dynamic) limits.add('Computed dependencies not resolved')
    if (facts.dynamicStories) limits.add('Unsupported Storybook filters or metadata, story coverage omitted')
    const table: Symbols = {
      locals:new Map(), exports:facts.exports, imports:new Map(), forwards:new Map(), stars:[],
      stories:[], component:facts.component, renders:facts.renders,
    }
    symbols.set(file, table)
    for (const {kind, name, line} of facts.declarations) {
      const id = declare(file, kind, name, line)
      if (!id) continue
      if (kind === 'story') table.stories.push(id)
      else if (kind !== 'route' && kind !== 'state') table.locals.set(name, id)
    }
    for (const dep of facts.dependencies) depend(file, dep, table)
  }

  // Follow named aliases, barrel exports and re-exported imports without
  // executing resolver hooks. Cycles are possible even in ordinary projects.
  function exported(ref: Ref) {
    const seen = new Set<string>()
    const queue = [ref]
    for (const {file, name} of queue) {
      if (seen.size >= 64) { limits.add('Re-export traversal budget reached'); break }
      const key = file + '#' + name
      if (seen.has(key)) continue
      seen.add(key)
      const table = symbols.get(file)
      if (!table) continue
      const local = table.exports.get(name)
      if (local) {
        const id = table.locals.get(local)
        if (id) return id
        const imported = table.imports.get(local)
        if (imported) queue.push(imported)
      }
      const forward = table.forwards.get(name)
      if (forward) queue.push(forward)
      if (name !== 'default') for (const target of table.stars) {
        if (queue.length >= 128) { limits.add('Re-export traversal budget reached'); break }
        queue.push({file:target, name})
      }
    }
  }

  for (const [file, table] of symbols) {
    const resolved = new Map(table.locals)
    for (const [local, ref] of table.imports) {
      const id = exported(ref)
      if (id) { edge(file, id, 'imports'); resolved.set(local, id) }
    }
    for (const ref of table.forwards.values()) {
      const id = exported(ref)
      if (id) edge(file, id, 'reexports')
    }
    for (const render of table.renders) {
      const id = resolved.get(render)
      if (id) edge(file, id, 'renders')
    }
    const subject = resolved.get(table.component)
    if (subject) for (const story of table.stories) edge(story, subject, 'covers')
  }

  for (const [file, uses] of tokenUses) {
    for (const token of uses) {
      const definitions = tokens.get(token)
      if (!definitions) continue
      const local = file + '#token:' + token
      if (definitions.has(local)) edge(file, local, 'uses-token')
      else if (definitions.size === 1) edge(file, definitions.values().next().value!, 'uses-token')
      else limits.add('Ambiguous token definitions skipped')
    }
  }

  return {
    sourceDigest,
    nodes:[...nodes.values()].sort((a, b) => compare(a.id, b.id)),
    edges:[...edges.values()].sort((a, b) => compare(a.from, b.from) || compare(a.to, b.to) || compare(a.kind, b.kind)),
    findings:findings.finish().sort((a, b) => compare(a.file, b.file) || a.line - b.line || compare(a.rule, b.rule)),
    limits:[...limits].sort(),
  }
}

// A change can affect every importer of a module. Return reverse reachability,
// not a runtime proof of behavior. Exclude the queried id even in cycles.
export function impact(graph: Graph, target: string): string[] {
  const id = target.replaceAll('\\', '/').replace(/^\.\//, '')
  if (!graph.nodes.some(node => node.id === id)) return []
  const reverse = new Map<string, string[]>()
  for (const {from, to} of graph.edges) {
    if (!reverse.has(to)) reverse.set(to, [])
    reverse.get(to)!.push(from)
  }
  const seen = new Set([id])
  for (const current of seen) for (const from of reverse.get(current) ?? []) seen.add(from)
  seen.delete(id)
  return [...seen].sort()
}
