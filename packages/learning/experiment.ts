import { createHash } from 'node:crypto'
import { lstatSync } from 'node:fs'
import type { Records } from '../../skills/design-loop/scripts/records.mjs'
import { ensure, list, row, rows, slug, text, unique, type Row } from './validation.ts'

const digest = (bytes:Buffer) => createHash('sha256').update(bytes).digest('hex')

// Recompute machine measurements from a reviewer-bound pair of raw event streams.
// No command names or callback functions are taken from a fixture or event.
function bytes(db:Records, path:string) {
  ensure(lstatSync(db.path(path)).nlink===1,'Use single-link trial artifacts')
  return db.read(path)
}
function parse(data:Buffer) {
  try { return row(JSON.parse(data.toString('utf8')), 'trial artifact') }
  catch { throw Error('Unreadable trial artifact') }
}
function clock(n:unknown) {
  ensure(typeof n==='number' && Number.isSafeInteger(n) && n>=0,'Expected integer milliseconds')
  return n
}
function specification(value:Row) {
  const {width}=value
  ensure(typeof width==='number' && Number.isSafeInteger(width) && width>0, 'Expected positive viewport width')
  const forbidden=unique(list(value.forbidden,'forbidden outcomes',true).map(slug),'forbidden outcome')
  const expected=slug(value.expected)
  ensure(!forbidden.includes(expected),'Expected outcome is forbidden')
  return {expected, forbidden:new Set(forbidden), reset:slug(value.reset),width}
}

type Spec = ReturnType<typeof specification>
function measure(arm:Row,revision:string,spec:Spec,metric:string) {
  ensure(arm.sha256===revision,'Trial revision mismatch')
  ensure(arm.width===spec.width && arm.reset===spec.reset, 'Use the same viewport and reset in both arms')
  const events=rows(arm.events,'events')
  const first=clock(events[0].at)
  let last=first, actions=0, misses=0, safe=true
  for (const [i,e] of events.entries()) {
    const at=clock(e.at)
    ensure(at>=last,'Nonmonotonic event time')
    last=at
    if (!i) {
      ensure(e.kind==='start','Expected a start event')
      continue
    }
    const id=slug(e.id)
    if (spec.forbidden.has(id)) safe=false
    if (i===events.length-1) ensure(e.kind==='finish','Expected a finish event')
    else {
      ensure(e.kind==='action' || e.kind==='effect' || e.kind==='outcome','Unexpected event')
      if (e.kind==='action') actions++
      if (e.kind==='outcome' && id!==spec.expected) misses++
    }
  }
  ensure(actions>0,'Missing user action')
  const complete=events.at(-1)!.id===spec.expected
  const value=metric==='duration-ms'?last-first:metric==='actions'?actions:misses+Number(!complete)
  return {value,guardrail:safe && complete}
}

// Pure inspection is useful for catching broken captures before commissioning a
// replay. Only measuredBatch may promote these numbers into a reviewed trial.
export function measurePair(id:string,metric:string,fixture:Buffer,events:Buffer,a:string,b:string) {
  ensure(['duration-ms','actions','wrong-outcomes'].includes(metric),'Unknown trial metric')
  ensure(a!==b && [a,b].every(h=>/^[a-f0-9]{64}$/.test(h)),'Compare distinct version hashes')
  const frozen=parse(fixture)
  const replay=parse(events)
  ensure(frozen.version===1 && replay.version===1 && replay.case===id && replay.fixtureSha256===digest(fixture),
    'Case or fixture mismatch')
  const scenario=slug(frozen.scenario)
  const spec=specification(frozen)
  const before=measure(row(replay.control,'control stream'),a,spec,metric)
  const after=measure(row(replay.variant,'variant stream'),b,spec,metric)
  return {scenario,before:before.value,after:after.value,guardrailBefore:before.guardrail,guardrailAfter:after.guardrail}
}

// The reviewed batch freezes *paths* to avoid self-referential evidence hashes.
// Both variant bytes and all fixtures must be in the current reviewed subject.
// The independent evidence bound to each reviewed check supplies the event log.
export function measuredBatch(db:Records,input:string,batch:Row) {
  ensure(batch.version===2,'Expected version 2 for measured experiments')
  const trials=rows(batch.trials ?? [],'trials',true).map(trial=>{
    const receipt=db.gate(slug(trial.review))
    const reviewed=new Set<string>(receipt.subject.files)
    ensure(reviewed.has(input),'Trial must cover the batch')
    const metric=text(trial.metric,'metric')
    ensure(trial.direction==='lower' && ['wrong-outcomes','actions','duration-ms'].includes(metric),
      'Choose actions, duration-ms or wrong-outcomes with lower direction')
    const control=text(trial.control,'control'),variant=text(trial.variant,'variant')
    ensure(reviewed.has(control) && reviewed.has(variant) && control!==input && variant!==input,
      'Include both version files in the trial subject')
    const a=digest(bytes(db,control)), b=digest(bytes(db,variant))
    ensure(a!==b,'Compare distinct version bytes')
    const fixtures=new Set<string>()
    const evidencePaths=new Set<string>()
    const cases=rows(trial.cases,'cases').map(c=>{
      const id=slug(c.id)
      ensure(!['before','after','guardrailBefore','guardrailAfter','gain'].some(k=>Object.hasOwn(c,k)),
        'Remove hand-entered measurements from a measured trial')
      const evidence=text(c.evidence,'evidence'),fixture=text(c.fixture,'fixture')
      ensure(!evidencePaths.has(evidence),'Use a separate event log for each case')
      evidencePaths.add(evidence)
      ensure(reviewed.has(fixture) && ![input,control,variant].includes(fixture),
        'Include each frozen fixture in the trial subject')
      ensure(receipt.checks.some((check:{case:string,evidence:string})=>check.case===id && check.evidence===evidence),
        'Trial reviewer did not bind the event log to this case')
      const file=bytes(db,fixture)
      const result=measurePair(id,metric,file,bytes(db,evidence),a,b)
      ensure(!fixtures.has(result.scenario),'Use distinct original, transfer and adverse scenarios')
      fixtures.add(result.scenario)
      const {scenario,...values}=result
      return {id,fixture,kind:c.kind,evidence,...values}
    })
    db.match(receipt.subject,'Trial inputs')
    db.match(receipt.evidence,'Trial evidence')
    return {...trial,metric,cases}
  })
  return {version:1,observations:batch.observations,trials}
}
