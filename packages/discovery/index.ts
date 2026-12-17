import { allowsFileRoutes, extensions, resolver, type Resolution } from './resolution.js'
export { resolveFile } from './resolution.js'
import { posix } from 'node:path'
import { parse as parseCss } from 'postcss'
import { isHtmlShell, scan } from './source.js'
import { inspectScript, type Dependency, type RouteOrigin, type Selection } from './syntax.js'

interface GraphNode {
  id:string, kind:string, label:string, file:string, line:number
  origin?:RouteOrigin
  navigation?:(Selection & {targetId?:string})[]
}
interface Edge {from: string, to: string, kind: string}
interface Finding {
  rule: string
  severity: 'warning' | 'error' | 'info'
  file: string
  line: number
  message: string
}

export interface Graph {
  resolution?: Resolution
  sourceDigest: string
  nodes: GraphNode[]
  edges: Edge[]
  findings: Finding[]
  limits: string[]
}

const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
// Parsers can return slices backed by an entire source string. Copy only the
// names carried across batches, preserving UTF-16 code units exactly.
const detached = (value:string) => Buffer.from(value,'utf16le').toString('utf16le')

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

export function analyze(root: string, opts: {maxFiles?: number, maxBytes?: number} = {}, prepared = scan(root, opts)): Graph {
  const {files, limits: skipped, sourceDigest} = prepared
  const limits = new Set(skipped)
  const nodes = new Map<string, GraphNode>()
  const edges = new Map<string, Edge>()
  const findings:Finding[] = []
  const {resolution,link,styleImport} = resolver(root,files,limits)
  const symbols = new Map<string, Symbols>()
  const tokens = new Map<string, Set<string>>()
  const tokenUses = new Map<string, Set<string>>()

  function edge(from: string, to: string, kind: string) {
    if (from === to || !nodes.has(from) || !nodes.has(to)) return
    edges.set(JSON.stringify([from, to, kind]), {from, to, kind})
  }
  function declare(file: string, kind: string, label: string, line: number) {
    if (!label || label.length > 200 || /[\x00-\x1f]/.test(label)) {
      limits.add('Unsupported symbol names skipped')
      return
    }
    const id = file + '#' + kind + ':' + label
    if (nodes.has(id)) return id
    nodes.set(id, {id, kind, label, file, line})
    edge(id, file, 'declared-in')
    return id
  }
  function warn(file: string, line: number, rule: string, message: string) {
    findings.push({rule, severity:'warning', file, line, message})
  }
  function depend(file: string, dep: Dependency, table?: Symbols) {
    const relative = /^\.\.?(?:\/|$)/.test(dep.source)
    const previous = resolution.unresolved
    const target = link(file,detached(dep.source),dep.line)
    if (target===null) return // A privacy gap is recorded once in limits, with all consumer sites in resolution.
    if (!target) {
      if (!relative && previous === resolution.unresolved) return
      const ext = posix.extname(dep.source.split(/[?#]/, 1)[0])
      if (!ext || extensions.includes(ext)) {
        warn(file, dep.line, 'unresolved-import', relative ? 'Relative dependency not found in scanned files' :
          'Configured import or local workspace target could not be verified in scanned files')
      }
      return
    }
    edge(file, target, dep.reexport ? 'reexports' : 'imports')
    if (!table) return
    if (dep.reexport && !dep.bindings.length) table.stars.push(target)
    for (const {local, imported} of dep.bindings) {
      const map = dep.reexport ? table.forwards : table.imports
      map.set(detached(local), {file:target, name:detached(imported)})
    }
  }

  // Reserve all file nodes before linking. The emitted graph has no dangling
  // edges, including when a dependency is malformed or spans source batches.
  for (const file of files.keys()) {
    const kind = /\.s?css$/i.test(file) ? 'stylesheet' : 'module'
    nodes.set(file, {id:file, kind, file, line:1, label:posix.basename(file)})
  }

  for (const [file, source] of files) {
    if (isHtmlShell(file, source)) continue
    if (/\.s?css$/i.test(file)) {
      try {
        const sheet = parseCss(source, {from:undefined, map:false})
        sheet.walkAtRules(/^import$/i, rule => {
          const quoted = /^(?:url\(\s*)?(['"])([^'"]+)\1/i.exec(rule.params)
          const path = quoted?.[2] ?? /^url\(\s*([^\s'")]+)\s*\)/i.exec(rule.params)?.[1]
          if (!path) { limits.add('Unsupported CSS import syntax'); return }
          if (/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(path)) return
          const source = /^url\(/i.test(rule.params) ? (path.startsWith('/')?path:'./'+path) : styleImport(file,path)
          depend(file, {source, line:rule.source?.start?.line ?? 1, bindings:[]})
        })
        const uses = new Set<string>()
        tokenUses.set(file, uses)
        sheet.walkDecls(decl => {
          if (decl.prop.startsWith('--')) {
            const label = detached(decl.prop)
            const id = declare(file, 'token', label, decl.source?.start?.line ?? 1)
            if (id) {
              if (!tokens.has(label)) tokens.set(label, new Set())
              tokens.get(label)!.add(id)
            }
          }
          // Quoted content and URL payloads may contain literal "var(...)" text.
          if (/["']|url\(/i.test(decl.value)) return
          for (const match of decl.value.matchAll(/\bvar\(\s*(--[\w-]{1,96})\s*[,)]/g)) {
            uses.add(detached(match[1]))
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
      locals:new Map(), exports:new Map(), imports:new Map(), forwards:new Map(), stars:[],
      stories:[], component:detached(facts.component), renders:new Set(),
    }
    for (const [name,local] of facts.exports) table.exports.set(detached(name),detached(local))
    for (const name of facts.renders) table.renders.add(detached(name))
    symbols.set(file, table)
    if (facts.navigation.length) nodes.get(file)!.navigation = facts.navigation.map(({line,selector,value,component})=>({
      line,selector:detached(selector),value:detached(value),component:detached(component)
    }))
    for (const {kind, name:label, line, origin} of facts.declarations) {
      if (origin?.endsWith('-convention') && !allowsFileRoutes(file,resolution)) continue
      const name = detached(label)
      const id = declare(file, kind, name, line)
      if (!id) continue
      if (origin) nodes.get(id)!.origin ??= origin
      if (kind === 'story') table.stories.push(id)
      else if (kind !== 'route' && kind !== 'state') table.locals.set(name, id)
    }
    for (const dep of facts.dependencies) depend(file, dep, table)
  }

  // Follow named aliases, barrel exports and re-exported imports without
  // executing resolver hooks. Cycles are possible even in ordinary projects.
  const known = new Map<string,string|undefined>()
  function exported(ref: Ref) {
    const seen = new Set<string>()
    const queue:Ref[] = []
    // Memoize a single-target chain. In a branching barrel, resolution order
    // can differ by starting point, so cache only the requested symbol.
    let branching = false
    function enqueue(item:Ref) {
      const key = item.file+'#'+item.name
      if (!seen.has(key)) { seen.add(key); queue.push(item) }
    }
    function finish(id?:string) {
      if (!branching) for (const key of seen) known.set(key,id)
      else known.set(ref.file+'#'+ref.name,id)
      return id
    }
    enqueue(ref)
    for (const {file,name} of queue) {
      const key = file+'#'+name
      if (!branching && known.has(key)) return finish(known.get(key))
      const table = symbols.get(file)
      if (!table) continue
      const local = table.exports.get(name)
      if (local) {
        const id = table.locals.get(local)
        if (id) return finish(id)
        const imported = table.imports.get(local)
        if (imported) { enqueue(imported); continue }
      }
      const forward = table.forwards.get(name)
      if (forward) { enqueue(forward); continue }
      if (name !== 'default') {
        if (table.stars.length>1) branching = true
        for (const target of table.stars) enqueue({file:target,name})
      }
    }
    return finish()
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
    for (const branch of nodes.get(file)!.navigation ?? []) {
      const id = resolved.get(branch.component)
      if (id && nodes.get(id)?.kind==='component') branch.targetId=id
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
    sourceDigest,resolution,
    nodes:[...nodes.values()].sort((a, b) => compare(a.id, b.id)),
    edges:[...edges.values()].sort((a, b) => compare(a.from, b.from) || compare(a.to, b.to) || compare(a.kind, b.kind)),
    findings:findings.sort((a, b) => compare(a.file, b.file) || a.line - b.line || compare(a.rule, b.rule)),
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
