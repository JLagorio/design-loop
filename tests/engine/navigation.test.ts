import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {test,type TestContext} from 'node:test'
import {scanProduct} from '../../packages/core/index.js'
import {scan} from '../../packages/discovery/source.js'
import {initialize} from '../../packages/init/index.js'
import {routeEntries,stateNavigation} from '../../packages/init/navigation.js'

function setup(t:TestContext,entries:Record<string,string>) {
  const root=mkdtempSync(join(tmpdir(),'dl-navigation-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for (const [file,body] of Object.entries(entries)) {
    mkdirSync(dirname(join(root,file)),{recursive:true})
    writeFileSync(join(root,file),body)
  }
  return root
}

test('desktop switch selections map to actual symbols, never URLs or sibling events',async t=>{
  const root=setup(t,{
    'package.json':'{"dependencies":{"@tauri-apps/api":"2"}}',
    'src/App.tsx':`import {Info as Details} from './pages/Info'
      import {Inbox} from './panels/Messages'
      export function App(){switch(selection.kind) {
        case 'mail': case 'inbox': return <Inbox/>
        case 'details': return <Details/>
        default: return null
      }}`,
    'src/pages/Info.tsx':'export const Info=()=> <button onClick={edit}/>',
    'src/panels/Messages.tsx':'export const Inbox=()=> <section/>',
    'tests/check.test.ts':"page.goto('/Info')"
  })
  const data=await initialize(root)
  const read=(path:string)=>readFileSync(join(root,'.design-loop',path),'utf8')
  const nav=JSON.parse(read('intelligence/route-registry.json'))
  assert.deepEqual(nav.routes,[])
  assert.deepEqual(nav.stateTransitions.map((s:{value:string})=>s.value),['mail','inbox','details'])
  assert.deepEqual(nav.stateTransitions[2],{file:'src/App.tsx',line:5,selector:'selection.kind',value:'details',
    component:'Details',target:{file:'src/pages/Info.tsx',line:1,name:'Info'}})
  assert.ok(!read('NAVIGATION.md').includes('`/Info`'))
  assert.ok(data.workflow.traces.every(t=>!t.routes.length))
  assert.ok(data.workflow.traces.some(t=>t.file==='src/panels/Messages.tsx'))
  assert.deepEqual(data.workflow.traces.find(t=>t.file==='src/App.tsx')?.events,[])
  assert.deepEqual(data.workflow.traces.find(t=>t.file==='src/pages/Info.tsx')?.tests,[])
})

test('desktop scopes preserve declared routes and independent Next.js workspaces',t=>{
  const page='export default function Info(){return <section/>}'
  const root=setup(t,{
    'src-tauri/tauri.conf.json':'{}',
    'src/pages/Info.tsx':page,'src/pages/Info.vue':'<template/>',
    'src/routes.tsx':"export const Nav=()=> <Route path='/real'/>",
    'src/map.ts':"export const list=[{path:'/maps',component:MapView}]",
    'apps/web/package.json':'{"dependencies":{"next":"15"}}',
    'apps/web/src/pages/info.tsx':page,
    'apps/shell/package.json':'{"devDependencies":{"electron":"1"}}',
    'apps/shell/pages/Inbox.tsx':page,
    'apps/both/package.json':'{"dependencies":{"next":"15","@tauri-apps/api":"2"}}',
    'apps/both/app/store/page.tsx':page
  })
  const source=scan(root,{maxFiles:1})
  const graph=scanProduct(root,source)
  assert.deepEqual(routeEntries(graph,source.files).map(r=>[r.path,r.origin]),[
    ['/store','app-convention'],['/info','pages-convention'],['/maps','route-object'],['/real','jsx-route']
  ])
})

test('only directly selected JSX screens qualify, retaining no freeform labels or props',t=>{
  const root=setup(t,{
    'Shell.tsx':`function Select(){
      if(activeTab === 'details') return <Details title="never-store"/>
      if(selection.kind === 'private words') return <Text/>
      switch(icon){case 'secret':return <Image/>}
      return view === Views.List ? <List/> : null
    }`,
    'examples/App.tsx':"export const Sample=()=> page === 'fake' && <Fake/>"
  })
  const source=scan(root)
  const graph=scanProduct(root,source)
  const states=stateNavigation(graph,source.files)
  assert.deepEqual(states.map(s=>s.value),['details','Views.List'])
  assert.ok(states.every(s=>!s.target))
  assert.doesNotMatch(JSON.stringify(graph),/private words|never-store|secret/)
})
