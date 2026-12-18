import type {JSXElement,Node} from '@babel/types'
import {fingerprint} from '../design/fingerprint.js'
import {parseSource,walk} from '../discovery/source.js'
import type {Peer,Site} from './peer-types.js'

function literal(node:Node|null|undefined) {
  if (node?.type==='StringLiteral') return node.value
  if (node?.type==='TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked
}

function classList(node:Node|null|undefined) {
  if (node?.type!=='CallExpression' || node.callee.type!=='Identifier' ||
      !/^(?:clsx|classNames|cn)$/.test(node.callee.name)) return literal(node)
  const values=node.arguments.map(literal)
  if (values.every(value=>value!=null)) return values.join(' ')
}

function recipe(node:JSXElement) {
  const el=node.openingElement
  if (el.name.type!=='JSXIdentifier') return
  const tag=el.name.name
  if (!/^(button|input|select|textarea)$/.test(tag)) return

  const attrs=new Map<string,Node|null|undefined>()
  for (const attr of el.attributes) {
    if (attr.type==='JSXSpreadAttribute' || attr.name.type!=='JSXIdentifier') return
    const key=attr.name.name
    if (attrs.has(key) || key==='style' || key==='sx') return
    attrs.set(key,attr.value?.type==='JSXExpressionContainer' ? attr.value.expression : attr.value)
  }
  if (attrs.has('className') && attrs.has('class')) return
  const raw=classList(attrs.get('className') ?? attrs.get('class'))
  if (!raw) return
  const classes=raw.trim().split(/\s+/).sort()
  if (classes.some(c=>/^(fixed|absolute)$/.test(c))) {
    const coversX=classes.includes('inset-x-0') || classes.includes('left-0') && classes.includes('right-0')
    const coversY=classes.includes('inset-y-0') || classes.includes('top-0') && classes.includes('bottom-0')
    if (classes.includes('inset-0') || coversX && coversY) return
  }

  // State changes may legitimately require a different control. Separate
  // submit, reset, toggle, disclosure, tab and icon-only actions up front.
  const type=attrs.has('type') ? literal(attrs.get('type'))?.toLowerCase() : tag==='input' ? 'text' : ''
  const role=attrs.has('role') ? literal(attrs.get('role')) : ''
  if (role==null || type==null) return
  if (tag==='input' && !/^(text|search|email|tel|url|password|number|checkbox|radio)$/.test(type)) return
  if (tag==='button' && !/^(button|submit|reset)?$/.test(type)) return
  const states=['aria-pressed','aria-checked','aria-expanded','aria-haspopup','aria-selected','multiple']
    .filter(key=>attrs.has(key))
  const children=node.children.filter(c=>c.type!=='JSXText' || c.value.trim())
  const icon=tag==='button' && children.length===1 && children[0].type==='JSXElement' &&
    children[0].openingElement.name.type==='JSXIdentifier' && /^(?:svg|img|\w*Icon)$/.test(children[0].openingElement.name.name)

  // Only vary size, padding and explicit disabled styles. Keep every other
  // class (including unrecognized names and hover/focus colors) in the key.
  const core:string[]=[],size:string[]=[],padding:string[]=[],disabled:string[]=[]
  const families=new Set<string>()
  for (const token of classes) {
    if (/^(?:aria-)?disabled:/.test(token)) disabled.push(token)
    else if (/^p[xytrblse]?-/.test(token)) padding.push(token)
    else if (/^(?:h|w|size)-/.test(token)) size.push(token)
    else {
      core.push(token)
      if (/^(?:border-0|bg-transparent|outline-none|rounded-none|shadow-none|ring-0)$/.test(token)) continue
      const family=/^(bg|text|border|rounded|font|shadow|ring|outline)(?:-|$)/.exec(token)?.[1]
      if (family) families.add(family)
    }
  }
  const named=classes.length>1 && classes.some(c=>/^(?:btn|button|input|select|textarea)(?:[-_]|$)/i.test(c))
  if (!named && families.size<2) return
  // Named control classes and two generic indicators support exact comparisons only.
  const key=fingerprint([tag,type,role,states,icon,named || families.size<3 ? classes : core])
  return {tag,key,size:fingerprint(size),padding:fingerprint(padding),disabled:fingerprint(disabled)}
}

type Group={tag:string,sites:Site[],size:string,padding:string,disabled:string,differences:Set<string>}

export function stylePeers(files:Map<string,string>,target:string):Peer[] {
  const groups=new Map<string,Group>()
  function visit(file:string) {
    if (!/\.[mc]?(?:jsx?|tsx)$/i.test(file)) return
    const source=files.get(file)
    if (!source?.includes('<')) return
    let ast
    try {ast=parseSource(file,source)} catch {return}
    walk(ast.program,node=>{
      if (node.type!=='JSXElement') return
      const style=recipe(node)
      if (!style) return
      let group=groups.get(style.key)
      if (!group) {
        if (file!==target) return
        group={...style,sites:[],differences:new Set()}
        groups.set(style.key,group)
      }
      group.sites.push({file,line:node.loc?.start.line ?? 1})
      if (style.size!==group.size) group.differences.add('sizing')
      if (style.padding!==group.padding) group.differences.add('padding')
      if (style.disabled!==group.disabled) group.differences.add('disabled-state styling')
    })
  }
  visit(target)
  if (!groups.size) return []
  for (const file of [...files.keys()].sort()) if (file!==target) visit(file)

  const peers:Peer[]=[]
  for (const {tag,sites,differences} of groups.values()) {
    if (!sites.some(s=>s.file!==target)) continue
    const count=sites.length+' native '+tag+'s'
    peers.push({
      rule:differences.size ? 'control-style-variation' : 'shared-control-style',
      sites,
      observation:differences.size ? count+' share the same classes except for '+new Intl.ListFormat('en').format(differences)+'.'
        : count+' use the same set of visual classes.',
      check:'Compare the rendered controls at rest, on hover, at keyboard focus and when disabled. Check whether an existing variant covers these states.',
      exception:'Keep separate implementations when the controls require different behavior, layout or accessibility semantics.'
    })
  }
  return peers
}
