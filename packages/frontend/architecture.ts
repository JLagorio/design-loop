import { example as excluded } from '../discovery/examples.js'
import type { File, Node } from '@babel/types'
import { resolveFile, type Graph } from '../discovery/index.js'
import { parseSource, walk } from '../discovery/source.js'

interface Site {file:string, line:number}
interface Finding extends Site {
  rule:string
  severity:'warning'|'info'|'error'
  message:string
  confidence:'high'|'medium'|'low'
  action:string
  related?:Site[]
}
interface Owner { jsx?:number, state?:number, io?:number }
interface Link { to:string, line:number }
const line = (node:Node) => node.loc?.start.line ?? 1
const name = (node?:Node|null) => node?.type === 'Identifier' ? node.name : ''
const feature = /(?:^|\/)features\/([^/]+)\/(.+)$/i
const route = /(?:^|\/)(?:(?:pages|routes|screens)\/|app\/(?:.*\/)?page\.)/i
const shared = /(?:^|\/)(?:ui|ui-kit|primitives|design-system|components\/common|(?:shared|common)\/components)\//i

// Only explicit static value edges participate. Discovery also has symbol,
// require(), import() and type edges, none of which should create a value cycle.
function links(file:string, ast:File, files:Map<string,string>, allowed?:Set<string>) {
  const result:Link[] = []
  if (!allowed?.size) return result
  for (const top of ast.program.body) {
    if (top.type === 'ImportDeclaration') {
      if (top.importKind === 'type' || top.specifiers.length && top.specifiers.every(s =>
        s.type === 'ImportSpecifier' && s.importKind === 'type')) continue
    } else if (top.type === 'ExportNamedDeclaration' || top.type === 'ExportAllDeclaration') {
      if (top.exportKind === 'type' || top.type === 'ExportNamedDeclaration' && top.specifiers.length &&
        top.specifiers.every(s => s.type === 'ExportSpecifier' && s.exportKind === 'type')) continue
    } else continue
    const path = top.source?.value
    if (!path || !/^\.\.?\//.test(path) || path.length > 1024 || /[?#]/.test(path)) continue
    const to = resolveFile(files, file, path)
    if (to && allowed.delete(to)) result.push({to, line:line(top)})
  }
  return result
}

// Collect first sites within the same JSX owner. A callback in a component
// inherits that owner, a neighboring top-level loader has none.
function components(ast:File) {
  const owners:Owner[] = []
  const byNode = new WeakMap<Node, Owner>()
  const state = new Set(['useState', 'useReducer'])
  const react = new Set(['React'])
  const http = new Set<string>()
  const shadowed = new Set<string>()
  function bind(node:Node) {
    if (node.type === 'Identifier') shadowed.add(node.name)
    else if (node.type === 'ObjectPattern') for (const field of node.properties)
      shadowed.add(name(field.type === 'ObjectProperty' ? field.value : field.argument))
  }
  for (const top of ast.program.body) {
    if (top.type !== 'ImportDeclaration' || top.importKind === 'type') continue
    for (const s of top.specifiers) {
      const local = s.local.name
      bind(s.local)
      if (top.source.value === 'axios' && (s.type !== 'ImportSpecifier' || name(s.imported) === 'default')) http.add(local)
      if (top.source.value !== 'react') continue
      if (s.type !== 'ImportSpecifier') react.add(local)
      else if (/^use(State|Reducer)$/.test(name(s.imported))) state.add(local)
    }
  }
  // Conservatively skip ambiguous browser globals if shadowed anywhere.
  walk(ast.program, node => {
    if (node.type === 'VariableDeclarator') bind(node.id)
    if (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' ||
        node.type === 'ArrowFunctionExpression' || node.type === 'ObjectMethod' || node.type === 'ClassMethod') {
      if (node.type === 'FunctionDeclaration' && node.id) bind(node.id)
      node.params.forEach(bind)
    }
  })
  walk(ast.program, (node, parent) => {
    let owner = parent ? byNode.get(parent) : undefined
    if (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' ||
        node.type === 'ArrowFunctionExpression' || node.type === 'ClassDeclaration') {
      const label = parent?.type === 'VariableDeclarator' ? name(parent.id) :
        node.type !== 'ArrowFunctionExpression' ? name(node.id) : ''
      const wrapper = parent?.type === 'CallExpression' &&
        /^(memo|forwardRef)$/.test(name(parent.callee.type === 'MemberExpression' ? parent.callee.property : parent.callee))
      if (/^[A-Z]/.test(label) || wrapper || parent?.type === 'ExportDefaultDeclaration') {
        owner = {}
        owners.push(owner)
      }
    }
    if (!owner) return
    byNode.set(node, owner)
    if (node.type === 'JSXElement' || node.type === 'JSXFragment') owner.jsx ??= line(node)
    if (node.type !== 'CallExpression') return
    const callee = node.callee
    if (callee.type === 'Identifier') {
      if (state.has(callee.name)) owner.state ??= line(node)
      if (http.has(callee.name) || callee.name === 'fetch' && !shadowed.has('fetch')) owner.io ??= line(node)
    } else if (callee.type === 'MemberExpression' && !callee.computed) {
      const receiver = name(callee.object), method = name(callee.property)
      const browser = (id:string) => /^(window|globalThis)$/.test(id) && !shadowed.has(id)
      const storage = callee.object.type === 'MemberExpression' && !callee.object.computed &&
        browser(name(callee.object.object)) ? name(callee.object.property) : !shadowed.has(receiver) ? receiver : ''
      if (react.has(receiver) && /^use(State|Reducer)$/.test(method)) owner.state ??= line(node)
      if (http.has(receiver) && /^(get|put|post|patch|delete|request|head)$/.test(method) ||
          browser(receiver) && method === 'fetch' ||
          /^(localStorage|sessionStorage)$/.test(storage) && /^(getItem|setItem|removeItem|clear)$/.test(method))
        owner.io ??= line(node)
    }
  })
  return owners.filter(o => o.jsx)
}

// Iterative Kosaraju passes avoid unbounded recursion. For each cyclic group,
// following the first internal edge to a repeated node yields one real trace.
function cycleTraces(adjacency:Map<string, Link[]>) {
  const reverse = new Map<string,string[]>()
  for (const [file, edges] of adjacency) for (const {to} of edges) {
    if (!reverse.has(to)) reverse.set(to, [])
    reverse.get(to)!.push(file)
  }
  const seen = new Set<string>(), order:string[] = []
  for (const file of adjacency.keys()) {
    if (seen.has(file)) continue
    seen.add(file)
    const stack = [{file, next:0}]
    while (stack.length) {
      const current = stack[stack.length-1]
      const edge = adjacency.get(current.file)?.[current.next++]
      if (!edge) { order.push(current.file); stack.pop() }
      else if (!seen.has(edge.to)) {
        seen.add(edge.to)
        stack.push({file:edge.to, next:0})
      }
    }
  }
  const traces:Site[][] = []
  seen.clear()
  for (const file of order.reverse()) {
    if (seen.has(file)) continue
    const group = new Set<string>(), stack = [file]
    let first = file
    while (stack.length) {
      const here = stack.pop()!
      if (seen.has(here)) continue
      seen.add(here)
      group.add(here)
      if (here < first) first = here
      for (const importer of reverse.get(here) ?? []) stack.push(importer)
    }
    if (group.size < 2) continue
    const index = new Map<string,number>(), path:Site[] = []
    let at = first
    while (!index.has(at)) {
      index.set(at, path.length)
      const edge = adjacency.get(at)!.find(e => group.has(e.to))!
      path.push({file:at, line:edge.line})
      at = edge.to
    }
    traces.push(path.slice(index.get(at)))
  }
  return traces.sort((a,b) => a[0].file < b[0].file ? -1 : 1)
}

export function analyzeArchitecture(files:Map<string,string>, graph:Pick<Graph,'nodes'|'edges'>) {
  const stats = {modules:0, dependencies:0, cycles:0, boundaryCrossings:0, mixedComponents:0, sharedWithIO:0, featureFanout:0}
  const findings:Finding[] = [], limits = new Set<string>()
  const report = (finding:Finding) => {
    if (findings.length < 500) findings.push(finding)
    else limits.add('Architecture findings limited to 500')
  }
  const scripts = new Set([...files.keys()].filter(f => /\.[mc]?[jt]sx?$/i.test(f) && !excluded.test(f)).sort())
  const allowed = new Map<string,Set<string>>()
  for (const {from,to,kind} of graph.edges) {
    if ((kind !== 'imports' && kind !== 'reexports') || !scripts.has(from) || !scripts.has(to)) continue
    if (!allowed.has(from)) allowed.set(from, new Set())
    allowed.get(from)!.add(to)
  }
  const adjacency = new Map<string,Link[]>()
  for (const file of scripts) {
    let ast:File
    try { ast = parseSource(file, files.get(file)!) }
    catch { limits.add('Architecture skipped files with unsupported syntax'); continue }
    stats.modules++
    const edges = links(file, ast, files, allowed.get(file))
    stats.dependencies += edges.length
    adjacency.set(file, edges)
    const ownFeature = feature.exec(file)?.[1]
    const views = components(ast)
    const isShared = !ownFeature && !route.test(file) &&
      (shared.test(file) || views.length > 0 && /(?:^|\/)shared\//i.test(file))
    const internals = new Map<string,Site>()
    for (const {to,line} of edges) {
      const target = feature.exec(to)
      if (isShared && (target || route.test(to))) {
        stats.boundaryCrossings++
        report({file, line, related:[{file:to,line:1}], rule:'architecture.shared-import',
          severity:'warning', confidence:'medium', message:'Shared UI imports a feature or route module.',
          action:'Confirm the intended boundary. Pass feature data or callbacks from the caller, or move the specialized view into the feature.'})
      }
      if (target && target[1] !== ownFeature && /^(?:store|state|hooks|internal|services|models|api)\//i.test(target[2])
          && !internals.has(target[1])) internals.set(target[1], {file,line})
    }
    if (views.length && !isShared && !route.test(file) && internals.size >= 2) {
      stats.featureFanout++
      const [one,two] = internals.values()
      report({...one, related:[two], rule:'architecture.feature-fanout', severity:'info', confidence:'medium',
        message:'A view module imports implementation paths in multiple other features.',
        action:'Check public entry points for these imports. Consider composing the features at a route or passing an explicit view model.'})
    }
    for (const {io,state,jsx} of views) {
      if (!io || !jsx) continue
      if (isShared) {
        stats.sharedWithIO++
        report({file,line:io,related:[{file,line:jsx}], rule:'architecture.shared-io',
          severity:'warning', confidence:'medium', message:'Shared UI accesses a network or storage API directly.',
          action:'Check whether the component can render in isolation. Move external access to a caller or adapter and pass values and callbacks.'})
      } else if (state) {
        stats.mixedComponents++
        report({file,line:io,related:[{file,line:state},{file,line:jsx}],rule:'architecture.mixed-component',
          severity:'info', confidence:'medium', message:'One component owns local state, direct network or storage access, and JSX.',
          action:'Review request lifecycle and failure states. Extract a hook or loader if it makes the view easier to test independently.'})
      }
    }
  }
  const traces = cycleTraces(adjacency)
  stats.cycles = traces.length
  if (traces.length > 500) limits.add('Architecture cycle inventory limited to 500 traces')
  const cycles = traces.slice(0,500).map(trace => {
    if (trace.length > 12) limits.add('Architecture cycle traces truncated to the first 12 import sites')
    return trace.slice(0,12)
  })
  for (const [first,...related] of cycles) {
    report({...first, related, rule:'architecture.cycle', severity:'warning', confidence:'high',
      message:'Static imports or re-exports form a dependency cycle.',
      action:'Follow the import sites in order. Review barrel re-exports and move shared contracts into an independent module.'})
  }
  return {stats, findings, limits:[...limits].sort(), cycles}
}
