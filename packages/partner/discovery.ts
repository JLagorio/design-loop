import {createHash} from 'node:crypto'
import type {Baseline} from '../init/types.js'
import {assess, strategyFor, type Assessment} from './strategy.js'
import type {Entry, Question, Site} from './types.js'
import {eventLabel, localEvents, screenLabel, words} from './workflows.js'

export {strategyFor}

type Lead = {
  area:string
  screen:string
  binding?:string
  operation?:string
  evidence:Site[]
  rank:number
}
type Hypothesis = {
  id:string
  observation:string
  hypothesis:string
  validation:string
  falsifier:string
  metric:string
  evidence:Site[]
  answer:Assessment
}

function sites(items:Site[]) {
  const result=new Map<string,Site>()
  for (const {file,line} of items) result.set(file+':'+line,{file,line})
  return [...result.values()]
}

const possibleLoss=(lead:Lead)=>/\b(delete|purge|discard|erase|revoke|clear|wipe)\b/i.test(lead.operation??'')
const byRank=(a:Lead,b:Lead)=>b.rank-a.rank
const diversity=(group:Lead[])=>new Set(group.map(l=>l.binding)).size

// Compare different local bindings to the *same call site*. A parent that
// merely renders the child would otherwise look like another independent path.
function leads(data:Baseline) {
  const candidates:Lead[]=[]
  const calls=new Map<string,Map<string,Lead>>()
  for (const trace of data.workflow?.traces??[]) {
    const area=trace.area, screen=screenLabel(trace)
    for (const call of [...trace.writes,...trace.nativeCalls]) {
      if (call.event.file!==trace.file) continue
      const operation='kind' in call ? call.kind : '“'+words(call.command)+'”'
      const key=JSON.stringify([call.file,call.line,'kind' in call?call.kind:call.command])
      const group=calls.get(key)??new Map<string,Lead>()
      if (group.has(area)) continue
      // A write is a stronger signal than a command name. Command names
      // suggest where to investigate but cannot establish an effect.
      const rank='kind' in call ? 5 : /\b(save|submit|publish|commit|send|create|update)\b/i.test(operation)?4:3
      const lead={area,screen,operation,binding:call.event.name,evidence:[call.event,call],rank}
      group.set(area,lead)
      calls.set(key,group)
      candidates.push(lead)
    }
    const events=localEvents(trace)
    const named=events.find(e=>e.handler || e.inlineCall)
    const event=named??events[0]
    if (event) candidates.push({area,screen,operation:eventLabel(event),binding:event.name,evidence:[event],rank:named?2:1})
    else if (!trace.events.length) candidates.push({area,screen,evidence:[trace],rank:0})
  }
  // Preserve a way into unsupported screens even if no event can be linked.
  if (!candidates.length) for (const {id,leading,representatives,uiFiles} of data.areas??[]) {
    if (!uiFiles) continue
    const site=leading[0]??(representatives[0] && {file:representatives[0],line:1})
    if (site) candidates.push({area:id,screen:id,evidence:[site],rank:0})
  }
  candidates.sort(byRank)
  const groups=[...calls.values()].filter(g=>g.size>1).map(g=>[...g.values()])
  groups.sort((a,b)=>byRank(a[0],b[0]) || b.length-a.length || diversity(b)-diversity(a))
  const group=groups[0]
  const first=group?.[0]??candidates[0]
  const other=group?.find(l=>l.binding!==first.binding)??group?.[1]??candidates.find(l=>l.area!==first.area)
  return {first,other,shared:!!group,risk:candidates.find(possibleLoss)??first}
}

function quote(text:string) {
  const compact=text.trim().replace(/\s+/g,' ')
  return '“'+(compact.length<=110?compact:compact.slice(0,109)+'…')+'”'
}

export function discover(baseline:Baseline,entries:Entry[]) {
  const strategy=strategyFor(entries)
  const questions:Question[]=[]
  const hypotheses:Hypothesis[]=[]
  function ask(id:string, answer:Assessment, priority:number, prompt:string, why:string, evidence:Site[]) {
    if (answer.status==='recorded') return
    if (answer.status==='conflict') {
      const alternatives=answer.alternatives!.slice(0,2).map(quote)
      prompt='How do you reconcile '+alternatives.join(' and ')+'? '+prompt
      why='Current answers differ. Resolve the scope and retire superseded answers. '+why
      priority+=20
    } else if (answer.status==='stale') {
      prompt='Does the earlier answer '+quote(answer.answers.at(-1)!.answer)+' still hold? '+prompt
      why='Supporting evidence changed or became unavailable. '+why
      priority+=10
    } else if (answer.status==='assumption') {
      prompt='What evidence would confirm or overturn '+quote(answer.value!)+'?'
      why='This is still an assumption. '+why
    }
    const citations=answer.answers.filter(a=>a.current).flatMap(a=>a.evidence)
    questions.push({id,prompt,why,evidence:sites([...evidence,...citations]),priority})
  }

  const {first,other,shared,risk}=leads(baseline)
  const places=first ? first.screen+(other?' and '+other.screen:'') : 'the product'
  const focus=first?.operation ? first.operation+' in '+first.screen : first?.screen??'the last request you handled'
  const observation=shared && first && other ?
    first.screen+' ('+first.binding+') and '+other.screen+' ('+other.binding+') both have source paths to '+first.operation+'.' : ''
  const bindings=[first?.binding,other?.binding]
  const timing=shared && bindings.some(b=>b==='onChange'||b==='onBlur') &&
    bindings.some(b=>b==='onClick'||b==='onSubmit')
  const evidence=sites([...(first?.evidence??[]),...(other?.evidence??[])])
  const location=risk?.operation ? risk.operation+' in '+risk.screen : risk?.screen??'the last request you handled'
  const riskEvidence=sites(risk?.evidence??[])
  const actor=strategy.actor.status==='recorded' ? 'For '+quote(strategy.actor.value!)+', ' : ''
  const job=strategy.job.status==='recorded' ? quote(strategy.job.value!) : focus
  const guard=!!risk && possibleLoss(risk)
  ask('actor',strategy.actor,6,
    'Who should guide the design of '+focus+'? '+
      (timing?'Someone who expects changes as they work, or someone who needs a deliberate final step?':
        'Someone learning it, someone doing it repeatedly, or another group?')+
      (other?' Does '+other.screen+' serve the same people?':''),
    (observation?observation+' ':'')+'The answer determines whose workflow to observe first and which exceptions to protect.',evidence)
  ask('job',strategy.job,5,
    actor+(actor?'what':'What')+' prompted the last use of '+focus+'? '+
      (other?'Should '+other.screen+' be another entry point to that job or a separate destination for different work?':
        'What did the person need to do next, and where did they expect to do it?'),
    'A recent example can show whether to keep people in place or carry their work into another area.',evidence)
  ask('outcome',strategy.outcome,4,
    'For '+job+', would you prioritize more correct first attempts per 100 tasks or a shorter median time with no increase in errors?',
    'Verify the result independently. Count an early exit from '+(first?.screen??'the workflow')+' as a failure if the expected result never appears.',evidence)
  ask('constraints',strategy.constraints,3,
    'For '+location+', which mistake would be most costly? Should people be able to prevent it, reverse it, or both?',
    guard?'The operation name suggests possible loss. Verify the effect before choosing a safeguard.':
      'This determines where to require confirmation, offer recovery or protect work in progress.',riskEvidence)

  function investigate(topic:string, scope:Lead[], prompt:string, why:string,
    plan:Omit<Hypothesis,'id'|'evidence'|'answer'>) {
    // Questions follow an operation and its consumers across line shifts.
    const key=scope.map(l=>[l.evidence[0].file,l.binding,l.operation,l.evidence[1]?.file])
    const id='research-'+createHash('sha256').update(JSON.stringify([topic,key])).digest('hex').slice(0,16)
    const evidence=sites(scope.flatMap(l=>l.evidence))
    const answer=assess(entries,id)
    hypotheses.push({id,...plan,evidence,answer})
    ask(id,answer,topic==='compare'?2:1,prompt,why,evidence)
  }
  if (shared && first && other) {
    const operation=first.operation!
    investigate('compare',[first,other],
      'What tells people that '+operation+' is complete in '+places+'? Give an example from each.',
      'A shared implementation may serve different jobs. Check that before standardizing feedback.',{
        observation,
        hypothesis:'People expect the same completion signal for '+operation+' in '+places+'.',
        validation:'Check what '+operation+' actually does. Give participants equivalent synthetic tasks in both places, alternate the order and ask them to show when they are done.',
        metric:'Share of attempts where the participant correctly identifies completion, by starting point.',
        falsifier:'The two paths serve different goals, or people need different proof of completion.'
      })
  }
  if (risk?.binding) investigate('recovery',[risk],
    'After an interruption at '+location+', how do people decide whether to retry, resume or stop?',
    'Retrying an uncertain action can duplicate work or affect the wrong item.',{
      observation:'The '+risk.binding+' binding in '+risk.screen+' links in source to '+risk.operation+'.',
      hypothesis:'People can resume at '+risk.screen+' without repeating a completed step or losing their place.',
      validation:'Confirm the effect of '+risk.operation+' first. In a safe trial with two similar items, interrupt before and after the action. Ask the participant to finish and check both items independently.',
      metric:'Share of interrupted attempts completed once on the intended item without help.',
      falsifier:'A participant repeats a completed step, loses work or resumes on the other item.'
    })
  questions.sort((a,b)=>b.priority-a.priority)
  return {strategy,questions,hypotheses}
}
