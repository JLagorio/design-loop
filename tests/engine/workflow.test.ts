import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { Records } from '../../skills/design-loop/scripts/records.mjs'
import { workflow } from '../../packages/workflows/index.js'
import { coordinate, type Packet } from '../../packages/reviews/index.js'

const task='retry-draft'
const plan={
  version:1, id:'start-plan', task, action:'plan', kind:'fix',
  author:'builder', goal:'Retry a failed save without losing input.',
  files:['app/editor.ts'],protect:['app/unchanged.ts'],roles:['design','engineering'],
  cases:[
    {id:'retry',expected:'Exactly one save',forbidden:['Two writes','Lost draft'],evidence:'Count recorded requests'},
    {id:'escape',expected:'Restore focus',forbidden:['Closing other panels'],evidence:'Focus trace'}
  ]
}
const approved='.design-loop/approvals/retry.json'
const proof='.design-loop/features/'+task+'/artifacts/commands.txt'
const reviewers={engineering:'engineer',design:'designer'}
const replay={engineering:'engineer-two',design:'designer-two'}
const at='2026-12-16T19:01:00Z'
const journal='.design-loop/workflows/'+task
function fixture(t:TestContext) {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'dl-workflow-')))
  t.after(()=>rmSync(root,{force:true,recursive:true}))
  const db=new Records(root)
  const put=(name:string,body:unknown)=>{
    const p=join(root,name)
    mkdirSync(dirname(p),{recursive:true})
    writeFileSync(p,typeof body==='string'?body:JSON.stringify(body))
  }
  put('app/editor.ts','initial code')
  put('app/unchanged.ts','reference')
  const status=()=>{
    const row=workflow(root,{task})
    assert.notEqual(row.state,'board')
    if(row.state==='board') throw Error('Not a task')
    return row
  }
  const issue=(event:Record<string,unknown>,write=true)=>{
    const report=workflow(root,{event,write})
    if(report.state==='board') throw Error('Not a task')
    return report
  }
  const send=(action:string,fields={},write=true)=>issue({version:1,task,action,id:'e-'+status().events,from:status().head,...fields},write)
  function start(changes={}) {
    const row=issue({...plan,...changes})
    assert.equal(row.state,'planned')
    put(approved,{task,scope:row.scope,action:'approve',by:'owner',at,reason:'Preserve the draft on retry'})
    assert.equal(send('start',{approval:approved}).state,'executing')
    put('app/editor.ts','revised')
    put(proof,'The retry scenario completed in a fixture')
  }
  const submit=(fields={})=>send('submit',{reviewers,evidence:[proof],subjectDigest:db.snapshot(['app/editor.ts']).digest,...fields})
  const reply=(packet:Packet,verdict='pass',changes={})=>{
    const path=packet.evidenceDir+'/trace.txt'
    put(path,'Observed independently by '+packet.reviewer)
    const checks=packet.cases.map(c=>({case:c.id,result:verdict,observed:c.id+' recorded',evidence:path}))
    const body={id:packet.id,revision:packet.revision,role:packet.role,reviewer:packet.reviewer,
      at,method:'Replay the two fixture scenarios',subjectDigest:packet.subject.digest,
      checks,evidence:db.snapshot([path]),verdict,...changes}
    put(packet.resultPath,body)
    return body
  }
  return {root,db,put,status,issue,send,start,submit,reply}
}

test('portable handoff freezes cases, forbids self approval and requires a second independent pass',t=>{
  const {root,db,put,send,status,issue,submit,reply}=fixture(t)
  assert.equal(issue(plan,false).preview,true)
  assert.equal(existsSync(join(root,'.design-loop')),false)
  const first=issue(plan)
  assert.equal(first.state,'planned')
  assert.equal(issue(Object.fromEntries(Object.entries(plan).reverse())).replayed,true)
  assert.equal(issue({...plan,goal:'easier'}).state,'blocked')
  assert.equal(issue({...plan,id:'replacement'}).state,'blocked')
  const approve={task,scope:first.scope,by:'owner',action:'approve',reason:'Enable retry',at}
  for(const bad of [{by:'BUILDER'},{scope:'other'},{reason:''},{action:'choose'}]){
    put(approved,{...approve,...bad})
    assert.equal(send('start',{approval:approved}).state,'blocked')
  }
  put(approved,approve)
  const start={version:1,task,id:'client-a',from:first.head,action:'start',approval:approved}
  put('request.json',start)
  assert.equal(workflow(root,{input:'request.json',write:true}).state,'executing')
  assert.equal(issue({...start,id:'stale-client'}).state,'blocked')
  assert.equal(send('collect').state,'blocked')
  put('app/editor.ts','work in progress')
  put(proof,'Ran retry test')
  assert.equal(submit({subjectDigest:'old'}).state,'blocked')
  assert.equal(submit({reviewers:{...reviewers,design:'BUILDER'}}).state,'blocked')
  const work=submit()
  assert.equal(work.state,'reviewing',work.issue)
  assert.equal(work.review!.packets.length,2)
  for(const p of work.review!.packets) {
    assert.equal(p.cases.length,5)
    assert.deepEqual(p.cases.slice(2).map(c=>c.id),['retry#forbidden-1','retry#forbidden-2','escape#forbidden-1'])
    assert.match(p.cases[2].expected,/Lost draft/)
    assert.match(p.cases[3].expected,/Two writes/)
    assert.match(p.cases[1].expected,/Focus trace/)
    assert.doesNotMatch(JSON.stringify(p),/commands\.txt|builder/)
  }
  reply(work.review!.packets[0])
  assert.equal(send('collect').ok,false)
  assert.equal(status().events,3)
  const last=reply(work.review!.packets[1])
  put(work.review!.packets[1].resultPath,{...last,checks:last.checks.slice(0,2)})
  assert.equal(send('collect').ok,false)
  assert.equal(status().events,3)
  put(work.review!.packets[1].resultPath,last)
  assert.equal(send('collect',{},false).preview,true)
  assert.equal(db.ids('reviews').length,0)
  const reviewed=send('collect')
  assert.equal(reviewed.state,'reviewed',reviewed.issue)
  assert.equal(send('verify',{reviewers}).state,'blocked')
  assert.equal(send('verify',{reviewers:replay,cases:[]}).state,'blocked')
  const verify=send('verify',{reviewers:replay})
  assert.equal(verify.state,'verifying',verify.issue)
  for(const p of verify.review!.packets) {
    assert.deepEqual(p.cases,work.review!.packets[0].cases)
    reply(p)
  }
  const done=send('collect')
  assert.equal(done.state,'complete',done.issue)
  assert.equal(done.receipts!.length,2)
  assert.equal(workflow(root).tasks?.[0].state,'complete')
  assert.equal(issue(start).state,'complete')
  assert.equal(send('recover',{reason:'reset completed work'}).ok,false)
  put(verify.review!.packets[0].evidenceDir+'/trace.txt','altered')
  assert.equal(status().state,'stale')
})

test('failures preserve evidence, retry from a new subject and escalate after two repairs',t=>{
  const {start,put,submit,send,reply,db,status}=fixture(t)
  start()
  for(let attempt=0;attempt<=2;attempt++) {
    const row=submit()
    assert.equal(row.state,'reviewing',row.issue)
    assert.equal(row.attempt,attempt)
    for(const p of row.review!.packets) reply(p,p.role==='design'?'fail':'pass')
    const failed=send('collect')
    assert.equal(failed.state,attempt<2?'recovery':'escalated',failed.issue)
    assert.ok(db.has('.design-loop/dispatch/'+row.reviewId+'/failure.json'))
    assert.equal(send('verify',{reviewers:replay}).state,'blocked')
    if(attempt<2) {
      assert.equal(send('recover',{reason:'Restore draft before retry'}).state,'executing')
      put('app/editor.ts','repair '+attempt)
    }
  }
  assert.equal(send('recover',{reason:'retry again'}).ok,false)
  assert.equal(status().state,'escalated')
  assert.deepEqual(db.ids('reviews'),[])
})

test('uncollected, stale and interrupted submissions can be resumed without rewriting evidence',t=>{
  const {root,db,put,start,status,issue,reply,send}=fixture(t)
  start()
  const request={version:1,task,id:'submit',from:status().head,action:'submit',subjectDigest:db.snapshot(plan.files).digest,evidence:[proof],reviewers}
  const preview=issue(request,false)
  assert.ok(preview.ok && preview.preview)
  assert.equal(db.has('.design-loop/dispatch'),false)
  const before=issue(request)
  const [first,second]=before.review!.packets
  rmSync(join(root,first.packetPath))
  assert.equal(status().ok,false)
  assert.equal(status().history!.at(-1)!.id,'submit')
  assert.equal(issue(request).replayed,true)
  assert.ok(db.has(first.packetPath))
  reply(first,'blocked')
  reply(second)
  assert.equal(send('collect').ok,false)
  assert.equal(status().state,'reviewing')
  put('app/editor.ts','changed under review')
  assert.equal(status().state,'stale')
  assert.equal(send('collect').state,'blocked')
  assert.equal(send('recover',{reason:'Code changed during inspection'}).state,'executing')
  assert.equal(status().history!.at(-1)!.note,'Code changed during inspection')
  put('app/unchanged.ts','unexpected side effect')
  assert.equal(status().state,'stale')
  assert.equal(send('recover',{reason:'erase guards'}).state,'blocked')
  assert.equal(issue(request).state,'stale')
})

test('the audit path keeps subject immutable and a fully bound receipt survives a new session',t=>{
  const {root,put,issue,send,submit,reply,status}=fixture(t)
  assert.equal(issue({...plan,kind:'audit'}).state,'planned')
  assert.equal(send('start').state,'executing')
  put(proof,'Read-only audit notes')
  const audit=submit()
  for(const p of audit.review!.packets) reply(p)
  assert.equal(send('collect').state,'complete')
  assert.equal(status().events,4)
  assert.equal(readdirSync(join(root,journal)).length,4)
  put('app/editor.ts','changed')
  assert.equal(status().state,'stale')
})

test('guard against scope drift, invalid paths, self-review and malformed journal state',t=>{
  const {root,put,issue,send,start,status,db,submit}=fixture(t)
  for (const changes of [{files:['.env']},{files:['.design-loop/reviews/other.json']},{files:['../outside']},
    {task:'../bad'},{roles:['engineering']},{kind:'build'},{kind:'storybook'},{cases:[{...plan.cases[0],forbidden:[]}]},
    {cases:[{...plan.cases[0],evidence:''}]},{create:['app/editor.ts']},{create:['../new.txt']},{protect:plan.files}]) {
      assert.equal(issue({...plan,...changes}).state,'blocked',JSON.stringify(changes))
  }
  start({create:['app/new.ts']})
  assert.equal(submit().state,'blocked')
  put('app/new.ts','new')
  const subjectDigest=db.snapshot([...plan.files,'app/new.ts']).digest
  assert.equal(submit({subjectDigest}).state,'reviewing')
  assert.equal(send('recover',{reason:'Collect new tests'}).state,'executing')
  put(approved,{action:'approve',by:'other'})
  assert.equal(status().state,'stale')
  const file=journal+'/0000000001/event.json'
  const record=db.json(file)
  record.record.state.stage='complete'
  put(file,record)
  assert.equal(status().state,'blocked')
  assert.equal(workflow(root).ok,false)
})

test('symlinked or hardlinked inputs, outputs and proof files are rejected',t=>{
  const {root,issue,put,db}=fixture(t)
  const external=mkdtempSync(join(tmpdir(),'dl-outside-'))
  t.after(()=>rmSync(external,{recursive:true,force:true}))
  symlinkSync(external,join(root,'.design-loop'),'dir')
  assert.equal(issue(plan).state,'blocked')
  assert.deepEqual(readdirSync(external),[])
  rmSync(join(root,'.design-loop'))
  linkSync(join(root,'app/editor.ts'),join(root,'linked'))
  assert.equal(issue(plan).state,'blocked')
  rmSync(join(root,'linked'))
  put('request.json',plan)
  linkSync(db.path('request.json'),join(root,'request-copy.json'))
  assert.equal(workflow(root,{input:'request.json',write:true}).state,'blocked')
})

test('an orphaned unrelated dispatch stays blocked in status without preventing a new init review',t=>{
  const {root,db,put}=fixture(t)
  const older={...plan,id:'prior-review',task:'old',kind:'audit',reviewers}
  const previous=coordinate(root,{plan:older,write:true})
  const fresh={...older,id:'new-init',task:'new-init',kind:'init'}
  rmSync(join(root,'.design-loop/dispatch/prior-review/manifest.json'))
  assert.equal(db.status().dispatch[0].state,'blocked')
  assert.equal(coordinate(root,{plan:fresh,write:true}).state,'pending')
  assert.equal(coordinate(root,{plan:{...older,id:'new-retry'}}).state,'blocked')
  put(previous.packets[1].packetPath,{...previous.packets[1],task:'new-init',kind:'init'})
  assert.equal(coordinate(root,{plan:{...fresh,id:'other'}}).state,'blocked')
  put(previous.packets[1].packetPath,'malformed')
  assert.equal(coordinate(root,{plan:{...fresh,id:'other'}}).state,'blocked')
})

test('all prior dispatches are checked even when a late failure follows 500 unrelated tasks',t=>{
  const {root,db,put}=fixture(t)
  for(let n=0;n<501;n++) {
    const id='earlier-'+n
    put('.design-loop/dispatch/'+id+'/manifest.json',{id,task:id,kind:'init',attempt:0,revision:'scope',roles:['engineering']})
  }
  const fresh={...plan,id:'new-init',task:'new-init',kind:'init',reviewers}
  assert.equal(coordinate(root,{plan:fresh}).state,'pending')
  const id='z-failed'
  const scope={...fresh,id,attempt:2}
  const failure=coordinate(root,{plan:scope,write:true})
  put('.design-loop/dispatch/'+id+'/failure.json',{id,task:scope.task,kind:'init',attempt:2,revision:failure.revision,
    assignments:failure.assignments.map(a=>({role:a.role,state:'fail'}))})
  assert.equal(coordinate(root,{plan:fresh}).state,'escalated')
  assert.equal(db.status().dispatch.length,502)
})

test('interrupted collection reuses prior receipts and retains exact role evidence',t=>{
  const {root,db,put,issue,send,submit,reply,status}=fixture(t)
  issue({...plan,kind:'audit'})
  send('start')
  put(proof,'Observed behavior')
  const row=submit()
  for(const packet of row.review!.packets) reply(packet)
  const latest=db.json(journal+'/0000000002/event.json')
  assert.equal(coordinate(root,{plan:latest.record.state.active,write:true}).state,'verified')
  const before=db.snapshot(['.design-loop/reviews/'+row.reviewId+'.json'])
  assert.equal(status().state,'reviewing')
  const collected=send('collect')
  assert.equal(collected.state,'complete')
  assert.deepEqual(db.snapshot(before.files),before)
})

test('an unsigned destructive event, a repeated event with changed payload, and unknown fields never mutate the task',t=>{
  const {root,db,issue,status,send}=fixture(t)
  assert.equal(issue({...plan,owner:{action:'approve'}}).state,'blocked')
  const first=issue(plan)
  assert.equal(send('start',{approval:'../approval.json'}).state,'blocked')
  assert.equal(send('submit',{command:'do not run'}).state,'blocked')
  assert.equal(workflow(root,{task,write:true}).state,'blocked')
  assert.equal(workflow(root,{task,input:'ignored'}).state,'blocked')
  assert.equal(status().head,first.head)
  assert.equal(db.has('.design-loop/dispatch'),false)
})
