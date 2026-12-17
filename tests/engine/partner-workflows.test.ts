import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {test,type TestContext} from 'node:test'
import {initialize} from '../../packages/init/index.js'
import {analyze} from '../../packages/partner/workflows.js'
import type {Entry} from '../../packages/partner/types.js'

async function inspect(t:TestContext,files:Record<string,string>) {
  const root=mkdtempSync(join(tmpdir(),'dl-workflows-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for (const [name,content] of Object.entries(files)) {
    mkdirSync(dirname(join(root,name)),{recursive:true})
    writeFileSync(join(root,name),content)
  }
  return initialize(root,true)
}

function answer(question:string,answer:string,source:'owner'|'research'|'assumption'='owner',current=true):Entry {
  return {id:question+source,current,revision:'a',event:{kind:'answer',question,answer,source,
    evidence:source==='research'?[{file:'study.md',line:4}]:[]}}
}

test('compares actual write sites across origins and ignores nested copies and unrelated writes of the same kind',async t=>{
  const files={
    'src/App.tsx':"import {Shelf} from './Shelf'; import {Picker} from './Picker'; export function App(){return <><Shelf/><Picker/></>}",
    'src/Shelf.tsx':"import {reserve} from './actions'\nexport function Shelf(){return <form onSubmit={reserve}/>}",
    'src/Picker.tsx':"import {reserve} from './actions'\nexport function Picker(){return <button onClick={reserve}>never-store</button>}",
    'src/actions.ts':"export function reserve(){return fetch('/never-store',{method:'POST'})}",
    'src/Profile.tsx':"export function Profile(){return <button onClick={()=>fetch('/other',{method:'POST'})}/>}"
  }
  const data=await inspect(t,files)
  const items=analyze(data,[])
  assert.equal(items.length,2)
  assert.deepEqual(items[0].evidence,[
    {file:'src/Picker.tsx',line:2},{file:'src/Shelf.tsx',line:2},{file:'src/actions.ts',line:1}
  ])
  assert.match(items[0].reason,/2 source modules/)
  assert.doesNotMatch(JSON.stringify(items),/never-store|App\.tsx/)
  assert.ok(items[1].traits.includes('recovery'))
  const shifted=await inspect(t,Object.fromEntries(Object.entries(files).map(([name,text])=>[name,'\n'+text])))
  assert.deepEqual(analyze(shifted,[]).map(o=>o.id),items.map(o=>o.id))
  data.workflow.traces.reverse()
  assert.deepEqual(analyze(data,[]),items)
})

test('separates a scope discrepancy from implicit timing and shared incidental reads',async t=>{
  const data=await inspect(t,{
    'api.ts':`import {invoke} from '@tauri-apps/api/core'
export function inspect(){return invoke('read_asset')}
export function title(){return invoke('set_asset_title')}
export function rename(){return invoke('rename_asset')}
export function publish(){return invoke('save_asset')}
export function create(){return invoke('create_folder')}`,
    'Browser.tsx':`import {title,rename,inspect,publish,create} from './api'
export function Browser(){
  function update(){inspect();title();rename()}
  return <><button onClick={update}/><button onClick={publish}/><div onKeyDown={create}/></>
}`,
    'Inspector.tsx':`import {title,rename,inspect,publish,create} from './api'
export function Inspector(){
  const [failed,setFailed]=useState(false)
  return <><input onBlur={title}/><input onChange={publish}/><button onClick={rename}/>
    <div onKeyDown={create}/><button onClick={inspect}/></>
}`
  })
  assert.equal(data.workflow.stats.withWrites,0)
  const items=analyze(data,[])
  assert.deepEqual(items.map(i=>i.workflow),['Set asset title','Save asset'])
  assert.equal(items[0].related,'Rename asset')
  assert.match(items[0].reason,/set_asset_title.*rename_asset.*separate/)
  assert.match(items[0].metric,/correct predictions/)
  assert.match(items[1].reason,/onClick.*onChange.*failed/)
  assert.doesNotMatch(JSON.stringify(items),/read_asset|create_folder|HTTP|confirmed write/)
  const ranked=analyze(data,[answer('job','Save assets after interruptions')])
  assert.equal(ranked[0].workflow,'Save asset')
  assert.match(ranked[0].reason,/job \(save asset\)/)
})

test('prioritizes current strategy and keeps conflicting, stale and unconfirmed answers out of scoring',async t=>{
  const data=await inspect(t,{
    'Invoices.tsx':"export function Invoices(){return <button onClick={()=>fetch('/x',{method:'DELETE'})}/>}",
    'Locator.tsx':"export function Locator(){return <div onClick={locate}/>}"
  })
  const initial=analyze(data,[])
  assert.deepEqual(initial.map(i=>i.traits[0]),['confirmation','accessibility'])
  const owner=answer('actor','Keyboard-only users')
  const guided=analyze(data,[owner])
  assert.equal(guided[0].id,initial[1].id)
  assert.match(guided[0].reason,/recorded actor/)
  assert.equal(guided[1].score,initial[0].score)
  for (const entries of [
    [answer('actor','Keyboard-only users','owner',false)],
    [answer('actor','Keyboard-only users','assumption')],
    [owner,answer('actor','Touch users','research')],
    [answer('job','Compare warehouse costs')]
  ]) assert.deepEqual(analyze(data,entries),initial)
  const targeted=analyze(data,[answer('job','Use locator'),answer('constraints','Keyboard navigation','research')])
  assert.ok(targeted[0].score>guided[0].score)
  assert.ok(targeted.every(item=>item.score<=100 && item.score>=0))
})

test('navigation and cognitive load use distinct local choices, state and routes, with falsifiable outcomes',async t=>{
  const data=await inspect(t,{
    'Routes.tsx':`export function Routes(){return <><Route path="/orders"/><Route path="/payments"/></>}`,
    'Search.tsx':`export function Search(){
      const [query,setQuery]=useState('')
      return <><input onChange={setQuery}/><button onClick={openPath}/></>
    }`,
    'Grid.tsx':`export function Grid(){
      const [draft,setDraft]=useState('')
      const [active,setActive]=useState(1)
      const [editing,setEditing]=useState(false)
      return <GridBody onCreate={createRow} onDuplicate={duplicateRow} onRename={renameRow}
        onSort={sortRows} onSelect={selectRow} onAdd={addCell}/>
    }`,
    'Repeated.tsx':`export function Repeated(){
      const [draft,setDraft]=useState('')
      const [active,setActive]=useState(1)
      const [editing,setEditing]=useState(false)
      return <>${'<button onClick={createRow}/>'.repeat(30)}</>
    }`
  })
  const items=analyze(data,[])
  assert.equal(items.length,3)
  assert.match(items.find(i=>i.workflow.includes('Routes'))!.reason,/2 route declarations/)
  assert.match(items.find(i=>i.workflow.includes('Search'))!.reason,/query.*openPath/)
  assert.match(items.find(i=>i.workflow.includes('Grid'))!.reason,/distinct action verbs/)
  assert.equal(new Set(items.map(i=>i.id)).size,items.length)
  assert.ok(items.every((i,k)=>i.evidence.length && i.hypothesis && /without|no increase/.test(i.metric) &&
    (!k || items[k-1].score>=i.score)))
})

test('a read-only surface, a blank checkout and absent trace coverage do not invent jobs',async t=>{
  const data=await inspect(t,{'Info.tsx':'export function Info(){return <p>Information</p>}'})
  assert.deepEqual(analyze(data,[]),[])
  assert.deepEqual(analyze({...data,workflow:undefined},[]),[])
  assert.deepEqual(analyze(await inspect(t,{}),[]),[])
})

test('prioritizes a destructive action near a plausible alternative and distinguishes existing safeguard cues',async t=>{
  const data=await inspect(t,{
    'src/adapters.ts':`import {invoke} from '@tauri-apps/api/core'
export function discard(){return invoke('discard_buffer')}`,
    'src/Editor.tsx':`import {discard} from './adapters'
export function Editor(){
  return <><button onClick={openBuffer}/>
    <button onClick={discard}/></>
}`,
    'src/Guarded.tsx':`export function Guarded(){
      const [confirming,setConfirming]=useState(false)
      return <><button onClick={openCustomer}/>
        <button onClick={()=>fetch('/x',{method:'DELETE'})}/></>
    }`,
    'src-tauri/src/commands.rs':'#[tauri::command]\npub fn discard_buffer() {}'
  })
  const items=analyze(data,[])
  assert.equal(items.length,2)
  assert.match(items[0].title,/Discard buffer.*Open buffer/)
  assert.ok(items[0].score>items[1].score)
  assert.deepEqual(items[0].evidence.map(s=>s.file),[
    'src/Editor.tsx','src/adapters.ts','src-tauri/src/commands.rs','src/Editor.tsx'
  ])
  assert.match(items[1].reason,/confirming/)
})

test('asks about partial completion only with evidence of multiple operations and distinct triggers',async t=>{
  const data=await inspect(t,{
    'files.ts':`import {invoke} from '@tauri-apps/api/core'
export function save(){return invoke('save_profile')}
export function permissions(){return invoke('update_permissions')}`,
    'Inline.tsx':`import {save} from './files'
export function Inline(){
  const [failed,setFailed]=useState(false)
  return <input onChange={save}/>
}`,
    'Manager.tsx':`import {save,permissions} from './files'
export function Manager(){
  function apply(){save();permissions()}
  return <button onClick={apply}/>
}`
  })
  const [lead]=analyze(data,[])
  assert.equal(lead.workflow,'Save profile')
  assert.equal(lead.related,'Update permissions')
  assert.match(lead.title,/partial/)
  assert.match(lead.reason,/update_permissions.*whether partial completion is possible/)
  assert.ok(lead.evidence.some(s=>s.file==='files.ts' && s.line===3))
  assert.equal(lead.traits[0],'recovery')
})
