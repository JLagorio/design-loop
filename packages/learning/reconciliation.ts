import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync } from 'node:fs'
import { productRoot } from '../core/config.js'
import { initStatus } from '../init/index.js'
import type { RecurrenceReport } from '../init/recurrence.js'
import type { Baseline, Finding } from '../init/types.js'
import { viewManifest } from '../store/index.js'
import { Records } from '../../skills/design-loop/scripts/records.mjs'
import { learn, type LearningReport } from './index.ts'
import { compare, ensure, hash, normalized, slug } from './validation.ts'

type Source = ReturnType<Records['gate']>
type Check = {case:string, evidence:string}
type NoteState = 'retired'|'conflict'|'draft'|'stale'|'active'|'awaiting-decision'|'invalid'
type Candidate = LearningReport['candidates'][number]
const accepted = new Set(['audit','verify','init','refresh','prototype'])
const version = 1
const advice = {
  design: {
    hypothesis:'The same interaction barrier may affect more than one task.',
    original:'Reproduce the reported state with the current keyboard path and the adjusted control.',
    transfer:'Repeat on another surface with the same interaction and saved selection.',
    adverse:'Remove the original target while focus is inside the control. Check focus recovery and unintended effects.'
  },
  components: {
    hypothesis:'A shared implementation may preserve the task with fewer special interactions.',
    original:'Compare the local control with the matching shared variant on the same fixture.',
    transfer:'Replay a second consumer with a different loading or disabled state.',
    adverse:'Reject the operation after activation. Check focus, retry and duplicate writes.'
  },
  styles: {
    hypothesis:'A shared token or variant may remove a local exception without changing readability.',
    original:'Measure clipping and focus visibility before and after the proposed substitution.',
    transfer:'Repeat in a second consuming view and alternate theme.',
    adverse:'Combine long labels, zoom and narrow width. Confirm all actions remain reachable.'
  },
  architecture: {
    hypothesis:'A boundary change may remove a repeated dependency while preserving caller behavior.',
    original:'Follow the caller through the reported dependency and compare outcomes before and after isolation.',
    transfer:'Exercise a different consumer that also depends on this contract.',
    adverse:'Delay or fail the dependency and check for stale state and repeated side effects.'
  }
}
const locator = (f:Pick<Finding,'file'|'line'>)=>({file:f.file,line:f.line})
type Sources = Map<string,Source>

function reviews(db:Records,limits:Set<string>) {
  const active:Sources = new Map()
  let excluded=0
  try {
    for (const id of db.ids('reviews')) {
      try {
        const receipt = db.gate(slug(id))
        if (accepted.has(receipt.kind)) active.set(id,receipt)
      } catch {excluded++}
    }
  } catch {limits.add('Review store unavailable. Check the local record paths.')}
  return {active,excluded}
}

// Keep source review scope separate from a claim about an individual defect.
// No record contents, reviewer names or quoted corrections enter the snapshot.
function reviewedCorrections(candidate:Candidate, reviews:Sources) {
  const authors = new Set(candidate.evidence.map(e=>normalized(e.author)))
  return candidate.evidence.filter(note=>{
    const receipt=reviews.get(note.review)
    if (!receipt || receipt.task!==note.task || normalized(receipt.author)!==normalized(note.author)) return false
    const people = receipt.reviewers?.map((r:{reviewer:string})=>r.reviewer) ?? [receipt.reviewer]
    return people.every((p:string)=>!authors.has(normalized(p))) &&
      receipt.checks.some((c:Check)=>c.evidence===note.evidence)
  })
}

const fingerprint = (topic:string,scope:string)=>hash([normalized(topic),normalized(scope)]).slice(0,24)
function correctionReport(candidate:Candidate,reviews:Sources,source:LearningReport['measurement']) {
  const current=reviewedCorrections(candidate,reviews)
  const tasks = new Set(current.map(c=>c.task))
  const changes = new Set(current.map(c=>normalized(c.correction)))
  const status = changes.size>1 ? 'resolve' : current.length!==candidate.evidence.length || candidate.status==='blocked' ? 'blocked' :
    tasks.size>=2 && !candidate.measures ? 'experiment' : candidate.status
  const measured=candidate.measures
  return {
    key:fingerprint(candidate.topic,candidate.scope), status,
    tasks:tasks.size, reported:candidate.evidence.length, reviewed:current.length,
    distinctCorrections:changes.size,
    experiment:measured ? {
      source, wins:measured.wins,ties:measured.ties,losses:measured.losses,
      failures:measured.cases.filter(c=>!c.guardrailAfter).length,
      gains:measured.cases.map(c=>({id:c.id,kind:c.kind,before:c.before,after:c.after,gain:c.gain}))
    } : undefined
  }
}

function knowledge(db:Records,limits:Set<string>) {
  const rows:{id:string,state:NoteState}[]=[]
  const active=new Map<string,ReturnType<Records['lessonFields']>>()
  try {
    const retired = new Set(db.ids('retired'))
    for (const id of db.ids('knowledge')) {
      try {
        slug(id)
        if (retired.has(id)) { rows.push({id,state:'retired'});continue }
        const review = db.has('.design-loop/reviews/'+id+'.json')
        const decision = db.has('.design-loop/decisions/'+id+'.json')
        if (!review) {
          const entry = db.json('.design-loop/knowledge/'+id+'.json')
          rows.push({id,state:decision?'stale':entry.id===id && Array.isArray(entry.steps)?'draft':'invalid'})
          continue
        }
        try {
          if (!decision) {
            db.lessonFields(db.review(id))
            rows.push({id,state:'awaiting-decision'})
          } else {
            active.set(id,db.lessonFields(db.gate(id)))
          }
        } catch {rows.push({id,state:'stale'})}
      } catch {limits.add('Skipped invalid lesson identifiers or inaccessible records.')}
    }
  } catch {limits.add('Knowledge store unavailable. Recheck before reusing any lesson.')}
  // The recall helper intentionally returns a short search result. Here every
  // active procedure is compared, including the ones outside that list.
  const conflicts=new Set<string>()
  const previous=new Map<string,string>()
  for (const [id,entry] of active) {
    const scope=normalized(entry.scope)
    const keys=[hash([scope,'trigger',normalized(entry.trigger)])]
    if (typeof entry.provenance?.topic==='string') keys.push(hash([scope,'topic',normalized(entry.provenance.topic)]))
    for (const key of keys) {
      const prior=previous.get(key)
      if (prior) { conflicts.add(id); conflicts.add(prior) }
      else previous.set(key,id)
    }
  }
  for (const id of active.keys()) rows.push({id,state:conflicts.has(id)?'conflict':'active'})
  return rows.sort((a,b)=>compare(a.id,b.id))
}

function patterns(data:Baseline,changes:RecurrenceReport,reviews:Sources,candidates:Candidate[]) {
  const groups = new Map<string,Finding[]>()
  const key=(value:{category:string,rule:string})=>JSON.stringify([value.category,value.rule])
  const marks = new Map<string,RecurrenceReport['items']>()
  const reviewed = new Map<string,string[]>()
  for (const [id,r] of reviews) for (const file of r.subject.files) {
    if (!reviewed.has(file)) reviewed.set(file,[])
    reviewed.get(file)!.push(id)
  }
  for (const item of changes.items) {
    const id=key(item)
    if (!marks.has(id)) marks.set(id,[])
    marks.get(id)!.push(item)
  }
  for (const item of data.findings) {
    if (!item.area || item.category==='discovery') continue
    const id=key(item)
    if (!groups.has(id)) groups.set(id,[])
    groups.get(id)!.push(item)
  }
  const byScope=new Map(candidates.map(c=>[fingerprint(c.topic,c.scope),c]))
  const result=[]
  for (const [id,sites] of groups) {
    const {rule,category}=sites[0]
    if (category==='discovery') continue
    const files = new Set(sites.map(s=>s.file))
    const supporting=(marks.get(id)??[]).filter(e=>files.has(e.file))
    const returned=supporting.filter(e=>e.state==='reappeared')
    const persisted=supporting.filter(e=>e.state==='persisting')
    const uncertain=supporting.filter(e=>e.state==='unknown')
    const repeated=uncertain.filter(e=>e.observedAgain)
    const byArea=new Map<string,Finding[]>()
    for (const site of sites) {
      if (!byArea.has(site.area!)) byArea.set(site.area!,[])
      byArea.get(site.area!)!.push(site)
    }
    const scopes=Array.from(byArea,([area,rows])=>{
      const scopeFiles=new Set(rows.map(s=>s.file))
      const correction=byScope.get(fingerprint(rule,area))
      const joined=correction && reviewedCorrections(correction,reviews).filter(note=>
        reviews.get(note.review)!.subject.files.some((file:string)=>scopeFiles.has(file)))
      return {area, count:rows.length, files:scopeFiles.size, example:locator(rows[0]),
        correction:joined?.length ? {key:fingerprint(rule,area),tasks:new Set(joined.map(note=>note.task)).size} : undefined}
    }).sort((a,b)=>b.count-a.count || compare(a.area,b.area))
    const origins=returned.length ? returned : persisted.length ? persisted : repeated
    const origin=origins.length ? sites.find(f=>f.file===origins[0].file && f.line===origins[0].line)??sites[0] : sites[0]
    const other=sites.find(f=>f.area!==origin.area) ?? sites.find(f=>f.file!==origin.file)
    const state = returned.length?'reappeared':persisted.length?'persisting':repeated.length?'observed-again':files.size>1?'multiple-files':'single-file'
    const priorities={'reappeared':0,'persisting':1,'observed-again':2,'multiple-files':3,'single-file':4}
    const activeReviews = new Set([...files].flatMap(file=>reviewed.get(file)??[]))
    result.push({
      id:'pattern-'+hash([category,rule]).slice(0,18),rule,category,state,
      priority:priorities[state],files:files.size,instances:sites.length,
      persisting:persisted.length,reappeared:returned.length,unknown:uncertain.length,observedAgain:repeated.length,
      scopes,reviewedSubjects:[...activeReviews].sort(), verification:'unverified' as const,
      plan:{...advice[category],source:locator(origin),transferSite:other?locator(other):null,
        reference:origin.related?.length ? locator(origin.related[0]):undefined}
    })
  }
  return result.sort((a,b)=>a.priority-b.priority || b.reappeared-a.reappeared ||
    b.scopes.length-a.scopes.length || b.files-a.files || compare(a.id,b.id))
}

// Keep vanished rules visible even when there is no longer a current site to
// anchor a pattern. Changes are scan observations, never causation claims.
function transitions(changes:RecurrenceReport) {
  type Trend = {rule:string,category:string} & RecurrenceReport['counts']
  const index=new Map<string,Trend>()
  for (const item of changes.items) {
    const {category,rule,state}=item
    const key=JSON.stringify([category,rule])
    if (!index.has(key)) index.set(key,{rule,category,new:0,persisting:0,noLongerObserved:0,reappeared:0,unknown:0})
    index.get(key)![state]++
  }
  return Array.from(index.values(),r=>({...r,net:changes.mode==='compared' && !r.unknown ?
    r.new+r.reappeared-r.noLongerObserved : null})).sort((a,b)=>compare(a.rule,b.rule)||compare(a.category,b.category))
}

function summarize(db:Records,data:Baseline,changes:RecurrenceReport,learning:LearningReport|undefined) {
  ensure(changes.digest===data.digest,'Mismatched learning snapshot')
  const limits=new Set<string>()
  if (!learning) limits.add('A correction batch or its independent evidence is invalid. Recheck before drafting.')
  if (changes.counts.unknown) limits.add('Incomplete comparisons remain unknown. Repetition across files alone does not establish recurrence.')
  const {active,excluded}=reviews(db,limits)
  const dispatch={pending:0,blocked:0,rework:0,escalated:0}
  try {
    for (const entry of db.dispatches()) {
      if (entry.state==='pending' || entry.state==='blocked' || entry.state==='rework' || entry.state==='escalated')
        dispatch[entry.state]++
    }
  } catch {limits.add('Incomplete review queue. Check outstanding assignments independently.')}
  const corrections=(learning?.candidates??[]).map(c=>correctionReport(c,active,learning!.measurement))
  const suggestions=patterns(data,changes,active,learning?.candidates??[])
  const lessons=knowledge(db,limits)
  const stats={
    patterns:suggestions.length, recurrent:suggestions.filter(s=>s.persisting || s.reappeared).length,
    observedAgain:suggestions.filter(s=>s.observedAgain).length,
    corrections:corrections.length, reviewedTasks:new Set((learning?.candidates??[]).flatMap(c=>reviewedCorrections(c,active).map(n=>n.task))).size,
    reviews:active.size, excludedReviews:excluded, active:lessons.filter(l=>l.state==='active').length,
    conflicts:lessons.filter(l=>l.state==='conflict').length+corrections.filter(c=>c.status==='resolve').length,
    stale:lessons.filter(l=>l.state==='stale').length,
    drafts:lessons.filter(l=>l.state==='draft').length
  }
  return {version,digest:data.digest,previousDigest:changes.previousDigest,comparison:changes.mode,
    stats,dispatch,transitions:transitions(changes),patterns:suggestions,corrections,knowledge:lessons,limits:[...limits].sort()}
}

/** A projection for the managed init view. Never write or adopt a lesson here. */
export function recommendations(root:string,data:Baseline,changes:RecurrenceReport) {
  const db=new Records(productRoot(root))
  let learning:LearningReport|undefined
  try {learning=learn(root)} catch { /* Bad optional input must not abort an unrelated product scan. */ }
  return summarize(db,data,changes,learning)
}

function verifiedView<T>(db:Records,manifest:Map<string,string>,relative:string):T {
  const path=db.path('.design-loop/'+relative)
  const meta=lstatSync(path)
  ensure(meta.isFile() && meta.nlink===1,'Unsafe managed view')
  const fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0))
  try {
    const stat=fstatSync(fd)
    ensure(stat.isFile() && stat.nlink===1 && stat.dev===meta.dev && stat.ino===meta.ino,'Managed view changed')
    const bytes=readFileSync(fd)
    ensure(createHash('sha256').update(bytes).digest('hex')===manifest.get(relative),'Learning inputs changed. Run init again.')
    return JSON.parse(bytes.toString('utf8')) as T
  } finally {closeSync(fd)}
}

/** Re-evaluate live receipts even when the application's source digest is unchanged. */
export async function reconcile(root:string,options:{input?:string,write?:boolean}={}) {
  root=productRoot(root)
  const db=new Records(root)
  const baseline=await initStatus(root)
  ensure(baseline.state==='current' && 'digest' in baseline,'Run init on current sources before reconciling.')
  const manifest=new Map((await viewManifest(root))?.map(entry=>[entry.path,entry.hash]))
  const data=verifiedView<Baseline>(db,manifest,'audits/baseline.json')
  const changes=verifiedView<RecurrenceReport>(db,manifest,'backlog/recurrence.json')
  ensure(data.digest===baseline.digest && changes.digest===data.digest,'Stale learning inputs')
  const learning=learn(root,{...options,measuredOnly:true})
  return {...summarize(db,data,changes,learning),written:learning.written,skipped:learning.skipped,
    plans:learning.measurement==='paired-events'?learning.candidates.flatMap(c=>c.reviewPlan??[]):[]}
}
