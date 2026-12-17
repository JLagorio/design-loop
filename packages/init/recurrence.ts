import type { Baseline, Category, Finding } from './types.js'

export type RecurrenceState = 'new' | 'persisting' | 'noLongerObserved' | 'reappeared' | 'unknown'
type Identity = Pick<Finding,'category'|'rule'|'file'>
type Observation = Identity & {line:number, previousLine?:number, state:RecurrenceState, reason?:string, observedAgain?:true}
export type RecurrenceReport = {
  version:1
  digest:string
  previousDigest:string|null
  mode:'initial'|'compared'|'engine-changed'
  counts:Record<RecurrenceState,number>
  items:Observation[]
}

// One record per (file, category, rule), with one number per occurrence.
// The history remembers at most the high-water count for each identity.
// Persist the last report too so the same digest can be replayed exactly.
type Series = Identity & {active:number[], absent:number[], related:string[]}
export type RecurrenceHistory = {
  version:1
  engine:string
  digest:string
  series:Series[]
  report:RecurrenceReport
}
const key = (f:Identity)=>JSON.stringify([f.file,f.category,f.rule])
const identity = ({file,category,rule}:Identity):Identity=>({file,category,rule})
const ascending = (a:number,b:number)=>a-b
const stages:Record<Category,string> = {
  components:'Component reuse',styles:'Styling',architecture:'Architecture',
  design:'Design signals',discovery:'Application scope'
}

function availability(data:Baseline,files:ReadonlyMap<string,string>) {
  const scope = data.coverageDetail
  const complete = new Set(data.stages.filter(s=>s.state==='complete').map(s=>s.name))
  const covered = scope?.enumerationComplete && scope.skippedFiles===0 &&
    scope.scannedFiles===scope.eligibleFiles && scope.scannedFiles===files.size &&
    complete.has('Application scope') && data.counts.findings===data.findings.length
  const parseFailures = new Set(data.findings.filter(f=>f.rule.startsWith('unsupported-')).map(f=>f.file))
  const unresolved = new Set(data.findings.filter(f=>f.rule==='unresolved-import').map(f=>f.file))
  const graphGap = data.limits.some(limit=>/aliases not resolved|dependencies not resolved|import paths skipped|resolution metadata|resolution paths|compiler config|compiler baseUrl|ambiguous local package/i.test(limit))
  return (id:Identity,related:Iterable<string>):string|undefined => {
    if (!covered) return 'Incomplete source or finding coverage'
    if (!complete.has(stages[id.category])) return 'Required analyzer unavailable or incomplete'
    const dependsOnImports = id.category==='components' || id.category==='architecture' || id.category==='styles'
    if (dependsOnImports && (graphGap || unresolved.has(id.file))) return 'Dependency resolution incomplete'
    if (!files.has(id.file) || parseFailures.has(id.file)) return 'Source unavailable or unparsed'
    for (const file of related) {
      if (!files.has(file) || parseFailures.has(file)) return 'Related source unavailable or unparsed'
      if (dependsOnImports && unresolved.has(file)) return 'Related dependency resolution incomplete'
    }
  }
}

// Keep exact positions first, then associate moved occurrences in source order.
// Prefer continuity over declaring a return when two identical findings trade
// places. An extra instance can only consume a previously absent slot once.
function match(before:number[], now:number[], pair:(line:number,prior:number)=>void) {
  const old:number[] = [], fresh:number[] = []
  let i=0, j=0
  while (i<before.length && j<now.length) {
    if (before[i]<now[j]) old.push(before[i++])
    else if (now[j]<before[i]) fresh.push(now[j++])
    else pair(now[j++],before[i++])
  }
  while (i<before.length) old.push(before[i++])
  while (j<now.length) fresh.push(now[j++])
  const n = Math.min(old.length,fresh.length)
  for (let k=0;k<n;k++) pair(fresh[k],old[k])
  return {old:old.slice(n),fresh:fresh.slice(n)}
}

export function compareFindings(data:Baseline, files:ReadonlyMap<string,string>, previous?:RecurrenceHistory):
  {history:RecurrenceHistory,report:RecurrenceReport} {
  if (previous && (previous.version!==1 || previous.report?.digest!==previous.digest || !Array.isArray(previous.series)))
    throw Error('Incompatible recurrence history. Preserve the last successful baseline before retrying.')
  const {engine,digest} = data
  const compatible = previous?.engine===engine ? previous : undefined
  if (compatible?.digest===digest) return {history:compatible,report:compatible.report}

  const report:RecurrenceReport = {
    version:1,digest,previousDigest:previous?.digest ?? null,
    mode:compatible ? 'compared' : previous ? 'engine-changed' : 'initial',
    counts:{new:0,persisting:0,noLongerObserved:0,reappeared:0,unknown:0},items:[]
  }
  const unavailable = availability(data,files)
  const prior = new Map(compatible?.series.map(item=>[key(item),item]))
  const current = new Map<string,Identity & {lines:number[],related:Set<string>}>()
  for (const f of data.findings) {
    const id = key(f)
    let record = current.get(id)
    if (!record) current.set(id,record={...identity(f),lines:[],related:new Set()})
    record.lines.push(f.line)
    for (const site of f.related ?? []) record.related.add(site.file)
  }

  // Preserve positive evidence when broader coverage is unknown. Only a current
  // observation (not an unavailable prior site) can corroborate the exact same
  // location on the next distinct scan. This never proves a fix or a return.
  const observed = new Map<string,number>()
  const site = (item:Identity,line:number)=>JSON.stringify([item.category,item.rule,item.file,line])
  for (const item of compatible?.report.items ?? []) {
    if (item.state==='noLongerObserved' || (item.state==='unknown' && item.previousLine!==undefined)) continue
    const loc=site(item,item.line)
    observed.set(loc,(observed.get(loc)??0)+1)
  }
  const series:Series[] = []
  for (const id of [...new Set([...prior.keys(),...current.keys()])].sort()) {
    const old = prior.get(id), row = current.get(id)
    const subject = identity(row ?? old!)
    const active = row?.lines.sort(ascending) ?? []
    const related = [...(row?.related ?? [])].sort()
    const reason = unavailable(subject,related) ?? unavailable(subject,old?.related ?? [])
    const add = (state:RecurrenceState,line:number,previousLine?:number) => {
      report.counts[state]++
      const item:Observation = {...subject,line,state}
      if (previousLine!==undefined) item.previousLine=previousLine
      if (state==='unknown') item.reason=reason
      if (state!=='noLongerObserved' && !(state==='unknown' && previousLine!==undefined)) {
        const loc=site(item,line),remaining=observed.get(loc)??0
        if (remaining>0) {
          observed.set(loc,remaining-1)
          if (state==='unknown') item.observedAgain=true
        }
      }
      report.items.push(item)
    }
    const changes = match(old?.active ?? [],active,(line,last)=>add('persisting',line,last))
    if (reason) {
      // A skipped or failed check cannot erase open findings or consume a
      // previously absent occurrence. Compare again on the next complete scan.
      for (const line of changes.old) add('unknown',line,line)
      for (const line of changes.fresh) add('unknown',line)
      if (old) series.push(old)
      continue
    }
    const returns = match(old?.absent ?? [],changes.fresh,(line,last)=>add('reappeared',line,last))
    for (const line of returns.fresh) add('new',line)
    for (const line of changes.old) add('noLongerObserved',line,line)
    const absent = returns.old.concat(changes.old).sort(ascending)
    series.push({...subject,active,absent,related})
  }
  return {history:{version:1,engine,digest,series,report},report}
}
