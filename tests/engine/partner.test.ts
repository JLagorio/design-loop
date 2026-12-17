import assert from 'node:assert/strict'
import {test,type TestContext} from 'node:test'
import {existsSync,mkdtempSync,readFileSync,realpathSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {initialize} from '../../packages/init/index.js'
import {finish} from '../../packages/init/finish.js'
import {partner,partnerSummary} from '../../packages/partner/index.js'
import type {Event} from '../../packages/partner/types.js'

const evidence=[{file:'Orders.tsx',line:1}]
const proposal:Extract<Event,{kind:'proposal'}>={kind:'proposal',evidence,item:{
  workflow:'Approve an order',title:'Review the cart',hypothesis:'Side-by-side context prevents omissions.',
  metric:'Incorrect approvals per order',reason:'Order corrections are expensive.',score:100,
  traits:['confirmation','clarity','context'],options:[
    {id:'wizard',title:'Guided review',benefits:['clarity','confirmation','accessibility'],costs:['context'],steps:['Check','Confirm'],risk:'Wrong window'},
    {id:'drawer',title:'Alongside',benefits:['context','clarity'],costs:['speed'],steps:['Inspect','Confirm'],risk:'Small screen'},
    {id:'direct',title:'One click',benefits:['speed'],costs:['confirmation'],steps:['Buy'],risk:'Accidental purchase'},
    {id:'batch',title:'Batch',benefits:['speed'],costs:['clarity'],steps:['Select','Review all'],risk:'Missed item'}
  ]}}
async function app(t:TestContext) {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'partner-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const put=(path:string,body:string)=>writeFileSync(join(root,path),body)
  put('Orders.tsx','export function Orders(){return <button>Approve</button>}')
  put('Returns.tsx','export function Returns(){return <button>Cancel</button>}')
  const baseline=await initialize(root)
  const input='.design-loop/event.json'
  async function record(event:Event,write=true) {
    const {revision,head}=partnerSummary(root,baseline)
    put(input,JSON.stringify({revision,head,event}))
    const result=await partner(root,{input,write})
    assert.ok('head' in result)
    return result
  }
  return {root,put,baseline,record,input}
}

test('a new session can apply, explain and withdraw learning without polluting the baseline',async t=>{
  const {root,record,input,baseline,put}=await app(t)
  const preview=await record(proposal,false)
  assert.equal(preview.preview,true)
  assert.equal(existsSync(join(root,'.design-loop/partner')),false)
  const first=await record(proposal)
  const id=first.opportunities[0].id
  assert.equal(first.opportunities[0].decision.recommended,'wizard')
  await assert.rejects(partner(root,{input,write:true}),/Outdated/)
  const decision:Event={kind:'decision',workflow:'Edit a return',trait:'context',direction:'prefer',
    when:['clarity','confirmation'],reason:'Keep the customer in view.',evidence}
  await record(decision)
  const second=await record({...decision,workflow:'Approve a refund',evidence:[{file:'Returns.tsx',line:1}]})
  const replay=await initialize(root)
  assert.equal(replay.digest,baseline.digest)
  const changed=partnerSummary(root,replay)
  assert.equal(changed.priorities[0].recommendation,'Alongside')
  assert.equal(changed.priorities[0].changed,true)
  const trial=await partner(root,{target:id,write:true})
  assert.ok(trial.report&&readFileSync(join(root,trial.report),'utf8').includes('Guided review'))
  assert.equal((await partner(root,{target:id,write:true})).written,false)
  const outcome=await record({kind:'outcome',target:second.head!,metric:'Errors',before:5,after:1,better:'lower',guardrails:false,evidence})
  assert.equal(outcome.opportunities[0].decision.recommended,'wizard')
  await record({kind:'revoke',target:outcome.head!,reason:'The trial used a different workflow.'})
  assert.equal(partnerSummary(root,replay).priorities[0].changed,true)
  await record({kind:'disposition',opportunity:id,state:'deferred',reason:'Wait for keyboard trial.'})
  assert.ok(!partnerSummary(root,replay).priorities.some(p=>p.id===id))
  put('Returns.tsx','export function Returns(){return <button>Reopen</button>}')
  await assert.rejects(partner(root),/Run init/)
  const fresh=partnerSummary(root,await initialize(root))
  assert.equal(fresh.counts.stale,2)
  assert.equal(fresh.priorities[0].changed,false)
})

test('four current product critiques close their own gate only, and new information reopens it',async t=>{
  const {root,record}=await app(t)
  await record(proposal)
  for(const [question,answer] of Object.entries({actor:'Buyer <script>trap()</script>',job:'Place an order',outcome:'Fewer corrections',constraints:'Retain cancellation'}))
    await record({kind:'answer',source:'owner',question,answer,evidence:[]})
  const {partner:{review}}=await finish(root)
  for (const {role} of review.assignments) {
    await record({kind:'review',role,reviewer:'fixture-'+role,subject:review.subject,verdict:'pass',
      critique:'Independent fixture check of '+role,counterexample:'Exception raised by '+role,evidence})
  }
  const report=await finish(root,{write:true})
  assert.equal(report.partner.review.complete,true)
  assert.equal(report.ok,false)
  const html=readFileSync(join(root,report.report!),'utf8')
  assert.match(html,/Buyer &lt;script&gt;/)
  assert.doesNotMatch(html,/<script>trap/)
  const revised=await record({kind:'answer',source:'research',question:'actor',answer:'Cashier',evidence})
  assert.equal(revised.review.complete,false)
  assert.equal(revised.review.staleReviews.length,4)
  assert.equal(revised.counts.stale,4)
  assert.equal(revised.entries.filter(e=>!e.current).length,4)
  assert.equal(revised.questions[0].id,'actor')
})

test('bad references, linked evidence, tampering and invalid states fail closed',async t=>{
  const {root,record,put}=await app(t)
  await assert.rejects(record({...proposal,evidence:[{file:'Orders.tsx',line:8}]}),/nonblank/)
  await assert.rejects(record({...proposal,evidence:[{file:'../Orders.tsx',line:1}]}),/relative/)
  symlinkSync(join(root,'Orders.tsx'),join(root,'.design-loop','copy'))
  await assert.rejects(record({...proposal,evidence:[{file:'.design-loop/copy',line:1}]}),/Symlink/)
  await assert.rejects(record({kind:'disposition',opportunity:'missing',state:'done',reason:'Skipped'}),/Unknown/)
  await assert.rejects(record({...proposal,item:{...proposal.item,options:[]}}),/Invalid/)
  await record(proposal)
  const path='.design-loop/partner/00000001.json'
  put(path,readFileSync(join(root,path),'utf8').replace('Review the cart','Review all'))
  await assert.rejects(finish(root),/Damaged/)
})

test('capture the actual prediction before revealing a selection, without accepting supplied winners',async t=>{
  const {record,root,baseline,input,put}=await app(t)
  const setup=await record(proposal)
  const opportunity=setup.opportunities[0].id
  const event={kind:'forecast',opportunity}
  const save=(extra={})=>{
    put(input,JSON.stringify({revision:baseline.digest,head:partnerSummary(root,baseline).head,event:{...event,...extra}}))
    return partner(root,{input,write:true})
  }
  await assert.rejects(save({recommended:'direct'}),/Expected fields/)
  const forecast=await save()
  assert.ok('head' in forecast)
  assert.equal(forecast.accuracy.pending,1)
  assert.equal(forecast.review.subject,setup.review.subject)
  await assert.rejects(save(),/already/)
  const selection:Event={kind:'selection',target:forecast.head!,reason:'Compare in place',choice:'drawer',evidence}
  await assert.rejects(record({...selection,choice:'direct'}),/unscored/)
  const score=await record(selection)
  assert.equal(score.accuracy.unseen.paired,1)
  assert.equal(score.accuracy.unseen.learnedHits,0)
  await assert.rejects(record(selection),/unscored/)
  await record({kind:'disposition',opportunity,state:'done',reason:'Tested'})
  await assert.rejects(save(),/Unknown forecast/)
})
