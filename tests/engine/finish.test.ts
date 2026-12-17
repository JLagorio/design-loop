import assert from 'node:assert/strict'
import {existsSync,linkSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {test,type TestContext} from 'node:test'
import {Records} from '../../skills/design-loop/scripts/records.mjs'
import {partner} from '../../packages/partner/index.js'
import type {Event} from '../../packages/partner/types.js'
import {finish} from '../../packages/init/finish.js'
import {dispatchInit,initialize} from '../../packages/init/index.js'
import {surveyStatus} from '../../packages/init/survey.js'

async function app(t:TestContext) {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'finish-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const file=(name:string)=>join(root,name)
  function put(name:string,content:string) {
    mkdirSync(dirname(file(name)),{recursive:true})
    writeFileSync(file(name),content)
  }
  const src='apps/console/src/Librarian.tsx'
  put(src,'export function Librarian(){ return <button onClick={()=>save()}>Reserve</button> }')
  put('tests/Librarian.test.ts','test("reserve",()=>reserve())')
  await assert.rejects(finish(root,{write:true}),/missing/)
  assert.ok(!existsSync(file('.design-loop')))
  const run=await initialize(root)
  const survey=await surveyStatus(root)
  const area=survey.areas[0]
  assert.equal(survey.counts.total,1)
  const text=['## Area '+area.key,'- Baseline '+run.digest,'- State source-checked',
    '- Task Reserve the library copy & confirm it',
    '- Behavior The reserve button calls save on activation.',
    '- Consequence The borrower can start the hold from this view.',
    '- Risk A repeated click might submit a second request.',
    '- Source `'+src+':1`','- Test `tests/Librarian.test.ts:1` The fixture requests one hold.'].join('\n')+'\n'
  return {file,src,root,text,area,put,run}
}
test('finish only projects current survey details and keeps source work separate from review',async t=>{
  const {root,file,text,area,put,src,run}=await app(t)
  const pending=await finish(root)
  assert.equal(pending.investigation,'partial')
  assert.equal(pending.report,null)
  const empty=await finish(root,{write:true})
  assert.equal(empty.review.state,'pending')
  put(area.path,text)
  const result=await finish(root,{write:true})
  assert.equal(result.investigation,'complete')
  assert.equal(result.ok,false)
  assert.equal(result.survey['source-checked'],1)
  assert.notEqual(result.report,empty.report)
  const html=readFileSync(file(result.report!),'utf8')
  assert.match(html,/Reserve the library copy &amp; confirm it/)
  assert.match(html,/The fixture requests one hold/)
  assert.ok(html.includes(src+':1'))
  assert.equal((await finish(root,{write:true})).written,false)
  assert.ok(existsSync(file(empty.report!)))
  const traces=run.workflow.traces.filter(t=>t.file===src)
  for (const trace of traces) assert.equal(trace.area,area.id)
  assert.ok(!JSON.stringify(await surveyStatus(root)).includes('The reserve button'))
  put(area.path,text.replace(src+':1',src+':9'))
  const invalid=await finish(root,{write:true})
  assert.equal(invalid.survey.invalid,1)
  assert.doesNotMatch(readFileSync(file(invalid.report!),'utf8'),/Reserve the library copy/)
  put(src,'export const changed=true')
  await assert.rejects(finish(root,{write:true}),/stale/)
})
test('a report path cannot overwrite owner edits or use a linked destination',async t=>{
  const {root,file,put}=await app(t)
  const {report}=await finish(root,{write:true})
  put(report!,'personal annotations')
  await assert.rejects(finish(root,{write:true}),/differs/)
  assert.equal(readFileSync(file(report!),'utf8'),'personal annotations')
  rmSync(file(report!))
  put('.design-loop/mine.md','private notes')
  for (const link of [linkSync,symlinkSync]) {
    link(file('.design-loop/mine.md'),file(report!))
    await assert.rejects(finish(root,{write:true}))
    rmSync(file(report!))
  }
  assert.equal(readFileSync(file('.design-loop/mine.md'),'utf8'),'private notes')
  put('.design-loop/audits/baseline.json','{}')
  await assert.rejects(finish(root,{write:true}),/damaged/)
})
test('only two completed current assignments can verify the sample, even with a receipt present',async t=>{
  const {root,text,area,put}=await app(t)
  put(area.path,text)
  const dispatch=()=>dispatchInit(root,'builder','maintainer','designer')
  const run=await dispatch()
  const db=new Records(root)
  assert.equal(run.packets.length,2)
  const prepared=await finish(root)
  assert.equal(prepared.review.state,'pending')
  assert.deepEqual(prepared.review.roles.map(r=>r.state),['pending','pending'])
  for (const p of run.packets) {
    assert.equal((await finish(root)).ok,false)
    const path=p.evidenceDir+'/observations.txt'
    put(path,'Synthetic walk-through by '+p.reviewer)
    const checks=p.cases.map(c=>({case:c.id,result:'pass',observed:'Fixture check for '+c.id,evidence:path}))
    put(p.resultPath,JSON.stringify({id:p.id,reviewer:p.reviewer,revision:p.revision,subjectDigest:p.subject.digest,
      role:p.role,at:new Date().toISOString(),method:'Independent fixture rehearsal',checks,evidence:db.snapshot([path]),verdict:'pass'}))
  }
  const collected=await finish(root)
  assert.equal(collected.ok,false)
  assert.equal(collected.review.state,'pending')
  assert.deepEqual(collected.review.roles.map(r=>r.state),['pass','pass'])
  assert.ok((await dispatch()).ok)
  const summary=await finish(root)
  assert.equal(summary.review.state,'verified')
  assert.equal(summary.partner.review.complete,false)
  assert.equal(summary.ok,false,'the sample alone cannot certify product judgment')
  assert.equal(summary.runtime,'not-assessed')
  // With both gates satisfied, the integrated strict check must also be reachable.
  const input='.design-loop/test-response.json'
  let head:string|null=null
  async function record(event:Event) {
    put(input,JSON.stringify({revision:summary.digest,head,event}))
    const result=await partner(root,{input,write:true})
    assert.ok('head' in result)
    head=result.head
    return result
  }
  for(const [question,answer] of Object.entries({actor:'Borrower',job:'Reserve a book',outcome:'One active hold',constraints:'Allow cancellation'}))
    await record({kind:'answer',question,answer,source:'owner',evidence:[]})
  const evidence=[{file:'apps/console/src/Librarian.tsx',line:1}]
  const plan=await record({kind:'proposal',evidence,item:{title:'Reserve in place',workflow:'Reserve copy',score:95,
    reason:'Avoid repeated holds',hypothesis:'Clear status reduces retries',metric:'Duplicate holds',traits:['context'],
    options:['inline','form','drawer','sheet'].map(id=>({id,title:'Review in '+id,benefits:['context'],costs:['speed'],
      risk:'Missed hold status',steps:['Choose copy','Check status']}))}})
  for (const {role} of plan.review.assignments)
    await record({kind:'review',subject:plan.review.subject,role,reviewer:'separate-'+role,verdict:'pass',
      critique:'Synthetic review of '+role,counterexample:'Synthetic exception for '+role,evidence})
  assert.equal((await finish(root,{write:true})).ok,true)
  put(run.packets[0].resultPath,'{}')
  const changed=await finish(root)
  assert.equal(changed.ok,false)
  assert.equal(changed.review.state,'blocked')
})

test('a shared change reaches a route-visit test and keeps the production area ID',async t=>{
  const root=realpathSync(mkdtempSync(join(tmpdir(),'route-impact-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const screen='src/app/settings/page.tsx',widget='src/ui/Button.tsx',spec='tests/settings.e2e.ts'
  const put=(name:string,value:string)=>{
    mkdirSync(dirname(join(root,name)),{recursive:true})
    writeFileSync(join(root,name),value)
  }
  put(screen,"import {Button} from '../../ui/Button'; export default function Settings(){return <Button onClick={()=>save()} />}")
  put(widget,'export const Button=props=><button {...props} />')
  put(spec,"test('settings',async({page})=>{await page.goto('/settings')})")
  await initialize(root)
  put(widget,'export const Button=props=><button type="button" {...props} />')
  const run=await initialize(root)
  assert.ok(run.delta.affected.includes(screen))
  assert.ok(run.delta.tests.includes(spec))
  const area=JSON.parse(readFileSync(join(root,'.design-loop/audits/coverage.json'),'utf8')).included
    .find((item:{file:string})=>item.file===screen).area
  assert.equal(run.workflow.traces.find(t=>t.file===screen)?.area,area)
})

test('an independent failure remains visible beside the other pending assignment',async t=>{
  const {root,text,area,put}=await app(t)
  put(area.path,text)
  const dispatch=()=>dispatchInit(root,'creator','first','second')
  const [p]=(await dispatch()).packets
  const file=p.evidenceDir+'/failure.txt'
  put(file,'The fixture could not restore focus')
  const checks=p.cases.map(c=>({case:c.id,result:'fail',observed:'Failed '+c.id,evidence:file}))
  put(p.resultPath,JSON.stringify({id:p.id,reviewer:p.reviewer,revision:p.revision,subjectDigest:p.subject.digest,
    role:p.role,at:new Date().toISOString(),method:'Synthetic recheck',checks,evidence:new Records(root).snapshot([file]),verdict:'fail'}))
  assert.equal((await dispatch()).state,'rework')
  const report=await finish(root,{write:true})
  assert.equal(report.ok,false)
  assert.equal(report.review.state,'blocked')
  assert.equal(report.review.roles.find(r=>r.role===p.role)?.state,'fail')
  assert.equal(report.review.roles.find(r=>r.role!==p.role)?.state,'pending')
})

test('a style or JSX file does not conceal unsupported production code in a checked area',async t=>{
  for (const [name,text] of [['View.vue','<template><input /></template>'],['Broken.tsx','export const x = <button']]) {
    const root=realpathSync(mkdtempSync(join(tmpdir(),'mixed-survey-')))
    t.after(()=>rmSync(root,{recursive:true,force:true}))
    mkdirSync(join(root,'src/features/books'),{recursive:true})
    writeFileSync(join(root,'src/features/books',name),text)
    writeFileSync(join(root,'src/features/books/List.tsx'),'export const List=()=> <button>Borrow</button>')
    writeFileSync(join(root,'src/features/books/List.css'),'button {color: blue}')
    const run=await initialize(root)
    const survey=await surveyStatus(root)
    assert.equal(survey.counts.total,1)
    const [{key,path}]=survey.areas
    writeFileSync(join(root,path),['## Area '+key,'- Baseline '+run.digest,'- State source-checked',
      '- Task Select a book for checkout','- Behavior The list renders a borrow button',
      '- Consequence A patron has a starting point for checkout','- Risk The local button has no handler',
      '- Source `src/features/books/List.tsx:1`','- Gap No test verifies borrowing'].join('\n'))
    const result=await finish(root)
    assert.equal(result.survey['source-checked'],1)
    assert.equal(result.investigation,'partial')
    assert.match(result.gaps.join(' '),/production file requires manual/)
  }
})
