import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,linkSync,mkdirSync,mkdtempSync,readFileSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {test,type TestContext} from 'node:test'
import {Records} from '../../skills/design-loop/scripts/records.mjs'
import {coordinate} from '../../packages/reviews/index.ts'
import {initialize} from '../../packages/init/index.ts'
import {learn} from '../../packages/learning/index.ts'
import {recommendations,reconcile} from '../../packages/learning/reconciliation.ts'
import example from '../../packages/learning/fixtures/queue.json' with {type:'json'}

const batch='.design-loop/learning/observations.json'
const reviewPath=(id:string)=>'.design-loop/reviews/'+id+'.json'
const sha=(data:Buffer)=>createHash('sha256').update(data).digest('hex')
const timestamp='2026-01-03T15:00:00Z'
const control='comparison/control.txt',variant='comparison/variant.txt'
const ui='src/features/list/Panel.css'
const alt='src/features/editor/Footer.css'
const css='.item:focus { outline: none }'
function sandbox(t:TestContext) {
  const root=mkdtempSync(join(tmpdir(),'reconcile-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const db=new Records(root)
  const put=(path:string,data:unknown)=>{
    mkdirSync(dirname(join(root,path)),{recursive:true})
    writeFileSync(join(root,path),typeof data==='string' ? data : JSON.stringify(data))
  }
  put(ui,css);put(alt,css)
  function review(id:string,task:string,subject:string[],pairs:[string,string][],opts:{reviewer?:string,lesson?:string[]}={}) {
    const dependsOn=opts.lesson??[]
    const receipt={
      id,task,kind:opts.lesson?'lesson':'audit',author:'maker',reviewer:opts.reviewer??'observer',method:'replay',
      at:timestamp,verdict:'pass',dependsOn,
      subject:db.snapshot([...subject,...dependsOn.map(reviewPath)]),
      evidence:db.snapshot([...new Set(pairs.map(p=>p[1]))]),
      checks:pairs.map(([name,evidence])=>({case:name,evidence,result:'pass',expected:'Stable',observed:'Same item'}))
    }
    put(reviewPath(id),receipt)
    return receipt
  }
  function addLesson(id:string,decision=true) {
    const path='.design-loop/knowledge/'+id+'.json'
    put(path,{id,scope:'queue',trigger:'dismiss',exception:'target removed',steps:['secret-sentinel'],
      tags:['recovery'],test:'dismiss by keyboard',revisit:'on change'})
    const evidence='observations/'+id+'.txt'
    put(evidence,'separate reviewer result')
    const r=review(id,'focus',[path],[['focus',evidence]],{lesson:['audit-dismiss']})
    if (decision) put('.design-loop/decisions/'+id+'.json',{id,by:'owner',at:timestamp,reason:'checked',action:'adopt',subject:r.subject.digest,review:sha(db.read(reviewPath(id)))})
  }
  function notes() {
    const observations=example.observations.map(note=>({...note,topic:'design.focus',scope:'src/features/list',correction:'secret-sentinel'}))
    for(const row of observations) {
      put(row.evidence,'checked correction')
      review(row.review,row.task,[ui],[[row.id,row.evidence]])
    }
    put(batch,{version:2,observations})
    return observations
  }
  function experiment() {
    const observations=notes()
    put(control,'old build');put(variant,'new build')
    const log=(ref:string,extra:boolean)=>({
      sha256:sha(db.read(ref)),width:375,reset:'initial',
      events:[{kind:'start',at:1},{kind:'action',at:2,id:'dismiss'},
        ...(extra?[{kind:'outcome',at:3,id:'elsewhere'},{kind:'action',at:5,id:'press-tab'}]:[]),
        {kind:'finish',id:'origin',at:extra?11:8}]
    })
    const cases=example.trials[0].cases.map(({kind,id})=>{
      const fixture='comparison/'+id+'.json'
      const evidence='observations/'+id+'.json'
      put(fixture,{version:1,scenario:id,width:375,reset:'initial',expected:'origin',forbidden:['unintended-save']})
      put(evidence,{version:1,case:id,fixtureSha256:sha(db.read(fixture)),control:log(control,kind!=='adverse'),variant:log(variant,false)})
      return {id,fixture,evidence,kind}
    })
    const trial={...example.trials[0],scope:observations[0].scope,topic:observations[0].topic,metric:'actions',
      guardrail:'Return to the origin without saving',cases,control,variant}
    const data={version:2,observations,trials:[trial]}
    function sign() {
      put(batch,data)
      return review(trial.review,'comparison',[batch,control,variant,...cases.map(c=>c.fixture)],
        cases.map(c=>[c.id,c.evidence]),{reviewer:trial.reviewer})
    }
    sign()
    return {data,trial,cases,sign}
  }
  return {db,put,root,notes,experiment,addLesson,review}
}

test('scope-specific patterns, vanished findings and reappearance use saved observations only',async t=>{
  const {root,put}=sandbox(t)
  const first=await initialize(root)
  const one=await reconcile(root)
  assert.equal(one.digest,first.digest)
  const result=one.patterns.find(p=>p.rule==='design.focus')!
  assert.equal(result.state,'multiple-files')
  assert.equal(result.files,2)
  assert.equal(result.verification,'unverified')
  assert.notEqual(result.plan.transferSite?.file,result.plan.source.file)
  assert.equal(one.stats.recurrent,0)
  assert.deepEqual(one.written,[])
  assert.deepEqual((await reconcile(root)).patterns,one.patterns)
  put(alt,'.footer { color: inherit }')
  await assert.rejects(reconcile(root),/current sources/)
  await initialize(root)
  const persistent=await reconcile(root)
  assert.equal(persistent.patterns.find(p=>p.rule==='design.focus')!.persisting,1)
  put(alt,css)
  await initialize(root)
  const third=await reconcile(root)
  assert.equal(third.patterns[0].state,'reappeared')
  assert.equal(third.patterns[0].plan.source.file,alt)
  assert.equal(third.patterns[0].reappeared,1)
  assert.equal(third.stats.recurrent,1)
  put('.design-loop/backlog/recurrence.json','{}')
  await assert.rejects(reconcile(root),/current sources/)
})

test('automatic projection counts only task-bound checks, links evidence locally and does not copy host prose',async t=>{
  const {root,db,put,notes,addLesson}=sandbox(t)
  const first=await initialize(root)
  const observations=notes()
  addLesson('sample-one')
  addLesson('sample-two')
  addLesson('pending-decision',false)
  const snapshot=()=>recommendations(root,first,first.changes)
  const report=snapshot()
  assert.equal(report.stats.active,0)
  assert.equal(report.stats.conflicts,2)
  assert.equal(report.corrections[0].status,'experiment')
  assert.equal(report.knowledge.find(n=>n.id==='pending-decision')!.state,'awaiting-decision')
  assert.equal(report.stats.reviewedTasks,2)
  assert.equal(report.patterns[0].scopes.find(x=>x.area==='src/features/list')!.correction?.tasks,2)
  assert.equal(report.patterns[0].scopes.find(x=>x.area==='src/features/editor')!.correction,undefined)
  assert.doesNotMatch(JSON.stringify(report),/secret-sentinel|checked correction|maker|observer/)
  assert.deepEqual(db.ids('retired'),[])
  put('.design-loop/retired/sample-two.json',{reason:'owner withdrew'})
  const stable=snapshot()
  assert.equal(stable.stats.active,1)
  assert.equal(stable.stats.conflicts,0)
  observations[0].correction='opposite correction'
  put(batch,{version:2,observations})
  assert.equal(snapshot().corrections[0].status,'resolve')
  put(observations[0].evidence,'changed')
  const stale=snapshot()
  assert.equal(stale.stats.reviewedTasks,1)
  assert.equal(stale.corrections[0].status,'blocked')
  assert.equal(stale.stats.stale,2)
  assert.equal(stale.stats.active,0)
  const other=sandbox(t)
  await initialize(other.root)
  assert.equal((await reconcile(other.root)).corrections.length,0)
})

test('corrupt optional inputs do not erase coverage or create a proposal',async t=>{
  const {root,put,db}=sandbox(t)
  put(batch,'invalid private marker')
  const first=await initialize(root)
  const result=recommendations(root,first,first.changes)
  assert.equal(result.stats.patterns,1)
  assert.match(result.limits.join(' '),/correction batch/)
  assert.doesNotMatch(JSON.stringify(result),/private marker/)
  assert.deepEqual(db.ids('knowledge'),[])
  await assert.rejects(reconcile(root,{write:true}),/Malformed JSON/)
  put(batch,example)
  await assert.rejects(reconcile(root,{write:true}),/version 2/)
  assert.equal(learn(root).measurement,'reviewer-judgment')
  assert.deepEqual(db.ids('knowledge'),[])
})

test('independent logged measurements supply deltas, review handoff and an idempotent unadopted draft',async t=>{
  const {root,db,experiment}=sandbox(t)
  const {trial,sign}=experiment()
  await initialize(root)
  const result=await reconcile(root)
  const measured=result.corrections[0].experiment!
  assert.equal(result.corrections[0].status,'eligible')
  assert.equal(measured.source,'paired-events')
  assert.equal(measured.wins,2)
  assert.equal(measured.ties,1)
  assert.deepEqual(measured.gains.map(item=>item.gain),[1,1,0])
  assert.equal(result.plans.length,1)
  assert.equal(result.written.length,0)
  assert.equal(existsSync(join(root,result.plans[0].files[0])),false)
  for(const [metric,delta] of [['wrong-outcomes',1],['duration-ms',3]] as const){
    trial.metric=metric
    sign()
    assert.equal((await reconcile(root)).corrections[0].experiment!.gains[0].gain,delta)
  }
  const saved=await reconcile(root,{write:true})
  assert.equal(saved.written.length,1)
  assert.equal(saved.stats.drafts,1)
  const path=saved.written[0]
  assert.equal(saved.plans[0].files[0],path)
  const initial=readFileSync(join(root,path))
  assert.deepEqual((await reconcile(root,{write:true})).written,[])
  assert.deepEqual(initial,readFileSync(join(root,path)))
  assert.equal(db.ids('decisions').length,0)
  assert.equal(db.recall().matches.length,0)
  assert.deepEqual(saved.plans[0].reviewers,{})
})

test('unmatched runs, altered receipts and manual values cannot become measured trials',t=>{
  const {root,put,experiment,db}=sandbox(t)
  const {cases,sign}=experiment()
  const c=cases[0]
  const run=()=>learn(root,{write:true})
  const log=db.json(c.evidence)
  for (const change of [
    {fixtureSha256:'forged'},{case:'other'},
    {variant:{...log.variant,sha256:log.control.sha256}},
    {variant:{...log.variant,width:768}},{variant:{...log.variant,reset:'other'}},
    {variant:{...log.variant,events:log.variant.events.slice(1)}},
    {variant:{...log.variant,events:[...log.variant.events,{kind:'finish',at:0,id:'origin'}]}}
  ]){
    put(c.evidence,{...log,...change})
    sign()
    assert.throws(run,/mismatch|viewport|start|Unexpected|time/)
  }
  put(c.evidence,log);sign()
  put(variant,'changed')
  assert.throws(run,/changed/)
  put(variant,'new build');sign()
  put(c.evidence,{...log,case:'stale'})
  assert.throws(run,/changed/)
  put(c.evidence,log)
  Object.assign(c,{after:0})
  sign()
  assert.throws(run,/hand-entered/)
  assert.deepEqual(db.ids('knowledge'),[])
})

test('a forbidden intermediate effect blocks adoption despite a faster successful finish',t=>{
  const {root,put,experiment,db}=sandbox(t)
  const {cases,sign}=experiment()
  const c=cases[0]
  const log=db.json(c.evidence)
  log.variant.events.splice(2,0,{kind:'effect',at:5,id:'unintended-save'})
  put(c.evidence,log)
  sign()
  const result=learn(root,{write:true})
  assert.equal(result.candidates[0].status,'reject')
  assert.equal(result.candidates[0].measures!.wins,2)
  assert.deepEqual(result.candidates[0].measures!.guardrailRegressions,[c.id])
  assert.deepEqual(result.written,[])
})

test('measured replays reject single-link violations, missing inputs and repeated scenario identities',t=>{
  const {root,put,db,experiment}=sandbox(t)
  const {cases,sign}=experiment()
  const run=()=>learn(root,{write:true})
  const path=join(root,cases[0].evidence)
  const link=join(root,'other.json')
  linkSync(path,link)
  assert.throws(run,/single-link/)
  rmSync(link)
  const receipt=sign()
  put(reviewPath(receipt.id),{...receipt,subject:db.snapshot([batch,control,variant])})
  assert.throws(run,/frozen fixture/)
  const fixture=db.json(cases[0].fixture)
  put(cases[1].fixture,fixture)
  const log=db.json(cases[1].evidence)
  put(cases[1].evidence,{...log,fixtureSha256:sha(db.read(cases[1].fixture))})
  sign()
  assert.throws(run,/distinct original/)
  rmSync(path)
  symlinkSync(join(root,cases[1].evidence),path)
  assert.throws(run,/Symlink/)
  assert.deepEqual(db.ids('knowledge'),[])
})

test('a participant cannot score their own paired measurements',t=>{
  const {root,db,put,experiment}=sandbox(t)
  const {trial,sign}=experiment()
  trial.reviewer='maker'
  const receipt=sign()
  assert.throws(()=>learn(root,{write:true}),/own work/)
  put(reviewPath(receipt.id),{...receipt,reviewer:'another'})
  assert.equal(learn(root,{write:true}).candidates[0].status,'blocked')
  assert.deepEqual(db.ids('knowledge'),[])
})

test('an exact observation across incomplete scans is recorded without asserting recurrence',async t=>{
  const {root,put}=sandbox(t)
  put('src/binary.ts','a\u0000b')
  const one=await initialize(root)
  assert.equal(one.changes.counts.unknown,2)
  assert.ok(one.changes.items.every(row=>!row.observedAgain))
  const repeated=await initialize(root)
  assert.deepEqual(repeated.changes,one.changes)
  put(alt,'\n'+css)
  const next=await initialize(root)
  assert.equal(next.changes.counts.unknown,2)
  assert.deepEqual(next.changes.items.filter(row=>row.observedAgain).map(row=>row.file),[ui])
  const comparison=await reconcile(root)
  assert.equal(comparison.patterns[0].observedAgain,1)
  assert.equal(comparison.patterns[0].state,'observed-again')
  assert.equal(comparison.stats.recurrent,0)
  assert.equal(comparison.transitions[0].net,null)
  put(ui,'.item { display: block }')
  const missing=await initialize(root)
  assert.equal(missing.changes.counts.noLongerObserved,0)
  put(ui,css)
  const back=await initialize(root)
  assert.equal(back.changes.counts.reappeared,0)
  assert.ok(back.changes.items.filter(row=>row.file===ui).every(row=>!row.observedAgain))
})

test('measured lessons require fresh reviewers, bound fixtures and an owner decision on recall',async t=>{
  const {root,db,experiment,put,review}=sandbox(t)
  const {cases}=experiment()
  await initialize(root)
  const {plans}=await reconcile(root,{write:true})
  const plan=plans[0]
  const assign=(product:string,files=plan.files)=>coordinate(root,{plan:{...plan,files,reviewers:{product}}})
  assert.match(assign('Observer').issues.join(' '),/fresh lesson reviewer/)
  assert.match(assign('replayer').issues.join(' '),/fresh lesson reviewer/)
  assert.match(assign('new',plan.files.slice(0,-1)).issues.join(' '),/measured fixtures/)
  assert.equal(assign('new').state,'pending')
  const evidence='observations/independent.txt'
  put(evidence,'Independent confirmation')
  function receipt(reviewer:string) {
    return review(plan.id,plan.task,plan.files,cases.map(c=>[c.id,evidence]),{reviewer,lesson:plan.dependsOn})
  }
  receipt('observer')
  assert.throws(()=>db.review(plan.id),/fresh lesson reviewer/)
  const fresh=receipt('new')
  assert.equal(db.review(plan.id).id,plan.id)
  assert.equal(db.recall().matches.length,0)
  const adopt=(by:string)=>put('.design-loop/decisions/'+plan.id+'.json',{id:plan.id,by,at:timestamp,
    reason:'checked',action:'adopt',subject:fresh.subject.digest,review:sha(db.read(reviewPath(plan.id)))})
  for (const person of ['maker','NEW']) {
    adopt(person)
    assert.throws(()=>db.gate(plan.id),/independent owner/)
  }
  adopt('owner')
  assert.equal(db.recall().matches.length,1)
  put(variant,'another revision')
  assert.equal(db.recall().matches.length,0)
})

test('invalid trial assignments withhold even negative numeric claims',async t=>{
  const {root,db,put,experiment}=sandbox(t)
  const {cases,sign}=experiment()
  const log=db.json(cases[0].evidence)
  log.variant.events.at(-1).id='wrong-item'
  put(cases[0].evidence,log)
  const receipt=sign()
  assert.equal(learn(root).candidates[0].status,'reject')
  put(reviewPath(receipt.id),{...receipt,reviewer:'unassigned'})
  await initialize(root)
  const current=await reconcile(root)
  assert.equal(current.corrections[0].status,'blocked')
  assert.equal(current.corrections[0].experiment,undefined)
  const hardlink=join(root,'.design-loop/alias.txt')
  linkSync(db.path(reviewPath('audit-dismiss')),hardlink)
  const updated=await reconcile(root)
  assert.equal(updated.stats.excludedReviews,1)
  assert.equal(updated.corrections[0].reviewed,1)
})
