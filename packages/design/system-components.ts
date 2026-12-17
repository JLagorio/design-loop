import type {Node} from '@babel/types'
import type {Snapshot} from '../core/index.js'
import {resolveFile} from '../discovery/resolution.js'
import {parseSource,walk} from '../discovery/source.js'
import type {Site} from './collect.js'
import {detached,fingerprint} from './fingerprint.js'
import type {systemTokens} from './system-tokens.js'

type Dictionary = ReturnType<typeof systemTokens>
type Member = {name:string,line:number,optional:boolean|null}
type Axis = {name:string,options:string[],default?:string,observed:{value:string,sites:Site[]}[],dynamic:number}
type Component = Site & {
  id:string,name:string,consumers:string[],shared:boolean,stories:string[],props:Member[],variants:Axis[],
  interactions:(Site & {event:string})[],spreadSites:Site[]
}
type Render = Site & {props:Map<string,string|null>,spread:boolean}
type Recipe = Site & {name:string,variants:Axis[]}
const axisName=/^(?:variant|size|tone|density|intent|appearance|weight|shape|radius|orientation|emphasis|colorScheme|placement|scale|align)$/
const identifier=/^[a-zA-Z_$][\w$-]{0,79}$/
const designOption=(value:string)=>/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,31}$/.test(value) &&
  !/(?:secret|password|private|credential|access.?token|api.?key)|^(?:sk_|pk_live_|gh[pousr]_|github_pat_|AKIA|ASIA)|[a-f0-9]{20}/i.test(value)
const order=(a:string,b:string)=>a<b?-1:a>b?1:0
const bySite=(a:Site,b:Site)=>order(a.file,b.file)||a.line-b.line
const line=(n:Node)=>n.loc?.start.line ?? 1
const key=(n:Node|null|undefined)=>n?.type==='Identifier'||n?.type==='JSXIdentifier' ? n.name : n?.type==='StringLiteral'? n.value:''
const literal=(n:Node|null|undefined)=>n?.type==='StringLiteral' ? n.value : n?.type==='TemplateLiteral'&&!n.expressions.length ? n.quasis[0]?.value.cooked : undefined
function unbox(n?:Node|null) {
  while (n && (n.type==='TSAsExpression' || n.type==='TSSatisfiesExpression' || n.type==='TSNonNullExpression')) n=n.expression
  return n
}
function entries(n:Node|null|undefined) {
  const props=new Map<string,Node>()
  n=unbox(n)
  if (n?.type==='ObjectExpression') for (const p of n.properties) {
    if (p.type==='ObjectProperty' && !p.computed) props.set(key(p.key),p.value)
  }
  return props
}
function axis(name:string,options:string[],initial?:string):Axis {
  const values=[...new Set(options.filter(designOption).map(detached))].sort()
  return {name:detached(name),options:values,default:initial && values.includes(initial) ? detached(initial) : undefined,observed:[],dynamic:0}
}

function localType(n:Node|undefined,types:Map<string,Node>) {
  const seen=new Set<string>()
  while (n?.type==='TSTypeReference') {
    const name=key(n.typeName)
    if (seen.has(name)) return
    seen.add(name)
    n=types.get(name)
  }
  return n
}
function contract(item:Component,node:Node,types:Map<string,Node>,recipes:Map<string,Recipe>) {
  if (node.type==='CallExpression' && /^(memo|forwardRef)$/.test(key(node.callee.type==='MemberExpression'?node.callee.property:node.callee)))
    node=node.arguments[0] ?? node
  if (node.type!=='FunctionDeclaration' && node.type!=='FunctionExpression' && node.type!=='ArrowFunctionExpression') return
  const members=new Map<string,Member>(), axes=new Map<string,Axis>(), defaults=new Map<string,string>()
  const param=node.params[0]
  if (param?.type==='ObjectPattern') for (const prop of param.properties) {
    if (prop.type!=='ObjectProperty' || prop.computed) continue
    const name=key(prop.key)
    if (!identifier.test(name)) continue
    members.set(name,{name:detached(name),line:line(prop),optional:null})
    const initial=prop.value.type==='AssignmentPattern' ? literal(prop.value.right) : undefined
    if (initial && axisName.test(name)) defaults.set(name,initial)
  }
  const annotation=param && 'typeAnnotation' in param ? param.typeAnnotation : undefined
  const root=annotation?.type==='TSTypeAnnotation'?annotation.typeAnnotation:undefined
  const stack:Node[]=root?[root]:[]
  const seen=new Set<Node>()
  for (const input of stack) {
    const type=localType(input,types)
    if (!type || seen.has(type)) continue
    seen.add(type)
    if (type.type==='TSIntersectionType') {for (const t of type.types) stack.push(t);continue}
    if (type.type==='TSInterfaceDeclaration') {
      for (const inherited of type.extends ?? []) {
        const parent=types.get(key(inherited.expression))
        if (parent) stack.push(parent)
      }
    }
    const fields=type.type==='TSInterfaceDeclaration'?type.body.body:type.type==='TSTypeLiteral'?type.members:[]
    for (const field of fields) {
      if (field.type!=='TSPropertySignature' || field.computed) continue
      const name=key(field.key)
      if (!identifier.test(name) || members.get(name)?.optional!=null) continue
      members.set(name,{name:detached(name),line:line(field),optional:!!field.optional})
      if (!axisName.test(name)) continue
      const target=localType(field.typeAnnotation?.typeAnnotation,types)
      if (target?.type!=='TSUnionType') continue
      const options:string[]=[]
      for (const value of target.types) if (value.type==='TSLiteralType' && value.literal.type==='StringLiteral') options.push(value.literal.value)
      const result=axis(name,options,defaults.get(name))
      if (result.options.length) axes.set(name,result)
    }
  }
  walk(node.body,n=>{
    if (n.type==='CallExpression') {
      const recipe=recipes.get(key(n.callee))
      for (const v of recipe?.variants ?? []) if (!axes.has(v.name)) axes.set(v.name,axis(v.name,v.options,defaults.get(v.name)??v.default))
    }
    if (n.type==='JSXSpreadAttribute') item.spreadSites.push({file:item.file,line:line(n)})
    if (n.type!=='JSXAttribute') return
    const event=key(n.name)
    if (!/^on[A-Z][A-Za-z0-9]{0,62}$/.test(event)) return
    const val=n.value?.type==='JSXExpressionContainer'?n.value.expression:n.value
    if (!val || val.type==='NullLiteral' || val.type==='BooleanLiteral' || val.type==='Identifier' && val.name==='undefined') return
    item.interactions.push({file:item.file,line:line(n),event:detached(event)})
  })
  item.variants=[...axes.values()].sort((a,b)=>order(a.name,b.name))
  item.props=[...members.values()].sort((a,b)=>order(a.name,b.name))
}

export function systemComponents(files:Map<string,string>,snapshot:Snapshot,tokens:Dictionary,production:(file:string)=>boolean) {
  const components=new Map<string,Component>(), renders=new Map<string,Render[]>()
  const bindings=new Map<string,Component[]>()
  const styles=new Map<string,Site[]>(), recipes:Recipe[]=[], errors:Site[]=[]
  let scripts=0,dynamicClasses=0,inlineStyles=0
  for (const n of snapshot.nodes) if (n.kind==='component' && production(n.file)) {
    components.set(n.id,{id:n.id,name:n.label,file:n.file,line:n.line,consumers:[],shared:false,stories:[],props:[],variants:[],interactions:[],spreadSites:[]})
  }
  for (const edge of snapshot.edges) {
    const target=components.get(edge.to)
    if (!target) continue
    if (edge.kind==='covers') target.stories.push(edge.from)
    if (edge.kind!=='renders' || !production(edge.from)) continue
    if (edge.from!==target.file) target.consumers.push(edge.from)
    if (!bindings.has(edge.from)) bindings.set(edge.from,[])
    bindings.get(edge.from)!.push(target)
  }

  function classes(raw:string,site:Site,complete:boolean) {
    const value=raw.trim()
    if (!value) return
    if (complete) {
      const hash=fingerprint(value.replace(/\s+/g,' '))
      if (!styles.has(hash)) styles.set(hash,[])
      styles.get(hash)!.push(site)
    }
    for (const token of value.split(/\s+/)) tokens.utility(token,site)
  }

  function fragments(expr:Node,file:string) {
    const stack=[expr]
    for (const node of stack) {
      const site={file,line:line(node)}
      const raw=literal(node)
      if (raw!=null) {classes(raw,site,false);continue}
      switch (node.type) {
        case 'TemplateLiteral':
          for (const [i,q] of node.quasis.entries()) {
            let part=q.value.cooked ?? ''
            if (i>0) part=part.replace(/^\S+/,'')
            if (i<node.expressions.length) part=part.replace(/\S+$/,'')
            classes(part,{file,line:line(q)},false)
          }
          break
        case 'ConditionalExpression': stack.push(node.consequent,node.alternate);break
        case 'LogicalExpression': stack.push(node.right);break
        case 'CallExpression':
          if (/^(?:clsx|cn|classNames|twMerge|cx)$/.test(key(node.callee)))
            for (const arg of node.arguments) stack.push(arg)
          break
        case 'ArrayExpression': for (const item of node.elements) if (item) stack.push(item);break
        case 'ObjectExpression':
          for (const prop of node.properties) if (prop.type==='ObjectProperty' && !prop.computed) classes(key(prop.key),site,false)
          break
      }
    }
  }
  function script(file:string,source:string) {
    let program
    try {program=parseSource(file,source).program}
    catch {errors.push({file,line:1});return}
    scripts++
    const types=new Map<string,Node>(), bodies=new Map<string,Node>(), calls=new Map<string,string>()
    const locals=new Map<string,Component>(), inScope=bindings.get(file) ?? []
    const localRecipes=new Map<string,Recipe>()
    for (const decl of program.body) {
      if (decl.type==='ImportDeclaration') {
        const path=decl.source.value
        const dst=resolveFile(files,file,path,snapshot.resolution)
        for (const spec of decl.specifiers) {
          const name=spec.local.name
          const imported=spec.type==='ImportSpecifier'?key(spec.imported):''
          if (path==='class-variance-authority' && imported==='cva' || path==='tailwind-variants' && imported==='tv') calls.set(name,imported)
          if (!dst) continue
          // Require an actual render edge. Ambiguous aliases remain unassigned.
          const candidates=inScope.filter(c=>c.file===dst && (!imported || c.name===imported))
          if (candidates.length===1) locals.set(name,candidates[0])
        }
        continue
      }
      const node=decl.type==='ExportDefaultDeclaration' || decl.type==='ExportNamedDeclaration' ? decl.declaration : decl
      if (!node) continue
      if (node.type==='TSInterfaceDeclaration') types.set(node.id.name,node)
      if (node.type==='TSTypeAliasDeclaration') types.set(node.id.name,node.typeAnnotation)
      if (node.type==='FunctionDeclaration' && node.id) bodies.set(node.id.name,node)
      if (node.type==='VariableDeclaration') for (const d of node.declarations)
        if (d.id.type==='Identifier' && d.init) bodies.set(d.id.name,d.init)
    }
    for (const [name,value] of bodies) {
      const node=unbox(value)
      if (!node) continue
      const component=components.get(file+'#component:'+name)
      if (component) locals.set(name,component)
      if (node.type!=='CallExpression') continue
      const fn=calls.get(key(node.callee))
      if (!fn) continue
      const options=entries(node.arguments[fn==='cva'?1:0])
      const initial=entries(options.get('defaultVariants'))
      const base=fn==='cva'?node.arguments[0]:options.get('base')
      if (base) fragments(base,file)
      const variants:Axis[]=[]
      for (const [name,settings] of entries(options.get('variants'))) {
        if (!axisName.test(name)) continue
        const opts=entries(settings)
        const v=axis(name,[...opts.keys()],literal(initial.get(name))??undefined)
        if (v.options.length) variants.push(v)
        for (const item of opts.values()) fragments(item,file)
      }
      if (variants.length && identifier.test(name)) {
        const recipe={name:detached(name),file,line:line(node),variants}
        localRecipes.set(name,recipe);recipes.push(recipe)
      }
    }
    for (const [name,body] of bodies) {
      const component=components.get(file+'#component:'+name), node=unbox(body)
      if (component && node) contract(component,node,types,localRecipes)
    }
    walk(program,(node,parent)=>{
      if (node.type==='TemplateLiteral' && node.expressions.length===0 &&
          (parent?.type==='VariableDeclarator' && /(?:^css$|^styles?$|(?:Css|CSS|Styles))$/.test(key(parent.id)) ||
           parent?.type==='TaggedTemplateExpression' && key(parent.tag)==='css')) {
        const raw=node.quasis[0]?.value.cooked
        if (raw && raw.includes('{') && raw.includes(':')) tokens.css(file,raw,line(node)-1,true)
      }
      if (node.type!=='JSXOpeningElement') return
      const local=key(node.name), target=locals.get(local)
      const attrs:Render = {file,line:line(node),props:new Map(),spread:false}
      for (const a of node.attributes) {
        if (a.type==='JSXSpreadAttribute') {attrs.spread=true;continue}
        const name=key(a.name)
        const value=a.value?.type==='JSXExpressionContainer'?a.value.expression:a.value
        if (!value) continue
        if (name==='className' || name==='class') {
          const site={file,line:line(a)}
          const raw=literal(value)
          if (raw!=null) classes(raw,site,true)
          else {dynamicClasses++;fragments(value,file)}
        }
        if (name==='style') {
          inlineStyles++
          for (const [prop,arg] of entries(value)) {
            const raw=literal(arg)
            if (raw!=null) tokens.inline({file,line:line(arg)},prop,raw.trim())
          }
        }
        if (target && axisName.test(name)) {
          const val=literal(value)
          attrs.props.set(detached(name),val && designOption(val)?detached(val):null)
        }
      }
      if (target) {
        if (!renders.has(target.id)) renders.set(target.id,[])
        renders.get(target.id)!.push(attrs)
      }
    })
  }
  function finish() {
    const list=[...components.values()].sort(bySite)
    for (const component of list) {
      component.consumers.sort()
      component.shared=component.consumers.length>=2 || /(?:^|\/)(ui|ui-kit|shared|primitives|design-system)(?:\/|$)/i.test(component.file)
      for (const v of component.variants) {
        const groups=new Map<string,Site[]>()
        for (const site of renders.get(component.id) ?? []) {
          const value=site.props.has(v.name)?site.props.get(v.name):v.default
          if (site.spread || !value || !v.options.includes(value)) {v.dynamic++;continue}
          if (!groups.has(value)) groups.set(value,[])
          groups.get(value)!.push({file:site.file,line:site.line})
        }
        v.observed=[...groups].sort(([a],[b])=>order(a,b)).map(([value,sites])=>({value,sites:sites.sort(bySite)}))
      }
    }
    const groups=[...styles.values()].map(sites=>({sites:sites.sort(bySite),files:new Set(sites.map(s=>s.file)).size}))
      .sort((a,b)=>b.files-a.files || b.sites.length-a.sites.length || bySite(a.sites[0],b.sites[0]))
    return {components:list,recipes:recipes.sort(bySite),styleGroups:groups,scripts:{scripts,errors:errors.sort(bySite),dynamicClasses,inlineStyles}}
  }
  return {script,finish}
}
