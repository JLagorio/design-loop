import {isDeepStrictEqual} from 'node:util'
import {createHash} from 'node:crypto'
import {linkSync,mkdirSync,mkdtempSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Records} from '../../skills/design-loop/scripts/records.mjs'
import type {Entry,Event,Site,Trait} from './types.js'

const location='.design-loop/partner'
const hash=(v:Buffer|string)=>createHash('sha256').update(v).digest('hex')
const traits:Trait[]=['context','recovery','speed','clarity','confirmation','accessibility']
const digest=(s:unknown)=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
const filled=(s:unknown)=>typeof s==='string' && s.trim() && s.length<=4000 &&
  !/^(todo|tbd|unknown|placeholder)$/i.test(s.trim())
function fields(value:unknown,keys:string) {
  if (!value||typeof value!=='object'||Array.isArray(value)||
    Object.keys(value).sort().join(' ')!==keys.split(' ').sort().join(' ')) throw Error('Expected fields '+keys)
}

function validate(e:Event) {
  if (!e || typeof e!=='object') throw Error('Expected a partner event')
  let valid=false
  switch(e.kind) {
    case 'forecast':
      fields(e,'kind opportunity workflow choices baseline recommended support subject')
      valid=!!filled(e.opportunity)&&!!filled(e.workflow)&&digest(e.subject)&&Array.isArray(e.choices)&&
        e.choices.every(filled)&&e.choices.includes(e.baseline)&&e.choices.includes(e.recommended)&&
        Array.isArray(e.support)&&e.support.every(digest)
      break
    case 'selection':
      fields(e,'kind target choice reason evidence')
      valid=digest(e.target)&&!!filled(e.choice)&&!!filled(e.reason)
      break
    case 'proposal': {
      fields(e,'kind item evidence')
      const item=e.item
      fields(item,'workflow title hypothesis metric score reason traits options')
      const tags=(a:Trait[])=>Array.isArray(a)&&a.every(t=>traits.includes(t))&&new Set(a).size===a.length
      valid=[item.workflow,item.title,item.hypothesis,item.metric,item.reason].every(filled)&&
        Number.isInteger(item.score)&&item.score>=0&&item.score<=100&&tags(item.traits)&&item.traits.length>0&&
        Array.isArray(item.options)&&item.options.length===4&&item.options.every(o=>{
          fields(o,'id title benefits costs steps risk')
          return typeof o.id==='string'&&/^[a-z][a-z0-9-]{0,39}$/.test(o.id)&&!!filled(o.title)&&!!filled(o.risk)&&
            tags(o.benefits)&&tags(o.costs)&&!o.benefits.some(t=>o.costs.includes(t))&&
            Array.isArray(o.steps)&&o.steps.length>0&&o.steps.length<=20&&o.steps.every(filled)
        })&&new Set(item.options.map(o=>o.id)).size===4&&new Set(item.options.map(o=>o.title.trim())).size===4
      break
    }
    case 'answer':
      fields(e,'kind question answer source evidence')
      valid=!!filled(e.question)&&!!filled(e.answer)&&['owner','research','assumption'].includes(e.source)
      break
    case 'decision':
      fields(e,'kind workflow trait direction when reason evidence')
      valid=!!filled(e.workflow)&&!!filled(e.reason)&&traits.includes(e.trait)&&['prefer','avoid'].includes(e.direction)&&
        Array.isArray(e.when)&&e.when.every(t=>traits.includes(t))&&new Set(e.when).size===e.when.length
      break
    case 'outcome':
      fields(e,'kind target metric before after better guardrails evidence')
      valid=digest(e.target)&&!!filled(e.metric)&&Number.isFinite(e.before)&&Number.isFinite(e.after)&&
        ['lower','higher'].includes(e.better)&&typeof e.guardrails==='boolean'
      break
    case 'revoke':
      fields(e,'kind target reason')
      valid=digest(e.target)&&!!filled(e.reason)
      break
    case 'review':
      fields(e,'kind subject role reviewer verdict critique counterexample evidence')
      valid=digest(e.subject)&&['product','research','design','engineering'].includes(e.role)&&!!filled(e.reviewer)&&
        ['pass','challenge'].includes(e.verdict)&&!!filled(e.critique)&&!!filled(e.counterexample)
      break
    case 'disposition':
      fields(e,'kind opportunity state reason')
      valid=!!filled(e.opportunity)&&!!filled(e.reason)&&['investigate','planned','deferred','done'].includes(e.state)
      break
  }
  if(!valid) throw Error('Invalid partner event')
  if('evidence' in e) {
    if(!Array.isArray(e.evidence)||e.evidence.length>32||(!e.evidence.length&&!(e.kind==='answer'&&e.source!=='research')))
      throw Error('Cite supporting evidence')
    for(const site of e.evidence) {
      fields(site,'file line')
      if(!filled(site.file)||!Number.isSafeInteger(site.line)||site.line<1) throw Error('Invalid partner citation')
    }
  }
}

type RecordBody={previous:string|null,revision:string,at:string,event:Event,hashes:string[]}
type Row=RecordBody & {id:string}
const number=(index:number)=>String(index+1).padStart(8,'0')+'.json'
const id=(data:RecordBody)=>hash(JSON.stringify(data))

// Events bind to their supporting files. New unrelated code does not erase a preference.
// Reviews and backlog states also depend on the entire analyzed revision.
export function journal(root:string,revision:string) {
  const db=new Records(root)
  const entries:Entry[]=[]
  const revoked=new Set<string>()
  const files=new Map<string,{hash:string,lines:string[]}>()
  function citation(site:Site) {
    let file=files.get(site.file)
    if(!file) {
      if(site.file.startsWith(location+'/')) throw Error('Cite evidence outside the journal')
      const bytes=db.read(site.file)
      file={hash:hash(bytes),lines:bytes.toString('utf8').split(/\r?\n/)}
      files.set(site.file,file)
    }
    if(!file.lines[site.line-1]?.trim()) throw Error('Cite a nonblank line in '+site.file)
    return file.hash
  }
  const active=()=>entries.filter(x=>!revoked.has(x.id)&&x.event.kind!=='revoke'&&
    !((x.event.kind==='outcome'||x.event.kind==='selection')&&revoked.has(x.event.target)))
  let head:string|null=null
  function apply(row:Row) {
    const {id:key,...body}=row
    fields(body,'previous revision at event hashes')
    const {event,hashes}=body
    validate(event)
    if(!digest(body.revision)||head!==body.previous||key!==id(body)||!Number.isFinite(Date.parse(body.at))||
      !Array.isArray(hashes)||hashes.length!==('evidence' in event?event.evidence.length:0)||!hashes.every(digest))
      throw Error('Damaged partner history')
    if(event.kind==='selection') {
      const target=active().find(x=>x.id===event.target)
      if(!target||target.event.kind!=='forecast'||!target.event.choices.includes(event.choice)||
        active().some(x=>x.event.kind==='selection'&&x.event.target===event.target))
        throw Error('Expected a matching unscored forecast')
    }
    if(event.kind==='revoke'||event.kind==='outcome') {
      const target=active().find(x=>x.id===event.target)
      if(!target||event.kind==='outcome'&&target.event.kind!=='decision') throw Error('Expected an active target')
      if(event.kind==='revoke') revoked.add(target.id)
    }
    let current=body.revision===revision||!['review','disposition'].includes(event.kind)
    if('evidence' in event) {
      try {current=current&&event.evidence.every((s,i)=>citation(s)===hashes[i])}
      catch {current=false}
    }
    head=key
    entries.push({id:key,revision:body.revision,event,current,at:body.at})
  }
  if(db.has(location)) {
    const names=readdirSync(db.path(location)).filter(n=>n!=='.gitignore'&&!n.startsWith('.stage-')).sort()
    names.forEach((name,i)=>{
      if(name!==number(i)) throw Error('Unexpected file or gap in partner history')
      apply(db.json(location+'/'+name) as Row)
    })
  }
  function prepare(input:string,forecast?:(opportunity:string)=>Extract<Event,{kind:'forecast'}>) {
    const data=db.json(input) as {revision:string,head:string|null,event:Event}
    fields(data,'revision head event')
    if(data.revision!==revision||data.head!==head) throw Error('Outdated partner input. Recheck revision and head.')
    let event=data.event
    if(event?.kind==='forecast') {
      fields(event,'kind opportunity')
      if(!forecast) throw Error('Missing partner context')
      event=forecast(event.opportunity)
    }
    validate(event)
    if(['answer','proposal','decision','outcome'].includes(event.kind)) {
      const same=active().some(x=>x.current&&isDeepStrictEqual(x.event,event))
      if(same) throw Error('Equivalent active event already recorded')
    }
    const hashes='evidence' in event?event.evidence.map(citation):[]
    const body={previous:head,revision,at:new Date().toISOString(),event,hashes}
    const row={id:id(body),...body}
    const name=number(entries.length)
    apply(row)
    return {row,save(){
      if(!db.has(location)) {
        mkdirSync(join(db.path('.design-loop'),'partner'),{mode:0o700})
        writeFileSync(join(db.path(location),'.gitignore'),'*\n',{flag:'wx',mode:0o600})
      }
      const dir=db.path(location)
      const temp=mkdtempSync(join(dir,'.stage-'))
      try {
        const source=join(temp,'event')
        writeFileSync(source,JSON.stringify(row,null,2)+'\n',{flag:'wx',mode:0o600})
        linkSync(source,join(db.path(location),name))
      } finally {rmSync(temp,{recursive:true,force:true})}
    }}
  }
  return {active,entries,prepare,get head():string|null{return head}}
}
