import {createHash} from 'node:crypto'
import {closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, realpathSync} from 'node:fs'
import {join} from 'node:path'
import {policy, productRoot} from '../core/config.js'
import {scan} from '../discovery/source.js'
import {viewManifest} from '../store/index.js'
import {initStatus} from './index.js'
import {areaNotePath} from './notes.js'

import type {Changes} from './delta.js'

export type SurveyCoverage = Changes & {
  digest:string
  sourceDigest:string
  reviewSample?:{files:string[],areas:unknown[]}
  coverage?:'unsupported'|'partial'|'scanned'
  enumerationComplete?:boolean
  skippedFiles?:number
  productionAreas:{id:string,page:string}[]
  included:{file:string,area?:string,status?:'indexed'|'unsupported-syntax'|'limited-markup'}[]
}
type State = 'pending'|'invalid'|'stale'|'unresolved'|'source-checked'
type Area = {id:string,key:string,path:string,state:State,reason?:string}
type Status = {
  state:'current'|'missing'|'stale'|'damaged'
  digest?:string
  counts:Record<State|'total',number>
  areas:Area[]
  remaining:string[]
  verification:'not-assessed'
}
type Citation = {file:string,line:number}
export type Detail = {
  sources:string[],task?:string,behavior?:string,consequence?:string,risk?:string,
  test?:string,assertion?:string,gap?:string,unknown?:string,next?:string
}
type Entry = {
  detail?:Detail
  area:Area
  path:string
  state:State
  reason?:string
  citations?:Citation[]
  signature?:string
}
const hex = /^[a-f0-9]{64}$/
const hash = (body:string|Buffer)=>createHash('sha256').update(body).digest('hex')
const tests = /(?:^|\/)(?:__tests__|tests?|specs?|e2e)\/|\.(?:test|spec|e2e|cy)\.[^/]+$/i

function report(state:Status['state'], areas:Area[]=[], digest?:string):Status {
  const counts = {total:areas.length,pending:0,invalid:0,stale:0,unresolved:0,'source-checked':0}
  const remaining:string[] = []
  for (const area of areas) {
    counts[area.state]++
    if (area.state!=='source-checked') remaining.push(area.id)
  }
  return {state,...(digest ? {digest}:{}),counts,areas,remaining,verification:'not-assessed'}
}

// Paths here are fixed by the engine, never by an author or a Markdown link.
// Check both the parent chain and the opened descriptor before and after reads.
export function read(root:string, relative:string) {
  const file = join(root,relative)
  const stat = lstatSync(file,{throwIfNoEntry:false})
  if (!stat) return
  if (!stat.isFile() || stat.nlink!==1 || realpathSync(file)!==file) throw Error('Unsafe survey input')
  const fd = openSync(file,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    function check() {
      const opened=fstatSync(fd)
      if (!opened.isFile() || opened.nlink!==1 || opened.dev!==stat!.dev || opened.ino!==stat!.ino ||
        opened.mtimeMs!==stat!.mtimeMs || opened.ctimeMs!==stat!.ctimeMs || opened.size!==stat!.size)
        throw Error('Survey input changed')
    }
    check()
    const bytes = readFileSync(fd)
    check()
    if (bytes.length!==stat.size || realpathSync(file)!==file) throw Error('Incomplete survey input')
    return bytes
  } finally {closeSync(fd)}
}

function parse(area:Area,path:string,lines:string[],digest:string,owners:Map<string,string|undefined>):Entry {
  const invalid = (reason:string):Entry=>({area,path,state:'invalid',reason})
  // An earlier revision may legitimately refer to files that no longer exist.
  const baselines = lines.filter(line=>line.startsWith('- Baseline '))
  const baseline = baselines[0]?.slice('- Baseline '.length).trim()
  if (baselines.length!==1 || !baseline || !hex.test(baseline)) return invalid('Expected one full baseline digest')
  if (baseline!==digest) return {area,path,state:'stale',reason:'Account cites a different baseline'}
  const fields = new Map<string,string>()
  const citations:Citation[] = []
  const sources:string[]=[]
  let test:string|undefined
  let local = false
  for (const line of lines) {
    if (!line.trim()) continue
    const row = /^- (Baseline|State|Task|Behavior|Consequence|Risk|Source|Test|Gap|Unknown|Next) (.+)$/.exec(line)
    if (!row) return invalid('Expected a single named field per bullet')
    const name=row[1]
    let value=row[2].trim()
    if (name==='Source' || name==='Test') {
      const match = /^\x60([^\x60]+):([1-9]\d*)\x60(?: (.+))?$/.exec(value)
      if (!match || !Number.isSafeInteger(+match[2]) || !owners.has(match[1]))
        return invalid('Cite an indexed product-relative file and a positive line')
      const file = match[1]
      citations.push({file,line:+match[2]})
      if (name==='Source') {
        if (match[3]) return invalid('Use a separate bullet for source commentary')
        sources.push(file+':'+match[2])
        if (owners.get(file)===area.id) local=true
        continue
      }
      if (!tests.test(file)) return invalid('Cite a test file or describe the gap')
      test=file+':'+match[2]
      value=(match[3] ?? '').trim()
    }
    if (fields.has(name)) return invalid('Repeated field')
    fields.set(name,value)
  }
  const state = fields.get('State')
  if (state!=='source-checked' && state!=='unresolved') return invalid('Expected source-checked or unresolved')
  if (!local) return invalid('Cite at least one production source in this area')
  const required = state==='source-checked' ? ['Task','Behavior','Consequence','Risk'] : ['Task','Unknown','Next']
  if (state==='source-checked' && fields.has('Unknown')) return invalid('Resolve the unknown or mark this area unresolved')
  if (state==='source-checked' && !fields.has('Test') && !fields.has('Gap')) return invalid('Missing test evidence or gap')
  for (const name of required) if (!fields.has(name)) return invalid('Missing '+name)
  const observations = new Set<string>()
  for (const [name,text] of fields) {
    if (name==='Baseline' || name==='State') continue
    const plain=text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
    if (!plain || /^(?:todo|tbd|n a|none|unknown|placeholder|pending|example|fill in|not applicable)$/.test(plain) ||
      /<[^>]+>|\{\{/.test(text) || !/\p{L}.*\p{L}/u.test(plain) || observations.has(plain))
      return invalid('Replace placeholders or repeated text in '+name)
    observations.add(plain)
  }
  const detail:Detail={sources,test,task:fields.get('Task'),behavior:fields.get('Behavior'),
    consequence:fields.get('Consequence'),risk:fields.get('Risk'),assertion:fields.get('Test'),
    gap:fields.get('Gap'),unknown:fields.get('Unknown'),next:fields.get('Next')}
  return {area,path,state,citations,detail,signature:hash(JSON.stringify(required.map(name=>fields.get(name)!.toLowerCase().trim())))}
}

function page(body:string,owner:Area,areas:Map<string,Area>,digest:string,owners:Map<string,string|undefined>) {
  const blocks = body.replace(/\r\n?/g,'\n').split(/^## Area /m)
  const intro = blocks.shift()!.trim()
  if (intro && !/^# [^\n]+$/.test(intro)) throw Error('Expected an optional title')
  const entries:Entry[]=[]
  for (const block of blocks) {
    const [key,...lines] = block.split('\n')
    const area = areas.get(key.trim())
    if (area) entries.push(parse(area,owner.path,lines,digest,owners))
  }
  if (!entries.some(entry=>entry.area===owner)) throw Error('No matching area section')
  return entries
}

// Only cited files are reopened. Validate all requested lines for a given file
// in one pass and discard its text before proceeding to the next batch.
function verify(entries:Entry[], files:Map<string,string>) {
  const refs = new Map<string,Map<number,Entry[]>>()
  const unique = new Map<string,Entry>()
  const invalidate = (item:Entry,reason:string)=>{ item.state='invalid'; item.reason=reason }
  for (const entry of entries) {
    if (entry.signature) {
      const prior = unique.get(entry.signature)
      if (prior) {
        invalidate(entry,'Identical account repeated across areas')
        invalidate(prior,'Identical account repeated across areas')
      } else unique.set(entry.signature,entry)
    }
    for (const {file,line} of entry.citations ?? []) {
      if (!refs.has(file)) refs.set(file,new Map())
      const sites=refs.get(file)!
      if (!sites.has(line)) sites.set(line,[])
      sites.get(line)!.push(entry)
    }
  }
  for (const [file,sites] of refs) {
    const text=files.get(file)
    if (text!==undefined) {
      let i=0
      for (const line of text.matchAll(/[^\r\n\u2028\u2029]*(?:\r\n|[\r\n\u2028\u2029]|$)/g)) {
        if (sites.has(++i) && line[0].trim()) sites.delete(i)
        if (!sites.size) break
      }
    }
    for (const group of sites.values()) for (const entry of group)
      invalidate(entry,'A cited line is missing or blank')
  }
}

// The caller supplies the current, validated coverage ledger. Never derive
// membership from a directory prefix or a representative-file sample.
export function checkSurvey(root:string,coverage:SurveyCoverage,prepared?:ReturnType<typeof scan>,details?:Map<string,Detail>):Status {
  const home=productRoot(root)
  const {digest,sourceDigest} = coverage
  if (!hex.test(digest) || !hex.test(sourceDigest)) return report('damaged')
  if (prepared && prepared.sourceDigest!==sourceDigest) return report('stale')
  const areas = new Map<string,Area>()
  const owners = new Map<string,string|undefined>()
  for (const {id,page} of coverage.productionAreas) {
    if (!id || areaNotePath(id)!==page) return report('damaged')
    const key=page.slice('areas/'.length,-3)
    if (areas.has(key)) return report('damaged')
    areas.set(key,{id,key,path:'.design-loop/knowledge/'+key+'.md',state:'pending'})
  }
  for (const item of coverage.included) {
    if (owners.has(item.file)) return report('damaged')
    owners.set(item.file,item.area)
  }
  const selected = new Map<Area,Entry>()
  for (const folder of ['.design-loop','.design-loop/knowledge']) {
    const meta=lstatSync(join(home,folder),{throwIfNoEntry:false})
    if (!meta?.isDirectory()) return report('damaged')
  }
  for (const area of areas.values()) {
    let entries:Entry[]
    try {
      const bytes=read(home,area.path)
      if (!bytes) continue
      const text = new TextDecoder('utf-8',{fatal:true}).decode(bytes)
      entries = page(text,area,areas,digest,owners)
    } catch {
      entries=[{area,path:area.path,state:'invalid',reason:'Unsafe, unreadable or missing matching area section'}]
    }
    for (const item of entries) {
      const prior=selected.get(item.area)
      if (!prior || prior.state==='stale') selected.set(item.area,item)
      else if (item.state!=='stale') selected.set(item.area,{area:item.area,path:item.path,state:'invalid',reason:'Conflicting sections for this baseline'})
    }
  }
  const entries=[...selected.values()]
  if (entries.some(e=>e.citations)) {
    const sources = prepared ?? scan(home,policy(home))
    if (sources.sourceDigest!==sourceDigest) return report('stale')
    verify(entries,sources.files)
  }
  for (const {area,state,path,reason,detail} of entries) {
    if (detail && (state==='source-checked'||state==='unresolved')) details?.set(area.id,detail)
    area.state=state
    area.path=path
    if (reason) area.reason=reason
  }
  const priority=new Set(coverage.delta?.areas ?? [])
  const queue=[...areas.values()].sort((a,b)=>Number(priority.has(b.id))-Number(priority.has(a.id)))
  return report('current',queue,digest)
}

export async function managedCoverage(home:string):Promise<SurveyCoverage|undefined> {
  const expected=(await viewManifest(home))?.find(f=>f.path==='audits/coverage.json')
  if (!expected) return
  const bytes=read(home,'.design-loop/audits/coverage.json')
  if (!bytes || hash(bytes)!==expected.hash) return
  return JSON.parse(bytes.toString('utf8'))
}

export async function surveyStatus(root:string,status?:Awaited<ReturnType<typeof initStatus>>):Promise<Status> {
  try {
    const home=productRoot(root)
    const baseline=status ?? await initStatus(home)
    if (baseline.state==='missing' || baseline.state==='stale') return report(baseline.state)
    if (baseline.state!=='current' || !('digest' in baseline)) return report('damaged')
    const coverage=await managedCoverage(home)
    if (!coverage || coverage.digest!==baseline.digest) return report('damaged')
    return checkSurvey(home,coverage)
  } catch {return report('damaged')}
}
