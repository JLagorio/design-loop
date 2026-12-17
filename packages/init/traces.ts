import type { Node } from '@babel/types'
import type { Snapshot } from '../core/index.js'
import { example } from '../discovery/examples.js'
import { resolveFile } from '../discovery/index.js'
import { parseSource, sourceArea, walk } from '../discovery/source.js'
import { routeEntries, stateNavigation } from './navigation.js'

type Site = {file:string, line:number}
type Named = Site & {name:string}
type Link = {relation:'local'|'direct'|'transitive', path:string[]}
type Component = Named & Link & {shared:boolean}
type Event = Named & {handler?:string,inlineCall?:string,factory?:true}
type Write = Site & Link & {kind:string, event:Named}
export type NativeCall = Site & {command:string, targets?:Site[]}
type Test = Site & {
  target:string, relation:'direct'|'transitive', path:string[]
  match:'screen-import'|'write-import'|'route-visit'
}
export type WorkflowTrace = Site & {
  area:string, routes:string[], screens:string[], events:Event[], state:Named[],
  components:Component[], writes:Write[], nativeCalls:(NativeCall & Link & {event:Named})[], tests:Test[], gaps:string[]
}
export type WorkflowReport = {
  version:1, engine:string, sourceDigest:string, verification:'not-run',
  stats:{traces:number,withEvents:number,withSharedComponents:number,withWrites:number,withTests:number,withGaps:number},
  traces:WorkflowTrace[], nativeCalls:NativeCall[], limits:string[]
}

const script = /\.[mc]?[jt]sx?$/i
const testFile = /(?:^|\/)(?:__tests__|tests?|specs?|e2e)\/|\.(?:test|spec|e2e|cy)\.[^/]+$/i
const fixture = /(?:^|\/)(?:__fixtures__|__mocks__|fixtures?|mocks?|examples?|stories|demos?)\/|\.(?:stories|story|demo)\./i
const shared = /(?:^|\/)(?:ui|ui-kit|primitives|design-system|shared|common)\//i
const screen = /(?:^|\/)(?:screens|views|pages|routes)\/|(?:Page|Screen|View|Form|Dialog|Wizard)\.[mc]?[jt]sx?$/i
const order = (a:string,b:string)=>a<b?-1:a>b?1:0
const bySite = (a:Site,b:Site)=>order(a.file,b.file)||a.line-b.line
const id = (node?:Node|null)=>node?.type==='Identifier' ? node.name : ''
const line = (node:Node)=>node.loc?.start.line ?? 1
const production = (file:string)=>!example.test(file) && !testFile.test(file)
const edge = (path:string[]):Link=>({path,relation:path.length===1?'local':path.length===2?'direct':'transitive'})
function append<T>(map:Map<string,T[]>,key:string,value:T) {
  const items = map.get(key)
  if (items) items.push(value)
  else map.set(key,[value])
}

type Call = {calls:Set<string>, writes:{kind:string,line:number}[], native?:NativeCall[]}
type Binding = Site & {name:string}
interface Facts {
  native:NativeCall[]
  handlers:{site:Event, body:Call}[]
  functions:Map<string,Call|null>
  imports:Map<string,Binding>
  exports:Map<string,Binding>
  stars:string[]
  visits:{path:string,line:number}[]
}
const body = ():Call=>({calls:new Set(),writes:[]})

type Fn = Extract<Node,{type:'ArrowFunctionExpression'|'FunctionDeclaration'|'FunctionExpression'}>
type Invoke = Extract<Node,{type:'CallExpression'}>
type BindingValue = 'invoke'|'namespace'|Fn|null
type Scope = {parent?:Scope, fn?:Fn, bindings:Map<string,BindingValue>}

// Restrict discovery to the imported Tauri API and direct forwarding wrappers.
// Keep the syntax tree and arguments local to this pass. A command can read,
// write or do neither. None of these sites become write signals.
function tauriSites(program:Node) {
  const api=(value:string)=>value==='@tauri-apps/api/core'||value==='@tauri-apps/api/tauri'
  const root:Scope={bindings:new Map()}
  const scopes=new WeakMap<Node,Scope>()
  const calls:Invoke[]=[]
  const commands=new WeakMap<Invoke,string>()
  walk(program,(node,parent)=>{
    let scope=(parent && scopes.get(parent)) || root
    if (node.type==='ImportDeclaration' && node.importKind!=='type' && api(node.source.value)) {
      for (const s of node.specifiers) {
        if (s.type==='ImportSpecifier' && s.importKind!=='type' && id(s.imported)==='invoke')
          scope.bindings.set(s.local.name,'invoke')
        if (s.type==='ImportNamespaceSpecifier') scope.bindings.set(s.local.name,'namespace')
      }
    }
    if (node.type==='VariableDeclarator') {
      const init=node.init
      const source=init?.type==='AwaitExpression' && init.argument.type==='ImportExpression' ? init.argument.source : null
      const dynamic=source?.type==='StringLiteral' && api(source.value)
      if (node.id.type==='Identifier') scope.bindings.set(node.id.name,dynamic ? 'namespace' :
        init?.type==='ArrowFunctionExpression'||init?.type==='FunctionExpression' ? init : null)
      if (node.id.type==='ObjectPattern') for (const prop of node.id.properties) {
        if (prop.type==='ObjectProperty' && id(prop.value)) scope.bindings.set(id(prop.value),
          dynamic && !prop.computed && id(prop.key)==='invoke' ? 'invoke' : null)
      }
    }
    if (node.type==='FunctionDeclaration'||node.type==='FunctionExpression'||node.type==='ArrowFunctionExpression') {
      if (node.type==='FunctionDeclaration' && node.id) scope.bindings.set(node.id.name,node)
      scope={parent:scope,fn:node,bindings:new Map()}
      for (const arg of node.params) {
        if (id(arg)) scope.bindings.set(id(arg),null)
        if (arg.type==='ObjectPattern') for (const prop of arg.properties)
          if (prop.type==='ObjectProperty') scope.bindings.set(id(prop.value),null)
      }
    } else if (node.type==='BlockStatement') scope={parent:scope,fn:scope.fn,bindings:new Map()}
    if (node.type==='CallExpression') calls.push(node)
    scopes.set(node,scope)
  })
  function binding(call:Invoke) {
    const callee=call.callee
    const member=callee.type==='MemberExpression' && !callee.computed && id(callee.property)==='invoke'
    const name=member?id(callee.object):id(callee)
    if (!name) return
    for (let s=scopes.get(call);s;s=s.parent) if (s.bindings.has(name)) {
      const value=s.bindings.get(name)
      return member ? value==='namespace'?'invoke':null : value
    }
  }
  const wrappers=new Map<Fn,number>()
  for (const call of calls) {
    const fn=scopes.get(call)?.fn, name=id(call.arguments[0])
    if (!fn || !name || binding(call)!=='invoke') continue
    const index=fn.params.findIndex(param=>id(param)===name)
    if (index>=0) wrappers.set(fn,index)
  }
  for (const call of calls) {
    const callee=binding(call)
    const position=callee==='invoke'?0:callee && typeof callee==='object'?wrappers.get(callee):undefined
    if (position===undefined) continue
    const arg=call.arguments[position]
    if (arg?.type!=='StringLiteral') continue
    const command=arg.value
    if (/^[A-Za-z_][A-Za-z0-9_]{0,79}$/.test(command) &&
        !/^(?:gh[pousr]_|github_pat_|sk_|pk_live_|AKIA|ASIA)|[a-f0-9]{24}/i.test(command)) commands.set(call,command)
  }
  return commands
}

// Inspect syntax only. Endpoints, storage keys, payloads, test descriptions and
// JSX text never become trace fields. Only explicit write operations qualify.
function writeKind(node:Extract<Node,{type:'CallExpression'}>,shadowed:Set<string>,axios:Set<string>) {
  const callee = node.callee
  const member = callee.type==='MemberExpression' && !callee.computed ? callee : null
  const receiver = id(member?.object)
  const name = member ? id(member.property) : id(callee)
  const browser = /^(window|globalThis)$/.test(receiver) && !shadowed.has(receiver)
  if (name==='fetch' && (browser || (!member && !shadowed.has(name)))) {
    const init = node.arguments[1]
    if (init?.type!=='ObjectExpression') return
    let method = ''
    for (const field of init.properties) {
      if (field.type==='SpreadElement' || field.computed) method=''
      else if ((id(field.key) || (field.key.type==='StringLiteral' && field.key.value))==='method')
        method=field.type==='ObjectProperty' && field.value.type==='StringLiteral' ? field.value.value.toUpperCase() : ''
    }
    if (/^(POST|PUT|PATCH|DELETE)$/.test(method)) return 'HTTP '+method
  }
  if (member && axios.has(receiver) && /^(post|put|patch|delete)$/.test(name)) return 'HTTP '+name.toUpperCase()
  if (member && /^(setItem|removeItem|clear)$/.test(name)) {
    const obj = member.object
    const storage = obj.type==='MemberExpression' && !obj.computed && /^(window|globalThis)$/.test(id(obj.object)) &&
      !shadowed.has(id(obj.object)) ? id(obj.property) : !shadowed.has(receiver) ? receiver : ''
    if (/^(localStorage|sessionStorage)$/.test(storage)) return storage+'.'+name
  }
}

// Read one AST at a time. Store locations and edges, never nodes or source.
function inspect(file:string,source:string,routePaths:Set<string>,target:(name:string)=>string|undefined):Facts {
  const ast = parseSource(file,source)
  const facts:Facts = {handlers:[],functions:new Map(),imports:new Map(),exports:new Map(),stars:[],visits:[],native:[]}
  const native=production(file) && source.includes('@tauri-apps/api/') ? tauriSites(ast.program) : undefined
  const callbacks=new WeakMap<Node,string>()
  const owners = new WeakMap<Node,Call>()
  const parents = new WeakMap<Node,Node>()
  const factories = new Map<string,{scope:Node,returned:Call}>()
  const returnedHandlers = new WeakMap<Node,Call>()
  const shadowed = new Set<string>(), axios = new Set<string>()
  const parameters = new Set<string>()
  const bind = (node?:Node|null)=>{
    const name = id(node)
    if (name) shadowed.add(name)
  }
  // An event bound to makeHandler(key) runs the returned function. The factory
  // itself and its arguments run while rendering, outside the event.
  function factory(name:string,fn:Node|null|undefined,scope:Node|null|undefined) {
    if (!name) return
    if (shadowed.has(name)) { factories.delete(name); return }
    if (!fn || (fn.type!=='ArrowFunctionExpression' && fn.type!=='FunctionExpression' &&
        fn.type!=='FunctionDeclaration') || fn.async || fn.generator) return
    const block=fn.body
    const stmt=block.type==='BlockStatement' && block.body.length===1 ? block.body[0] : null
    const result=stmt?.type==='ReturnStatement'?stmt.argument:block
    if (!result || (result.type!=='ArrowFunctionExpression' && result.type!=='FunctionExpression') || result.generator) return
    while (scope && scope.type!=='BlockStatement' && scope.type!=='Program') scope=parents.get(scope)
    if (!scope) return
    const returned=body()
    returnedHandlers.set(result,returned)
    factories.set(name,{scope,returned})
  }
  // Conservatively withhold links on parameter collisions, including props.
  function parameter(node:Node|null) {
    if (node?.type==='Identifier') { bind(node); parameters.add(node.name); axios.delete(node.name) }
    else if (node?.type==='ObjectPattern') {
      for (const item of node.properties) parameter(item.type==='RestElement' ? item.argument : item.value)
    } else if (node?.type==='ArrayPattern') node.elements.forEach(parameter)
    else if (node?.type==='AssignmentPattern') parameter(node.left)
    else if (node?.type==='RestElement') parameter(node.argument)
  }
  for (const top of ast.program.body) {
    if (top.type==='ImportDeclaration' && top.importKind!=='type') {
      const to = target(top.source.value)
      for (const s of top.specifiers) {
        if (s.type==='ImportSpecifier' && s.importKind==='type') continue
        bind(s.local)
        if (top.source.value==='axios' && s.type==='ImportDefaultSpecifier') axios.add(s.local.name)
        const name=s.type==='ImportDefaultSpecifier'?'default':s.type==='ImportSpecifier'?id(s.imported):'*'
        if (to && name) facts.imports.set(s.local.name,{file:to,line:line(s),name})
      }
    } else if (top.type==='ExportDefaultDeclaration') {
      let value:Node = top.declaration
      while (value.type==='TSAsExpression' || value.type==='TSSatisfiesExpression' ||
          value.type==='TSTypeAssertion' || value.type==='TSNonNullExpression') value=value.expression
      const name = id(value) || ((value.type==='FunctionDeclaration' || value.type==='ClassDeclaration') && id(value.id)) || 'default'
      facts.exports.set('default',{file,name,line:line(top)})
    } else if (top.type==='ExportAllDeclaration' && top.exportKind!=='type') {
      const to = target(top.source.value)
      if (to) facts.stars.push(to)
    } else if (top.type==='ExportNamedDeclaration' && top.exportKind!=='type') {
      const to = top.source ? target(top.source.value) : file
      if (!to) continue
      for (const s of top.specifiers) if (s.type==='ExportSpecifier' && s.exportKind!=='type' && id(s.local) && id(s.exported))
        facts.exports.set(id(s.exported),{file:to,line:line(s),name:id(s.local)})
      const value=top.declaration
      if ((value?.type==='FunctionDeclaration' || value?.type==='ClassDeclaration') && value.id)
        facts.exports.set(value.id.name,{file,name:value.id.name,line:line(value)})
      if (value?.type==='VariableDeclaration') for (const decl of value.declarations)
        if (id(decl.id)) facts.exports.set(id(decl.id),{file,name:id(decl.id),line:line(decl)})
    }
  }
  walk(ast.program,(node,parent)=>{
    if (parent) parents.set(node,parent)
    if (node.type==='VariableDeclarator') {
      factory(id(node.id),node.init,parent)
      bind(node.id)
      if (node.init?.type==='CallExpression' && node.init.arguments[0]) {
        const callee=node.init.callee
        if (id(callee)==='useCallback'||(callee.type==='MemberExpression' && !callee.computed &&
            id(callee.object)==='React' && id(callee.property)==='useCallback'))
          callbacks.set(node.init.arguments[0],id(node.id))
      }
    }
    if (node.type==='FunctionDeclaration' || node.type==='FunctionExpression' || node.type==='ArrowFunctionExpression') {
      if (node.type==='FunctionDeclaration') factory(id(node.id),node,parent)
      if (node.type!=='ArrowFunctionExpression') bind(node.id)
      node.params.forEach(parameter)
    }
  })
  walk(ast.program,(node,parent)=>{
    let owner = parent && owners.get(parent)
    if (node.type==='JSXAttribute' && node.name.type==='JSXIdentifier' &&
        node.name.name.length<=100 && node.value?.type==='JSXExpressionContainer') {
      const tag=parent?.type==='JSXOpeningElement' && parent.name.type==='JSXIdentifier' ? parent.name.name : ''
      const attribute=node.name.name
      if (!/^on[A-Z]/.test(attribute) && !(tag==='form' && attribute==='action') &&
          !((tag==='button'||tag==='input') && attribute==='formAction')) return
      const handler=node.value.expression
      if (handler.type==='CallExpression') {
        const name=id(handler.callee)
        const match=factories.get(name)
        if (!match || parameters.has(name) || name.length>100) return
        for (let scope:Node|undefined=node;scope;scope=parents.get(scope)) {
          if (scope!==match.scope) continue
          facts.handlers.push({site:{file,line:line(node),name:attribute,handler:name,factory:true},body:match.returned})
          break
        }
        return
      }
      if (handler.type!=='Identifier' && handler.type!=='ArrowFunctionExpression' &&
          handler.type!=='FunctionExpression' && handler.type!=='MemberExpression') return
      owner=body()
      const event:Event={file,line:line(node),name:node.name.name}
      if (handler.type==='Identifier') {
        if (!parameters.has(handler.name)) owner.calls.add(handler.name)
        if (handler.name.length<=100) event.handler=handler.name
      } else if (handler.type!=='MemberExpression') {
        const block=handler.body
        const stmt=block.type==='BlockStatement' && block.body.length===1 ? block.body[0] : null
        const expression=stmt?.type==='ExpressionStatement'?stmt.expression:stmt?.type==='ReturnStatement'?stmt.argument:block
        const call=expression?.type==='AwaitExpression'?expression.argument:expression
        const name=call?.type==='CallExpression'?id(call.callee):''
        if (name && name.length<=100) event.inlineCall=name
      }
      facts.handlers.push({site:event,body:owner})
    }
    if (node.type==='FunctionDeclaration' || node.type==='FunctionExpression' || node.type==='ArrowFunctionExpression') {
      const name = callbacks.get(node) || (parent?.type==='VariableDeclarator' ? id(parent.id) :
        node.type==='FunctionDeclaration' && node.id ? node.id.name : parent?.type==='ExportDefaultDeclaration' ? 'default' : '')
      if (name) {
        owner=body()
        // Avoid resolving nested functions by a duplicated name in multiple scopes.
        facts.functions.set(name,facts.functions.has(name)?null:owner)
      } else if (returnedHandlers.has(node)) owner=returnedHandlers.get(node)
      else if (parent?.type!=='JSXExpressionContainer' &&
          !(parent?.type==='CallExpression' && parent.callee===node && !node.generator)) owner=undefined
    }
    if (owner) owners.set(node,owner)
    if (node.type!=='CallExpression') return
    const command=native?.get(node)
    if (command) {
      const site={file,line:line(node),command}
      facts.native.push(site)
      if (owner) (owner.native??=[]).push(site)
    }
    if (testFile.test(file) && node.callee.type==='MemberExpression' && !node.callee.computed) {
      const operation=id(node.callee.object)+'.'+id(node.callee.property)
      if ((operation==='page.goto'||operation==='cy.visit') && node.arguments[0]?.type==='StringLiteral' &&
          routePaths.has(node.arguments[0].value))
        facts.visits.push({line:line(node),path:node.arguments[0].value})
    }
    if (!owner) return
    const kind = writeKind(node,shadowed,axios)
    if (kind) owner.writes.push({kind,line:line(node)})
    else if (node.callee.type==='Identifier' && !parameters.has(node.callee.name)) owner.calls.add(node.callee.name)
    else if (node.callee.type==='MemberExpression' && !node.callee.computed) {
      const ns=id(node.callee.object), member=id(node.callee.property)
      if (member && !parameters.has(ns) && facts.imports.get(ns)?.name==='*') owner.calls.add(ns+'.'+member)
    }
  })
  return facts
}

type Step = {file:string,previous?:Step}
function pathTo(step:Step) {
  const parts:string[]=[]
  for (let curr:Step|undefined=step;curr;curr=curr.previous) parts.push(curr.file)
  return parts.reverse()
}
const next = (previous:Step,file:string):Step=>file===previous.file?previous:{file,previous}

// Resolve only the requested value through named/default imports and barrels.
// A module importing a barrel is not evidence for every export of that barrel.
function resolveBinding(modules:Map<string,Facts>,start:Step,symbol:string) {
  const todo = [{step:start,name:symbol}]
  const seen = new Set<string>()
  let found:{step:Step,name:string,body?:Call}|undefined
  for (const {step,name} of todo) {
    const key=step.file+'\0'+name
    if (seen.has(key)) continue
    seen.add(key)
    const facts=modules.get(step.file)
    if (!facts) continue
    const exp=facts.exports.get(name)
    if (!exp) {
      if (name!=='default') for (const file of facts.stars) todo.push({step:next(step,file),name})
      continue
    }
    const imported=exp.file===step.file ? facts.imports.get(exp.name) : exp
    if (imported) todo.push({step:next(step,imported.file),name:imported.name})
    else {
      if (found && (found.step.file!==step.file || found.name!==exp.name)) return
      found={step,name:exp.name,body:facts.functions.get(exp.name) ?? undefined}
    }
  }
  return found
}

// Resolve a file-routed page by its default binding before considering local
// helper names. The registry still lists every declaration in source order.
function screenNames(file:string,modules:Map<string,Facts>,declarations:Map<string,Named[]>,page:boolean) {
  const local=(declarations.get(file) ?? []).map(site=>site.name)
  if (modules.get(file)?.exports.has('default')) {
    const binding=resolveBinding(modules,{file},'default')
    if (binding && (page || binding.step.file===file) &&
        declarations.get(binding.step.file)?.some(site=>site.name===binding.name))
      return [binding.name,...local.filter(name=>name!==binding.name)]
    // An anonymous or unresolved page gets its route as the heading. Naming
    // an unrelated button here would imply that it owns the entire page.
    if (page) return []
  }
  const stem=file.split('/').pop()!.replace(/\.[^.]+$/,'').toLowerCase()
  const first=local.find(s=>s.toLowerCase()===stem) ?? local.find(s=>/(Page|View|Form|Screen|Dialog|Wizard)$/.test(s))
  return first ? [first,...local.filter(name=>name!==first)] : local
}

function traceCalls(modules:Map<string,Facts>,start:Step,handler:Facts['handlers'][number],trace:WorkflowTrace) {
  const todo=[{step:start,body:handler.body}]
  const seen=new Set<Call>()
  for (const {step,body} of todo) {
    if (seen.has(body)) continue
    seen.add(body)
    for (const write of body.writes)
      trace.writes.push({...write,file:step.file,...edge(pathTo(step)),event:handler.site})
    for (const native of body.native??[])
      trace.nativeCalls.push({...native,...edge(pathTo(step)),event:handler.site})
    const facts=modules.get(step.file)!
    for (const name of body.calls) {
      const local=facts.functions.get(name)
      if (local) { todo.push({step,body:local}); continue }
      const [symbol,member]=name.split('.')
      const ref=facts.imports.get(symbol)
      if (!ref || !production(ref.file)) continue
      const dest=resolveBinding(modules,next(step,ref.file),member??ref.name)
      if (dest?.body && production(dest.step.file)) todo.push({step:dest.step,body:dest.body})
    }
  }
}

function testIndex(modules:Map<string,Facts>,routes:ReturnType<typeof routeEntries>) {
  const tests = new Map<string,Test[]>()
  const routeFiles = new Map<string,Set<string>>()
  const workspace=(file:string)=>/^(?:apps|packages|clients|libs)\/[^/]+\//.exec(file)?.[0]
  for (const {file,path} of routes) {
    if (!routeFiles.has(path)) routeFiles.set(path,new Set())
    routeFiles.get(path)!.add(file)
  }
  for (const [file,facts] of modules) {
    if (!testFile.test(file)) continue
    const seen=new Set<string>()
    function add(target:string,at:number,path:string[],match:Test['match']) {
      if (!production(target) || seen.has(target)) return
      seen.add(target)
      append(tests,target,{file,line:at,target,relation:path.length===2?'direct':'transitive',path,match})
    }
    for (const ref of facts.imports.values()) {
      const start=next({file},ref.file)
      const result=resolveBinding(modules,start,ref.name)
      const step=result?.step ?? start
      add(step.file,ref.line,pathTo(step),'screen-import')
    }
    for (const visit of facts.visits) {
      const candidates=routeFiles.get(visit.path)
      if (candidates?.size!==1) continue
      for (const target of candidates) {
        if (workspace(file) && workspace(file)!==workspace(target)) continue
        add(target,visit.line,[file,target],'route-visit')
      }
    }
  }
  return tests
}

export function traceWorkflows(files:Map<string,string>,snapshot:Snapshot):WorkflowReport {
  const routes=routeEntries(snapshot,files).filter(r=>production(r.file))
  const routesByFile=new Map<string,typeof routes>()
  for (const route of routes) append(routesByFile,route.file,route)
  const components=new Map<string,Named>()
  const declarations=new Map<string,Named[]>(), state=new Map<string,Named[]>()
  const errors=new Set(snapshot.findings.filter(f=>f.rule.startsWith('unsupported-') || f.rule.startsWith('unresolved-')).map(f=>f.file))
  for (const site of snapshot.resolution?.excludedConsumers ?? []) errors.add(site.file)
  for (const {file,line,id,kind,label} of snapshot.nodes) {
    if (!production(file)) continue
    const site={file,line,name:label}
    if (kind==='component') { components.set(id,site); append(declarations,file,site) }
    else if (kind==='state' && !/^on[A-Z]/.test(label)) append(state,file,site)
  }
  const rendered=new Map<string,Named[]>()
  const consumers=new Map<Named,Set<string>>()
  const imported=new Map<string,Set<string>>()
  for (const {from,to,kind} of snapshot.edges) {
    if ((kind==='imports' || kind==='reexports') && files.has(to)) {
      if (!imported.has(from)) imported.set(from,new Set())
      imported.get(from)!.add(to)
    }
    const component=components.get(to)
    if (kind!=='renders' || !component || !production(from)) continue
    append(rendered,from,component)
    if (from===component.file) continue
    if (!consumers.has(component)) consumers.set(component,new Set())
    consumers.get(component)!.add(from)
  }
  const modules=new Map<string,Facts>()
  const limits=new Set(snapshot.limits)
  const routePaths=new Set(routes.map(route=>route.path))
  for (const [file,source] of files) {
    if (!script.test(file) || fixture.test(file) || (!production(file) && !testFile.test(file))) continue
    // Restrict syntax links to the same resolved edges used by the source graph.
    try {
      modules.set(file,inspect(file,source,routePaths,name=>{
        const to=resolveFile(files,file,name,snapshot.resolution)
        return to && imported.get(file)?.has(to) ? to : undefined
      }))
    } catch {
      errors.add(file)
      limits.add('Could not inspect one or more script bodies for workflow calls.')
    }
  }
  const tests=testIndex(modules,routes)
  const screenFiles=new Set(routesByFile.keys())
  for (const {file,target} of stateNavigation(snapshot,files))
    if (target && target.file!==file) screenFiles.add(target.file)
  const entries=new Set(screenFiles)
  for (const [file,sites] of declarations) {
    if (screen.test(file) || (!shared.test(file) &&
      (modules.get(file)?.handlers.length || sites.some(site=>!consumers.has(site))))) entries.add(file)
  }
  for (const [file,mod] of modules) if (production(file) && !shared.test(file) && mod.handlers.length) entries.add(file)

  const traces:WorkflowTrace[]=[]
  for (const file of [...entries].sort(order)) {
    const screens=declarations.get(file) ?? []
    const localRoutes=routesByFile.get(file) ?? []
    const page=localRoutes.some(route=>route.origin==='app-convention' || route.origin==='pages-convention')
    const trace:WorkflowTrace={
      file,line:localRoutes[0]?.line ?? screens[0]?.line ?? modules.get(file)?.handlers[0]?.site.line ?? 1,
      area:sourceArea(file),routes:localRoutes.map(r=>r.path),screens:screenNames(file,modules,declarations,page),
      events:[],state:[],components:[],writes:[],nativeCalls:[],tests:[...tests.get(file)??[]],gaps:[]
    }
    const queue:Step[]=[{file}], visited=new Set([file]), emitted=new Set<Named>()
    let partial=false
    // Both routed and state-selected screen modules have their own traces.
    // Stop at those boundaries to keep sibling page events independent.
    for (const step of queue) {
      if (errors.has(step.file)) partial=true
      trace.state.push(...state.get(step.file)??[])
      for (const handler of modules.get(step.file)?.handlers ?? []) {
        trace.events.push(handler.site)
        traceCalls(modules,step,handler,trace)
      }
      for (const child of rendered.get(step.file)??[]) {
        if (emitted.has(child)) continue
        emitted.add(child)
        const target=next(step,child.file)
        trace.components.push({...child,...edge(pathTo(target)),shared:shared.test(child.file)||(consumers.get(child)?.size ?? 0)>1})
        if (visited.has(child.file) || screenFiles.has(child.file)) continue
        visited.add(child.file)
        queue.push(target)
      }
    }
    for (const target of new Set(trace.writes.map(w=>w.file))) if (target!==file) {
      for (const check of tests.get(target) ?? []) if (check.match!=='route-visit')
        trace.tests.push({...check,match:'write-import'})
    }
    trace.tests.sort(bySite)
    trace.events.sort(bySite)
    trace.writes.sort(bySite)
    trace.nativeCalls.sort(bySite)
    if (partial) trace.gaps.push('An unresolved or excluded import or a parser issue affects the source path.')
    if (trace.routes.length>1) trace.gaps.push('Multiple routes share this module. Check the target for each path.')
    if (!trace.events.length) trace.gaps.push('No supported event binding observed.')
    if (!trace.components.some(c=>c.shared)) trace.gaps.push('No resolved shared component observed.')
    if (!trace.writes.length) trace.gaps.push('No supported write traced from an observed handler.')
    if (!trace.tests.some(t=>t.match!=='write-import')) trace.gaps.push('No direct screen test import or unique route visit observed.')
    traces.push(trace)
  }
  return {
    version:1,engine:snapshot.engine,sourceDigest:snapshot.sourceDigest,verification:'not-run',
    stats:{traces:traces.length,withEvents:traces.filter(t=>t.events.length).length,
      withSharedComponents:traces.filter(t=>t.components.some(c=>c.shared)).length,
      withWrites:traces.filter(t=>t.writes.length).length,withTests:traces.filter(t=>t.tests.length).length,
      withGaps:traces.filter(t=>t.gaps.length).length},
    traces,nativeCalls:[...modules.values()].flatMap(facts=>facts.native).sort(bySite),limits:[...limits].sort()
  }
}
