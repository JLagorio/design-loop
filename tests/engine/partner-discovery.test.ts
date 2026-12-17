import assert from 'node:assert/strict'
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname, join} from 'node:path'
import {test, type TestContext} from 'node:test'
import {initialize} from '../../packages/init/index.js'
import {discover, strategyFor} from '../../packages/partner/discovery.js'
import type {Entry} from '../../packages/partner/types.js'

async function inspect(t:TestContext, files:Record<string,string>={}) {
  const root=mkdtempSync(join(tmpdir(),'dl-discovery-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for (const [file,content] of Object.entries(files)) {
    mkdirSync(dirname(join(root,file)),{recursive:true})
    writeFileSync(join(root,file),content)
  }
  return initialize(root,true)
}

function answer(question:string, text:string, source:'owner'|'research'|'assumption'='owner', current=true):Entry {
  return {id:question+'-'+source,revision:current?'new':'old',current,
    event:{kind:'answer',question,answer:text,source,evidence:[{file:'task.test.ts',line:2}]}}
}

test('asks about connected areas and a separate potential loss, with falsifiable research and exact local evidence',async t=>{
  const data=await inspect(t,{
    'src/pages/Receive.tsx':"import {complete} from '../api'\nexport function Receive(){return <input onBlur={complete}/>}",
    'src/pages/Dispatch.tsx':"import {complete} from '../api'\nexport function Dispatch(){return <button onClick={complete}>never-store</button>}",
    'src/api.ts':"export function complete(){return fetch('/never-store',{method:'POST'})}",
    'src/pages/Archive.tsx':"export function Archive(){return <button onClick={()=>fetch('/never-store',{method:'DELETE'})}/>}"
  })
  const result=discover(data,[])
  assert.deepEqual(result,discover(data,[]))
  const {questions,hypotheses}=result
  assert.ok(questions.every((q,i)=>q.why && (!i || q.priority<=questions[i-1].priority)))
  assert.deepEqual(questions.slice(0,4).map(q=>q.id).sort(),['actor','constraints','job','outcome'])
  assert.match(questions[0].prompt,/Dispatch.*Receive|Receive.*Dispatch/)
  assert.ok(questions.find(q=>q.id==='constraints')!.evidence.some(s=>s.file.endsWith('Archive.tsx')))
  assert.doesNotMatch(JSON.stringify(result),/never-store/)
  assert.ok(hypotheses.every(h=>h.validation && h.falsifier && h.metric && h.answer.status==='open'))
  const comparison=hypotheses.find(h=>h.evidence.some(s=>s.file==='src/api.ts'))!
  assert.deepEqual(comparison.evidence.sort((a,b)=>a.file.localeCompare(b.file)),[
    {file:'src/api.ts',line:1},{file:'src/pages/Dispatch.tsx',line:2},{file:'src/pages/Receive.tsx',line:2}
  ])
  const entries=[answer('actor','night shift dispatchers'),answer(comparison.id,'Callers need a receipt','research')]
  const next=discover(data,entries)
  assert.ok(!next.questions.some(q=>q.id==='actor' || q.id===comparison.id))
  assert.match(next.questions.find(q=>q.id==='job')!.prompt,/night shift dispatchers/)
  assert.equal(next.hypotheses.find(h=>h.id===comparison.id)!.answer.status,'recorded')
})

test('strategy keeps assumptions provisional, surfaces disagreement and reopens stale answers',async t=>{
  const data=await inspect(t)
  const entries=[
    answer('job','schedule delivery','assumption'),
    answer('actor','first time caller','owner',false),
    answer('outcome','booking confirmed'),answer('outcome','package arrives','research')
  ]
  const {questions,strategy}=discover(data,entries)
  assert.equal(strategy.job.status,'assumption')
  assert.equal(strategy.actor.status,'stale')
  assert.equal(strategy.actor.value,undefined)
  assert.equal(strategy.outcome.status,'conflict')
  assert.equal(strategy.outcome.value,undefined)
  assert.equal(questions[0].id,'outcome')
  assert.match(questions.find(q=>q.id==='job')!.prompt,/schedule delivery/)
  assert.match(questions.find(q=>q.id==='actor')!.why,/changed|earlier|stale/i)
  const renewed=strategyFor([...entries,answer('job','receive stock'),answer('actor','warehouse staff')])
  assert.equal(renewed.actor.value,'warehouse staff')
  assert.equal(renewed.job.value,'receive stock')
  assert.equal(renewed.job.answers.length,2)
  assert.equal(strategyFor([answer('job','Find orders'),answer('job',' find   ORDERS ','research')]).job.status,'recorded')
})

test('no imported event inflation or invented evidence on a blank product',async t=>{
  const data=await inspect(t,{
    'src/App.tsx':"import {Checkout} from './pages/Checkout'; export function App(){return <Checkout/>}",
    'src/pages/Checkout.tsx':"export function Checkout(){return <form onSubmit={()=>localStorage.clear()}/>}"
  })
  const result=discover(data,[])
  assert.ok(!result.hypotheses.some(h=>h.evidence.some(s=>s.file==='src/App.tsx')))
  const blank=discover(await inspect(t),[])
  assert.ok(blank.questions.length>0 && blank.questions.every(q=>!q.evidence.length))
  const complete=discover(await inspect(t),blank.questions.map(q=>answer(q.id,'Manual intake')))
  assert.deepEqual(complete.questions,[])
})
