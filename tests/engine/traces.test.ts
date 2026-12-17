import assert from 'node:assert/strict'
import {realpathSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {test,type TestContext} from 'node:test'
import {scanProduct} from '../../packages/core/index.js'
import {scan} from '../../packages/discovery/source.js'
import {traceWorkflows} from '../../packages/init/traces.js'

function inspect(t:TestContext,source:Record<string,string>,maxFiles=1) {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'dl-traces-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for (const [file,value] of Object.entries(source)) {
    mkdirSync(dirname(join(root,file)),{recursive:true})
    writeFileSync(join(root,file),value)
  }
  const batch=scan(root,{maxFiles})
  const snapshot=scanProduct(root,batch)
  return traceWorkflows(batch.files,snapshot)
}

test('single-file batches trace a named event through configured aliases, a barrel, shared UI and explicit tests',t=>{
  const sources={
    'apps/web/tsconfig.json':JSON.stringify({compilerOptions:{baseUrl:'.',paths:{'@app/*':['src/*'],'@ui/*':['../../packages/ui/src/*']}}}),
    'apps/web/src/pages/Booking.tsx':`import {save as commit} from '@app/operations'
import {Button as Action} from '@ui/Button'
export function Booking(){
  const [request,setRequest]=useState('')
  function submit(){return commit(request)}
  return <Action onClick={submit}>never-store-copy</Action>
}`,
    'packages/ui/src/Button.tsx':'export const Button = props => <button {...props}/>',
    'apps/web/src/operations/index.ts':"export {send as save} from './send'; export {other} from './unrelated'",
    'apps/web/src/operations/send.ts':`export function send(payload){
  return fetch('never-store-endpoint', {method:'PATCH',body:payload})
}`,
    'apps/web/src/operations/unrelated.ts':"export function other(){localStorage.setItem('never-store-private-key','value')}",
    'apps/web/tests/Booking.test.ts':"import {Booking} from '@app/pages/Booking'; it('never-store-title',()=>expect(Booking).toBeDefined())",
    'apps/web/src/operations/send.spec.ts':"import {send} from './send'; it('never-store-title',()=>expect(send).toBeDefined())",
    'apps/web/src/pages/Booking.stories.tsx':"import {Booking} from './Booking';export default {component:Booking};export const Default={}",
    'apps/web/src/pages/Unrelated.test.ts':"import type {Booking} from './Booking'; test('never-store-title',()=>{})"
  }
  const result=inspect(t,sources)
  assert.deepEqual(result,inspect(t,sources,200))
  assert.equal(result.verification,'not-run')
  assert.deepEqual(result.stats,{traces:1,withSharedComponents:1,withEvents:1,withWrites:1,withTests:1,withGaps:0})
  const [trace]=result.traces
  assert.deepEqual(trace.routes,['/Booking'])
  assert.deepEqual(trace.screens,['Booking'])
  assert.deepEqual(trace.events,[{file:trace.file,line:6,name:'onClick',handler:'submit'}])
  assert.deepEqual(trace.state,[{file:trace.file,line:4,name:'request'}])
  assert.deepEqual(trace.components,[{file:'packages/ui/src/Button.tsx',name:'Button',line:1,
    path:[trace.file,'packages/ui/src/Button.tsx'],relation:'direct',shared:true}])
  assert.deepEqual(trace.writes,[{file:'apps/web/src/operations/send.ts',line:2,kind:'HTTP PATCH',event:trace.events[0],
    relation:'transitive',path:[trace.file,'apps/web/src/operations/index.ts','apps/web/src/operations/send.ts']}])
  assert.deepEqual(trace.tests.map(item=>[item.file,item.match,item.line]),[
    ['apps/web/src/operations/send.spec.ts','write-import',1],['apps/web/tests/Booking.test.ts','screen-import',1]])
  assert.doesNotMatch(JSON.stringify(result),/never-store|unrelated\.ts/i)
})

test('nested renders retain static handler evidence while reads and uncalled functions stay out of writes',t=>{
  const result=inspect(t,{
    'src/features/booking/EditForm.tsx':`import {Toolbar} from '../../ui/Toolbar'; export function EditForm(){
      function unused(){localStorage.clear()}
      return <Toolbar/>
    }`,
    'src/ui/Toolbar.tsx':`import {Button} from './Button'; import {persist} from './persistence'
      export const Toolbar=()=> <Button onClick={()=>persist()}/>`,
    'src/ui/Button.tsx':'export const Button=props=><button {...props}/>',
    'src/ui/persistence.ts':`export function persist(){ window.localStorage.setItem('never-store-key','never-store-content') }
      export function abandoned(){ return fetch('/unused',{method:'POST'}) }`,
    'src/ui/persistence.test.ts':"import {persist} from './persistence'; it('never-store-title',()=>persist())",
    'src/features/account/Profile.tsx':`export const Profile=()=> <button onClick={()=>fetch('/read')}/>`,
    'src/features/alerts/Alerts.tsx':`export const Alerts=()=> <button onClick={()=>fetch('/unknown',{method:'POST',...props})}/>`,
    'src/features/shadow/Entry.tsx':"function fetch(){}; export const Entry=()=> <button onClick={()=>fetch('/local',{method:'PUT'})}/>"
  })
  const edit=result.traces.find(t=>t.file.endsWith('EditForm.tsx'))!
  assert.deepEqual(edit.routes,[])
  assert.deepEqual(edit.components.map(c=>[c.name,c.relation]),[['Toolbar','direct'],['Button','transitive']])
  assert.deepEqual(edit.writes.map(w=>w.kind),['localStorage.setItem'])
  assert.equal(edit.events[0].file,'src/ui/Toolbar.tsx')
  assert.equal(edit.tests[0].match,'write-import')
  assert.ok(edit.gaps.some(g=>g.includes('screen test')))
  assert.equal(result.stats.withWrites,1)
  assert.equal(result.traces.length,4)
  assert.doesNotMatch(JSON.stringify(result),/never-store/)
})

test('cycles terminate, a unique literal route can link to a browser test and ambiguous visits stay unlinked',t=>{
  const result=inspect(t,{
    'src/pages/sale.tsx':"import run from '../save'; export function Sale(){return <button onClick={run}/>}",
    'src/save.ts':"import {reset} from './reset'; export default function run(){reset()}",
    'src/reset.ts':"import run from './save'; import api from 'axios'; export function reset(){run(); api.post('/never-store')}",
    'src/routes/Admin.tsx':"export const Admin=()=> <Route path='/other' element={<p/>}/>",
    'src/routes/Other.tsx':"export const Other=()=> <Route path='/other' element={<p/>}/>",
    'e2e/Browser.spec.ts':`test('never-store-test',async()=>{ await page.goto('/sale');await page.goto('/other') })`,
    'src/pages/Unsupported.vue':'<template><h1>never-store-copy</h1></template>',
    'src/pages/Bad.tsx':'export const Broken=()=> <'
  })
  const sale=result.traces.find(t=>t.file.endsWith('/sale.tsx'))!
  assert.equal(sale.tests.length,1)
  assert.equal(sale.tests[0].match,'route-visit')
  assert.equal(sale.writes.length,1)
  assert.equal(sale.writes[0].kind,'HTTP POST')
  assert.equal(result.stats.withTests,1)
  assert.ok(result.traces.find(t=>t.file.endsWith('.vue'))?.gaps.length)
  assert.ok(result.limits.some(l=>l.includes('script bodies')))
  assert.doesNotMatch(JSON.stringify(result),/never-store/)
})

test('independent screens do not inherit unrelated handler or test associations',t=>{
  const result=inspect(t,{
    'src/Order.tsx':"export const Order=()=> <button onClick={()=>sessionStorage.removeItem('ignored')}/>",
    'src/Order.test.ts':"it('nothing',()=>true)",
    'src/Order.stories.tsx':"import {Order} from './Order'; export default {component:Order}",
    'src/__fixtures__/Fake.tsx':"export const Fake=()=> <button onClick={()=>sessionStorage.clear()}/>",
    'src/Other.tsx':"import type {Order} from './Order'; export function Other(){return <article/>}"
  })
  const [order,other]=result.traces
  assert.equal(result.traces.length,2)
  assert.equal(result.stats.withTests,0)
  assert.equal(order.writes[0].relation,'local')
  assert.equal(other.writes.length,0)
})

test('a Next app page traces native form bindings inside an imported feature across batches',t=>{
  const page='apps/web/src/app/calendar/page.tsx', form='apps/web/src/features/calendar/ScheduleForm.tsx'
  const actions='apps/web/src/features/calendar/actions.ts'
  const result=inspect(t,{
    'apps/web/tsconfig.json':JSON.stringify({compilerOptions:{paths:{'@/*':['./src/*']}}}),
    [page]:"import ScheduleForm from '@/features/calendar/ScheduleForm'; export default function Calendar(){return <ScheduleForm/>}",
    [form]:`'use client'
import {bookSlot as book} from './actions'
import {Button} from '@/ui/Button'
export default function ScheduleForm(){
  function checkInput(){return true}
  return <form onSubmit={checkInput} action={book}><Button type="submit"/></form>
}`,
    [actions]:`'use server'
export async function bookSlot(data:FormData){return fetch('never-store-url',{method:'POST',body:data})}`,
    'apps/web/src/ui/Button.tsx':'export function Button(props){return <button {...props}/>}',
    'apps/web/e2e/calendar.spec.ts':"test('never-store-title',async({page})=>{await page.goto('/calendar')})",
    'apps/other/e2e/calendar.spec.ts':"test('never-store-title',async({page})=>{await page.goto('/calendar')})"
  })
  const route=result.traces.find(trace=>trace.file===page)!
  assert.deepEqual(route.routes,['/calendar'])
  assert.deepEqual(route.events,[{file:form,line:6,name:'onSubmit',handler:'checkInput'},{file:form,line:6,name:'action',handler:'book'}])
  assert.deepEqual(route.components.map(c=>[c.name,c.relation,c.shared]),[['ScheduleForm','direct',false],['Button','transitive',true]])
  assert.deepEqual(route.writes,[{file:actions,line:2,kind:'HTTP POST',event:route.events[1],relation:'transitive',path:[page,form,actions]}])
  assert.deepEqual(route.tests.map(t=>t.file),['apps/web/e2e/calendar.spec.ts'])
  assert.deepEqual(route.gaps,[])
  assert.doesNotMatch(JSON.stringify(result),/never-store/)
})

test('shadowed callbacks and action props on custom components are not links to imported writes',t=>{
  const result=inspect(t,{
    'src/Calendar.tsx':`import {book} from './actions'
      export const Calendar=({book})=> <Widget action={book} onClick={book}/>`,
    'src/actions.ts':"export function book(){sessionStorage.clear()}"
  })
  assert.deepEqual(result.traces[0].events,[{file:'src/Calendar.tsx',line:2,name:'onClick',handler:'book'}])
  assert.deepEqual(result.traces[0].writes,[])
})

test('Tauri invokes through a dynamic forwarding wrapper remain separate from writes and from unreachable sites',t=>{
  const file='src/platform.ts', page='src/pages/settings.tsx'
  const result=inspect(t,{
    [file]:`async function forward<T>(payload:object, cmd:string){
      const {invoke: send}=await import('@tauri-apps/api/core')
      return send<T>(cmd,payload)
    }
    export const apply = () => forward({value:'never-store-content'}, 'apply_layout')
    export function detached(){ return forward({},'read_layout') }
    forward({},'check_layout')`,
    [page]:`import * as layout from '../platform'
      export function Settings(){
        const commit = React.useCallback(async()=>{await layout.apply()},[])
        return <button onClick={commit}/>
      }`
  })
  assert.deepEqual(result.nativeCalls,[{file,line:5,command:'apply_layout'},{file,line:6,command:'read_layout'},{file,line:7,command:'check_layout'}])
  const [trace]=result.traces
  assert.deepEqual(trace.nativeCalls,[{file,line:5,command:'apply_layout',event:trace.events[0],relation:'direct',path:[page,file]}])
  assert.equal(result.stats.withWrites,0)
  assert.doesNotMatch(JSON.stringify(result),/never-store/)
})

test('Tauri requires a bound invoke and a literal identifier, excludes examples and limits inline names to single calls',t=>{
  const file='src/Panel.tsx'
  const result=inspect(t,{
    [file]:`import {invoke as run} from '@tauri-apps/api/core'
      import {invoke} from 'another-library'
      function read(){return run('read_config',{payload:'never-store'})}
      function wrong(run){run('shadowed')}
      function shadow(){const run=()=>{};run('also_shadowed')}
      invoke('unrelated');run(variable);run('../never-store');run('ghp_neverstore')
      export function Panel(){return <>
        <button onClick={()=>read()}/>
        <button onClick={async()=>{await read()}}/>
        <button onClick={()=>{log();read()}}/>
        <button onClick={()=>actions.read()}/>
      </>}`,
    'src/Panel.test.ts':"import {invoke} from '@tauri-apps/api/core'; invoke('fake_test')",
    'src/Panel.stories.ts':"import {invoke} from '@tauri-apps/api/core'; invoke('fake_story')"
  })
  assert.deepEqual(result.nativeCalls,[{file,line:3,command:'read_config'}])
  assert.deepEqual(result.traces[0].events.map(e=>e.inlineCall),['read','read',undefined,undefined])
  assert.equal(result.traces[0].nativeCalls.length,3)
  assert.equal(result.stats.withWrites,0)
  assert.doesNotMatch(JSON.stringify(result),/never-store|neverstore/)
})

test('a local factory binds only its returned handler, including an immediately invoked async closure',t=>{
  const file='src/features/calendar/HoursEditor.tsx', platform='src/platform.ts'
  const result=inspect(t,{
    'tsconfig.json':JSON.stringify({compilerOptions:{paths:{'@/*':['./src/*']}}}),
    [file]:`import {apply} from '@/platform'
      export function HoursEditor({row}){
        const bindCell = (key:string) => (value:string) => {
          void (async () => { await apply(key, value) })()
          schedule(() => localStorage.clear())
        }
        return <TimeInput onChange={bindCell(row.key)}/>
      }`,
    [platform]:`async function bridge(command:string,data:unknown){
        const {invoke}=await import('@tauri-apps/api/core')
        return invoke(command,data)
      }
      export function apply(key:string,value:string){return bridge('apply_hours',{key,value})}`
  })
  const [trace]=result.traces
  const event={file,line:7,name:'onChange',handler:'bindCell',factory:true}
  assert.deepEqual(trace.events,[event])
  assert.deepEqual(trace.nativeCalls,[{file:platform,line:5,command:'apply_hours',event,relation:'direct',path:[file,platform]}])
  assert.deepEqual(trace.writes,[])
})

test('factory lookups skip eager calls, uncalled closures, shadowed and out-of-scope functions',t=>{
  const file='src/pages/grid.tsx'
  const result=inspect(t,{
    [file]:`function setCell(key){return () => sessionStorage.clear()}
      function eager(){return localStorage.clear()}
      function helper(){const hidden = key => () => localStorage.clear()}
      function shadowed(){const duplicate = key => () => localStorage.clear()}
      export function Grid({duplicate}){return <>
        <Input onChange={setCell(localStorage.clear())}/>
        <Input onChange={eager()}/>
        <Input onChange={hidden()}/>
        <Input onChange={duplicate()}/>
        <Input onChange={setCell}/>
        <Input onChange={()=>setCell('never-store')}/>
      </>}`
  })
  const [trace]=result.traces
  assert.deepEqual(trace.events.map(e=>e.line),[6,10,11])
  assert.deepEqual(trace.writes.map(w=>[w.event.line,w.kind]),[[6,'sessionStorage.clear']])
  assert.doesNotMatch(JSON.stringify(result),/never-store/)
})
