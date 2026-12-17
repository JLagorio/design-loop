import assert from 'node:assert/strict'
import {test} from 'node:test'
import {critique} from '../../packages/partner/critique.js'
import type {Entry,Event,Opportunity,Question} from '../../packages/partner/types.js'

const revision='first'
const evidence=[{file:'src/Bookings.tsx',line:17}]
const question:Question={id:'research-overlap',priority:3,prompt:'Who handles simultaneous bookings?',
  why:'A colleague could take the same slot.',evidence:[{file:'src/Slots.tsx',line:10}]}
const lead:Opportunity={
  id:'book',title:'Reserve a slot',workflow:'calendar',hypothesis:'A single view prevents time conflicts.',
  metric:'Double bookings',score:9,reason:'Parallel work',traits:['context'],evidence,
  options:[
    {id:'inline',title:'Quick hold',benefits:['speed'],costs:['confirmation'],steps:['Hold'],risk:'Wrong date'},
    {id:'guided',title:'Check date',benefits:['clarity'],costs:['speed'],steps:['Read','Hold'],risk:'Expires'}
  ]
}
const entry=(id:string,event:Event):Entry=>({id,event,current:true,revision})
function answer(question:string,value:string,source:'owner'|'research'|'assumption'='owner') {
  return entry(question,{kind:'answer',question,source,answer:value,evidence})
}
const entries=[answer('actor','Shift lead'),answer('job','Book a visit'),answer('outcome','Fewer collisions'),
  answer('constraints','Never displace an existing visit','research')]
const input={revision,entries,opportunities:[lead],questions:[question],recommendations:{book:'guided'}}
type Review=Extract<Event,{kind:'review'}>
function reviews(subject:string) {
  function review(role:Review['role'],critique:string,counterexample:string):Review {
    return {kind:'review',role,subject,reviewer:'team '+role,verdict:'pass',critique,counterexample,evidence}
  }
  return [
    review('product','A reservation can still be delayed.','A silent rejection improves the count by dropping requests.'),
    review('research','Most observations come from solo shifts.','Two schedulers can receive the same slot.'),
    review('design','The summary separates days visually.','A keyboard user can miss the date after returning.'),
    review('engineering','The hold rechecks the server version.','A duplicate retry may outlive the original hold.')
  ]
}
function passes(subject:string) {
  return reviews(subject).map(event=>entry(event.role,event))
}

test('four independent assignments test one shared decision, with or without open questions',()=>{
  const plan=critique(input)
  assert.equal(plan.complete,false)
  assert.equal(new Set(plan.assignments.map(a=>a.prompt)).size,4)
  for (const a of plan.assignments) {
    assert.equal(a.state,'pending')
    assert.equal(a.opportunity,lead.id)
    assert.ok(a.evidence.some(site=>site.file===evidence[0].file))
  }
  const research=plan.assignments.find(a=>a.role==='research')!
  assert.ok(research.questions.includes(question.id))
  assert.ok(research.prompt.includes(question.prompt))
  const prompts=plan.assignments.map(a=>a.prompt).join(' ')
  for (const fact of [lead.title,lead.hypothesis,lead.metric,...lead.options.map(o=>o.title)])
    assert.ok(prompts.includes(fact),fact)
  for (const questions of [[question],[]]) {
    const work={...input,questions}
    const {subject}=critique(work)
    const done=critique({...work,entries:[...entries,...passes(subject)]})
    assert.equal(done.subject,subject)
    assert.deepEqual(done.blockers,[])
    assert.equal(done.complete,true)
  }
})

test('challenge the top priority against a competing task and an option that restores its lost benefit',()=>{
  const rival={...lead,id:'wait',title:'Join waitlist',score:3,evidence:question.evidence}
  const other={...lead.options[1],title:'Read again',id:'refresh'}
  const work={...input,opportunities:[rival,{...lead,options:[other,...lead.options]}]}
  const {assignments}=critique(work)
  const product=assignments.find(a=>a.role==='product')!
  const design=assignments.find(a=>a.role==='design')!
  assert.equal(product.opportunity,lead.id)
  assert.ok(product.prompt.includes(rival.title))
  assert.ok(product.evidence.some(e=>e.file===rival.evidence[0].file))
  assert.ok(design.prompt.includes('Quick hold'))
  assert.ok(design.prompt.includes('Check date'))
  assert.ok(!design.prompt.includes(other.title))
})

test('current approvals require a source-backed opportunity and a recommendation that cleared safeguards',()=>{
  for (const change of [{opportunities:[]},{opportunities:[{...lead,evidence:[]}]},
    {recommendations:{book:null}},{recommendations:{book:'removed'}}]) {
    const work={...input,...change}
    const {subject}=critique(work)
    const report=critique({...work,entries:[...entries,...passes(subject)]})
    assert.equal(report.complete,false)
    assert.ok(report.blockers.some(message=>message.includes(change.opportunities?'source-backed':'recommendation')))
  }
})

test('even four current passes cannot certify missing, assumed, stale or conflicting strategy',()=>{
  const [actor,...rest]=entries
  for (const [status,answers] of Object.entries({
    open:[],assumption:[answer('actor','Shift lead','assumption')],stale:[{...actor,current:false}],
    conflict:[actor,{...answer('actor','Teen volunteer','research'),id:'other'}]
  })) {
    const work={...input,entries:[...rest,...answers]}
    const report=critique({...work,entries:[...work.entries,...passes(critique(work).subject)]})
    assert.equal(report.complete,false)
    assert.ok(report.blockers.some(message=>message.includes('actor')&&message.includes(status)))
  }
})

test('active challenges survive a later pass and disappear only on withdrawal or subject change',()=>{
  const {subject}=critique(input)
  const challenge=entry('opposition',{...reviews(subject)[0],verdict:'challenge'})
  const work={...input,entries:[...entries,challenge,...passes(subject)]}
  const held=critique(work)
  assert.equal(held.complete,false)
  assert.equal(held.assignments.find(a=>a.role==='product')?.state,'challenge')
  assert.equal(held.disagreements[0].id,challenge.id)
  assert.equal(held.disagreements[0].counterexample,reviews(subject)[0].counterexample)
  const stale=critique({...input,entries:[...entries,{...challenge,current:false},...passes(subject)]})
  assert.deepEqual(stale.staleReviews,[challenge.id])
  assert.equal(stale.complete,false)
  assert.equal(stale.disagreements[0].id,challenge.id)
  assert.equal(critique({...work,entries:work.entries.filter(e=>e.id!==challenge.id)}).complete,true)
  const changed={...work,recommendations:{book:'inline'}}
  const updated=critique(changed)
  assert.deepEqual(updated.priorChallenges.map(d=>d.id),[challenge.id])
  assert.equal(updated.complete,false)
  assert.deepEqual(updated.disagreements,[])
  assert.equal(critique({...changed,entries:[...changed.entries,...passes(updated.subject)]}).complete,true)
})

test('subject binds revision, non-review history, source anchors, questions, alternatives and recommendation',()=>{
  const {subject}=critique(input)
  const checked=[...entries,...passes(subject)]
  const disposition=entry('plan',{kind:'disposition',opportunity:'book',state:'planned',reason:'Try next shift'})
  for (const change of [
    {revision:'next'},{entries:[...checked,disposition]},{questions:[{...question,why:'A different risk'}]},
    {opportunities:[{...lead,evidence:[{...evidence[0],line:18}]}]},
    {opportunities:[{...lead,options:lead.options.slice(1)}]},{recommendations:{book:null}}
  ]) {
    const report=critique({...input,entries:checked,...change})
    assert.notEqual(report.subject,subject)
    assert.equal(report.complete,false)
    assert.equal(report.staleReviews.length,4)
  }
})

test('stale, ungrounded, copied and non-independent approvals cannot close critique',()=>{
  const {subject}=critique(input)
  const [valid,second]=reviews(subject)
  const [, ...other]=passes(subject)
  for (const invalid of [
    {...entry('old',valid),current:false},{...entry('other',valid),revision:'older'},
    entry('wrong-line',{...valid,evidence:[{...evidence[0],line:18}]}),
    entry('duplicate',{...valid,reviewer:' TEAM  RESEARCH '}),
    entry('copied',{...valid,critique:second.critique.toUpperCase()}),
    entry('rubber-stamp',{...valid,counterexample:'TBD'}),
    entry('empty',{...valid,critique:valid.counterexample})
  ]) {
    const report=critique({...input,entries:[...entries,...other,invalid]})
    assert.equal(report.complete,false,invalid.id)
    assert.notEqual(report.assignments.find(a=>a.role==='product')?.state,'pass')
  }
})
