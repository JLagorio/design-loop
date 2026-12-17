import {parse} from 'postcss'
import {color} from './color.js'
import type {Site} from './collect.js'
import {detached} from './fingerprint.js'

type Scope = 'root'|'theme'|'scoped'|'conditional'|'inline'
type Definition = Site & {scope:Scope,literal:string|null,embedded:boolean}
type Reference = Site & {name:string,hasFallback:boolean,inFallback:boolean,owner?:string}
type Use = Site & {kind:'css'|'inline'|'utility', owner?:string}
type Candidate = Site & {group:string,suffix:string}
type Token = {name:string,definitions:Definition[],uses:Use[]}
const order = (a:string,b:string)=>a<b ? -1 : a>b ? 1 : 0
const bySite = (a:Site,b:Site)=>order(a.file,b.file) || a.line-b.line
const safeName = /^--[\w-]{1,96}$/
const unit = /^[+-]?(?:\d{1,5}(?:\.\d{1,6})?|\.\d{1,6})(?:px|rem|em|%|ms|s|deg|vh|vw|ch)?$/

// Keep the whole alias graph, including nested fallbacks. String and URL
// payloads never become variable references. A fallback can be an expression,
// so preserve its position without recording its contents.
function references(value:string,site:Site,owner?:string) {
  const refs:Reference[]=[]
  if (!/var\s*\(/i.test(value)) return refs
  const stack:(Reference|undefined)[]=[]
  let fallbackDepth=0
  for (const hit of value.matchAll(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\/\*[^]*?\*\/|\burl\([^)]*\)|\bvar\(\s*(--[\w-]+)\s*(?=[,)])|[(),]/gi)) {
    if (hit[1]) {
      const ref= safeName.test(hit[1]) ? {...site,owner,name:detached(hit[1]),hasFallback:false,inFallback:fallbackDepth>0} : undefined
      stack.push(ref)
      if (ref) refs.push(ref)
    } else if (hit[0]==='(') stack.push(undefined)
    else if (hit[0]===')') {
      if (stack.pop()?.hasFallback) fallbackDepth--
    } else if (hit[0]===',') {
      const ref=stack.at(-1)
      if (ref && !ref.hasFallback) { ref.hasFallback=true; fallbackDepth++ }
    }
  }
  return refs
}

// Iterative strongly connected components allow long design ramps. Theme
// overrides can make a cycle conditional, so report groups for inspection.
function cyclicGroups(byName:Map<string,Token>,edges:Reference[]) {
  const next=new Map<string,string[]>(), prev=new Map<string,string[]>()
  for (const name of byName.keys()) {next.set(name,[]);prev.set(name,[])}
  for (const {owner,name} of edges) if (owner && next.has(owner) && next.has(name)) {
    next.get(owner)!.push(name); prev.get(name)!.push(owner)
  }
  const seen=new Set<string>(), finish:string[]=[]
  for (const name of next.keys()) {
    if (seen.has(name)) continue
    const queue=[{name,offset:0}]
    seen.add(name)
    while (queue.length) {
      const step=queue.at(-1)!, adjacent=next.get(step.name)!
      if (step.offset>=adjacent.length) {finish.push(step.name);queue.pop();continue}
      const child=adjacent[step.offset++]
      if (!seen.has(child)) {seen.add(child);queue.push({name:child,offset:0})}
    }
  }
  const result:string[][]=[]
  seen.clear()
  for (const name of finish.reverse()) {
    if (seen.has(name)) continue
    const group=[name]
    seen.add(name)
    for (const current of group) for (const child of prev.get(current)!) {
      if (!seen.has(child)) {seen.add(child);group.push(child)}
    }
    if (group.length>1 || next.get(name)!.includes(name)) result.push(group.sort(order))
  }
  return result.sort((a,b)=>order(a[0],b[0]))
}

const namespaces = new Map<string,string[]>([
  ['bg',['color']],['text',['text','color']],['border',['color']],['outline',['color']],['ring',['color']],
  ['fill',['color']],['stroke',['color']],['accent',['color']],['decoration',['color']],['caret',['color']],
  ['font',['font','font-weight']],['rounded',['radius']],['shadow',['shadow','color']],['leading',['leading']],
  ['tracking',['tracking']],['animate',['animate']],['ease',['ease']],['opacity',['opacity']],
  ...['p','px','py','pt','pb','pl','pr','m','mx','my','mt','mb','ml','mr','gap','gap-x','gap-y','w','h','size'].map((name):[string,string[]]=>[name,['spacing']])
])
const palette=/^(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|[1-9]00|950)|white|black)$/

export function systemTokens() {
  const byName=new Map<string,Token>(), uses:Reference[]=[], aliases:Reference[]=[], inline=new Set<Reference>()
  const utilities:Candidate[]=[], resets=new Set<string>(), errors:Site[]=[]
  let stylesheets=0, embedded=0,arbitrary=0
  function add(site:Site,prop:string,value:string,scope:Scope,isEmbedded:boolean) {
    const owner=safeName.test(prop) ? detached(prop) : undefined
    if (owner) {
      if (!byName.has(owner)) byName.set(owner,{name:owner,definitions:[],uses:[]})
      const literal=color(value) ?? (unit.test(value) ? detached(value) : null)
      byName.get(owner)!.definitions.push({...site,scope,literal,embedded:isEmbedded})
    }
    for (const ref of references(value,site,owner)) {
      uses.push(ref)
      if (owner) aliases.push(ref)
      if (scope==='inline') inline.add(ref)
    }
  }
  function css(file:string,source:string,offset=0,isEmbedded=false) {
    let root
    try {root=parse(source,{from:undefined,map:false})}
    catch {errors.push({file,line:offset+1});return}
    if (isEmbedded) embedded++
    else stylesheets++
    root.walkDecls(decl=>{
      const parent=decl.parent
      let scope:Scope='scoped'
      if (parent?.type==='atrule' && parent.name==='theme') {
        scope='theme'
        const reset=/^--(color|text|spacing|radius|leading|font)-\*$/.exec(decl.prop)
        if (reset && decl.value.trim()==='initial') resets.add(reset[1])
      } else if (parent?.type==='rule') {
        if (parent.parent?.type!=='root') scope='conditional'
        else if (/^(?:html|:root)$/.test(parent.selector.trim())) scope='root'
      }
      add({file,line:offset+(decl.source?.start?.line??1)},decl.prop,decl.value.trim(),scope,isEmbedded)
    })
  }
  function utility(token:string,site:Site) {
    if (token.length>192) return
    // Variants and opacity modifiers only split a utility outside brackets.
    // For example hover:text-[color:var(--ink)] still references --ink.
    let depth=0,start=0,end=token.length
    for (let i=0;i<token.length;i++) {
      if (token[i]==='[') depth++
      else if (token[i]===']') depth--
      else if (!depth && token[i]===':') start=i+1
      else if (!depth && token[i]==='/') {end=i;break}
    }
    if (depth) return
    const base=token.slice(start,end).replace(/^!?-?/,'').replace(/!$/,'')
    const match=/^(gap-[xy]|[a-z]+)-(.+)$/.exec(base)
    if (!match || !namespaces.has(match[1])) return
    if (match[2].startsWith('[')) {
      arbitrary++
      if (match[2].endsWith(']')) add(site,'',match[2],'inline',true)
      return
    }
    if (!/^[a-zA-Z\d_-]{1,80}$/.test(match[2])) return
    // Suffixes remain transient and are never returned as arbitrary values.
    utilities.push({...site,group:detached(match[1]),suffix:detached(match[2])})
  }
  function finish() {
    const unresolved:Reference[]=[],resetCandidates:Site[]=[]
    for (const ref of uses) {
      const item=byName.get(ref.name)
      if (!item) unresolved.push(ref)
      else item.uses.push({file:ref.file,line:ref.line,owner:ref.owner,kind:inline.has(ref)?'inline':'css'})
    }
    let mapped=0,ambiguous=0
    const theme=new Map([...byName].filter(([,t])=>t.definitions.some(d=>d.scope==='theme')))
    for (const {group,suffix,file,line} of utilities) {
      const spaces=namespaces.get(group)!
      const targets=spaces.map(ns=>theme.get('--'+ns+'-'+suffix)).filter((t):t is Token=>!!t)
      if (targets.length===1) {
        mapped++
        targets[0].uses.push({file,line,kind:'utility'})
      } else if (targets.length>1) ambiguous++
      else if (resets.has('color') && spaces.includes('color') && palette.test(suffix)) resetCandidates.push({file,line})
    }
    const tokens=[...byName.values()].sort((a,b)=>order(a.name,b.name))
    for (const t of tokens) {t.definitions.sort(bySite);t.uses.sort(bySite)}
    return {
      tokens,aliases:aliases.sort(bySite),unresolved:unresolved.sort(bySite),cycles:cyclicGroups(byName,aliases),
      css:{stylesheets,embedded,errors:errors.sort(bySite)},
      tailwind:{resets:[...resets].sort(),utilities:utilities.length+arbitrary,mapped,ambiguous,arbitrary,
        resetCandidates:resetCandidates.sort(bySite)}
    }
  }
  return {css,inline:(site:Site,prop:string,value:string)=>add(site,prop,value,'inline',true),utility,finish}
}
