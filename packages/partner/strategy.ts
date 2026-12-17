import type {Entry, Event} from './types.js'

type Answer = Extract<Event,{kind:'answer'}>
type Response = Pick<Entry,'id'|'current'|'revision'|'at'> & Pick<Answer,'answer'|'source'|'evidence'>
export type Assessment = {
  status:'open'|'stale'|'assumption'|'conflict'|'recorded'
  value?:string
  alternatives?:string[]
  answers:Response[]
}

// The caller supplies active entries only. Keep dissent and stale provenance
// visible, without letting an older revision veto a newly supported answer.
export function assess(entries:Entry[], question:string):Assessment {
  const answers:Response[]=[]
  for (const {id,current,revision,at,event} of entries) {
    if (event.kind!=='answer' || event.question!==question) continue
    const {answer,source,evidence}=event
    answers.push({id,current,revision,at,answer,source,evidence})
  }
  const current=answers.filter(a=>a.current)
  if (!current.length) return {status:answers.length?'stale':'open',answers}
  const supported=current.filter(a=>a.source!=='assumption')
  const candidates=supported.length?supported:current
  const distinct=new Map(candidates.map(a=>[a.answer.trim().replace(/\s+/g,' ').toLowerCase(),a.answer]))
  if (distinct.size>1) return {status:'conflict',alternatives:[...distinct.values()],answers}
  return {status:supported.length?'recorded':'assumption',value:candidates[0].answer,answers}
}

export function strategyFor(entries:Entry[]) {
  return {
    actor:assess(entries,'actor'),
    job:assess(entries,'job'),
    outcome:assess(entries,'outcome'),
    constraints:assess(entries,'constraints')
  }
}
