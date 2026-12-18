import {createHash} from 'node:crypto'
import {initStatus} from '../init/index.js'
import {publish} from '../init/publish.js'
import {read} from '../init/survey.js'
import type {Baseline} from '../init/types.js'
import {viewManifest} from '../store/index.js'
import {critique} from './critique.js'
import {listDecisions} from './decisions.js'
import {discover} from './discovery.js'
import {alternatives,prototype} from './explore.js'
import {scoreForecasts} from './forecast.js'
import {journal} from './journal.js'
import {recommend,workflowKey} from './learning.js'
import type {Entry,Opportunity} from './types.js'
import {analyze,detectWorkShapes} from './workflows.js'

const hash=(bytes:string|Buffer)=>createHash('sha256').update(bytes).digest('hex')

export function plan(baseline:Baseline,entries:Entry[]) {
  const discovery=discover(baseline,entries)
  const items:Opportunity[]=analyze(baseline,entries).map(item=>({...item,options:alternatives(item)}))
  const dispositions=new Map<string,{state:string,reason:string}>()
  for (const {event,current,id} of entries) {
    if(!current) continue
    if(event.kind==='proposal') items.push({...event.item,id:'proposal-'+id,evidence:event.evidence})
    if(event.kind==='disposition') dispositions.set(event.opportunity,{state:event.state,reason:event.reason})
  }
  const opportunities=items.map(item=>({
    ...item,state:dispositions.get(item.id)?.state??'open',disposition:dispositions.get(item.id)?.reason,
    decision:recommend(item,entries)
  }))
  const pending=(state:string)=>state!=='done'&&state!=='deferred'
  opportunities.sort((a,b)=>Number(pending(b.state))-Number(pending(a.state))||b.score-a.score)
  const active=opportunities.filter(o=>pending(o.state))
  const recommendations=Object.fromEntries(active.map(o=>[o.id,o.decision.recommended]))
  const facts=entries.filter(e=>e.event.kind!=='forecast'&&e.event.kind!=='selection')
  const review=critique({revision:baseline.digest,entries:facts,questions:discovery.questions,opportunities:active,recommendations})
  const stale=new Set([...review.staleReviews,...entries.filter(e=>!e.current).map(e=>e.id)])
  const workShapes=detectWorkShapes(baseline.workflow?.traces??[])
  return {...discovery,accuracy:scoreForecasts(entries,review.subject),opportunities,workShapes,review,revision:baseline.digest,
    counts:{open:active.length,total:opportunities.length,questions:discovery.questions.length,workShapes:workShapes.length,
      changed:active.filter(o=>o.decision.learning.changed).length,stale:stale.size}}
}

// Recompute on warm, cold and read-only runs. Owner feedback never enters the source cache.
export function partnerSummary(root:string,baseline:Baseline) {
  const memory=journal(root,baseline.digest)
  const {strategy,questions,opportunities,workShapes,review,counts,revision,accuracy}=plan(baseline,memory.active())
  return {revision,head:memory.head,accuracy:{overall:accuracy.overall,unseen:accuracy.unseen,pending:accuracy.pending},strategy,questions:questions.slice(0,3),workShapes:workShapes.slice(0,3),review,counts,
    priorities:opportunities.slice(0,Math.min(3,counts.open)).map(o=>({
      id:o.id,title:o.title,state:o.state,hypothesis:o.hypothesis,metric:o.metric,reason:o.reason,evidence:o.evidence,
      recommendation:o.options.find(opt=>opt.id===o.decision.recommended)?.title??null,
      explanation:o.decision.explanation,changed:o.decision.learning.changed
    }))}
}

export async function partner(root:string,options:{input?:string,write?:boolean,target?:string,next?:string}={}) {
  const {input,write,target,next}=options
  if((target&&input)||(write&&!input&&!target)) throw Error('Select a single partner input or prototype target')
  const limit=next===undefined?undefined:Number(next)
  if(limit!==undefined&&(!Number.isSafeInteger(limit)||limit<1)) throw Error('Choose a positive number of opportunities')
  const status=await initStatus(root)
  if(status.state!=='current'||!('digest' in status)) throw Error('Run init on current sources first.')
  const name='audits/baseline.json'
  const bytes=read(root,'.design-loop/'+name)
  if(!bytes||hash(bytes)!==(await viewManifest(root))?.find(v=>v.path===name)?.hash) throw Error('Changed baseline')
  const baseline=JSON.parse(bytes.toString('utf8')) as Baseline
  if(baseline.digest!==status.digest) throw Error('Wrong baseline revision')
  const memory=journal(root,baseline.digest)
  const prior=memory.active()
  const pending=input?memory.prepare(input,opportunity=>{
    const {opportunities,review,counts}=plan(baseline,prior)
    const item=opportunities.slice(0,counts.open).find(o=>o.id===opportunity)
    if(!item) throw Error('Unknown forecast opportunity')
    const {recommended,baseline:cold,rankings,learning}=item.decision
    const choices=rankings.filter(r=>!r.blocked.length).map(r=>r.id)
    if(!recommended||!cold||choices.length<2) throw Error('Need at least two eligible options')
    if(prior.some(e=>e.event.kind==='forecast'&&workflowKey(e.event.workflow)===workflowKey(item.workflow)&&e.event.subject===review.subject))
      throw Error('This choice already has a forecast')
    return {kind:'forecast',subject:review.subject,opportunity,workflow:item.workflow,choices,
      recommended,baseline:cold,support:learning.applied.flatMap(a=>a.decisions)}
  }):undefined
  const event=pending?.row.event
  if(event?.kind==='selection') {
    const forecast=prior.find(e=>e.id===event.target)?.event
    if(forecast?.kind!=='forecast'||forecast.subject!==plan(baseline,prior).review.subject)
      throw Error('Choice changed since forecast')
  }
  if(event?.kind==='review'||event?.kind==='disposition'||event?.kind==='answer') {
    const before=plan(baseline,prior)
    if(event.kind==='review'&&event.subject!==before.review.subject) throw Error('Review subject changed')
    if(event.kind==='disposition'&&!before.opportunities.some(o=>o.id===event.opportunity)) throw Error('Unknown opportunity')
    if(event.kind==='answer'&&!Object.hasOwn(before.strategy,event.question)&&
      !before.hypotheses.some(h=>h.id===event.question)&&!before.questions.some(q=>q.id===event.question))
      throw Error('Unknown discovery question')
  }
  const entries=memory.active()
  const result=plan(baseline,entries)
  let written=false,report:string|null=null
  if(target) {
    const choice=result.opportunities.find(o=>o.id===target)
    if(!choice) throw Error('Unknown opportunity')
    const html=prototype(choice,choice.decision.recommended??'')
    report='.design-loop/reports/trial-'+hash(html)+'.html'
    if(write) written=publish(root,report,html)
    return {revision:result.revision,choice,report:write?report:null,written}
  }
  if(pending&&write) {
    pending.save()
    written=true
  }
  const expired=new Set(result.review.staleReviews)
  const history=memory.entries.map(e=>expired.has(e.id)?{...e,current:false}:e)
  const rationaleDecisions=listDecisions(root)
  return {...result,opportunities:result.opportunities.slice(0,limit),questions:result.questions.slice(0,limit),
    rationaleDecisions:{active:rationaleDecisions.active,stale:rationaleDecisions.stale},
    head:memory.head,written,preview:!!pending&&!write,entries:history,active:entries.map(e=>e.id)}
}
