import { strict as assert } from 'node:assert'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { initialize, initStatus } from '../../packages/init/index.js'
import { areaNotePath } from '../../packages/init/notes.js'

function fixture(t:TestContext) {
  const root=mkdtempSync(join(tmpdir(),'area-refresh-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const put=(file:string,body:string)=>{
    const path=join(root,file)
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,body)
  }
  const doc=(file:string)=>join(root,'.design-loop',file)
  const read=(file:string)=>readFileSync(doc(file),'utf8')
  function unchanged(file:string) {
    const path=doc(file)
    utimesSync(path,1_000_000_000,1_000_000_000)
    const old=read(file),mtime=statSync(path).mtimeMs
    return ()=>{
      assert.equal(read(file),old)
      assert.equal(statSync(path).mtimeMs,mtime)
    }
  }
  return {root,put,read,unchanged}
}

test('edits to one production area preserve unrelated area bytes and mtimes while refreshing all six global maps',async t=>{
  const {root,put,read,unchanged}=fixture(t)
  const stamp=/Indexed module fingerprint `([a-f0-9]{12})`/
  const area=areaNotePath('src/features/cart')
  const file='src/features/cart/CartView.tsx'
  const original='export function CartView(){return <button onClick={send}>Continue</button>}'
  put(file,original)
  for (let i=1;i<=15;i++) put('src/features/report'+i+'/ReportView.tsx',
    'export function ReportView(){return <section onClick={openReport}/>}')
  const initial=await initialize(root)
  assert.equal(initial.areas.length,16)
  const originalPage=read(area)
  assert.match(originalPage,/\[Current baseline, source digest and coverage\]\(\.\.\/audits\/coverage.json\)/)
  assert.match(originalPage,stamp)
  assert.ok(!originalPage.includes(initial.digest.slice(0,12)))
  const stable=initial.areas.map(a=>areaNotePath(a.id)).filter(p=>p!==area).map(unchanged)
  // Same module and extracted actions, different content inside the component.
  put(file,original.replace('Continue','Review'))
  const edit=await initialize(root)
  assert.notEqual(initial.digest,edit.digest)
  assert.deepEqual(edit.saved!.updated.filter(p=>p.startsWith('areas/')),[area])
  assert.notEqual(read(area).match(stamp)![1],originalPage.match(stamp)![1])
  assert.doesNotMatch(read(area),/Continue|Review/)
  for (const page of ['PRODUCT','ARCHITECTURE','DESIGN','DOMAIN','NAVIGATION','WORKFLOWS']) {
    assert.ok(read(page+'.md').includes(edit.digest.slice(0,12)))
    assert.ok(read('reports/current/'+page+'.md').includes(edit.digest.slice(0,12)))
  }
  for (const check of stable) check()
  put(file,original)
  await initialize(root)
  assert.equal(read(area),originalPage)
  for (const check of stable) check()
  assert.equal((await initStatus(root)).state,'current')
})

test('a new consumer refreshes its provider’s observed links without changing the provider source stamp',async t=>{
  const {root,put,read,unchanged}=fixture(t)
  put('src/ui/Button.tsx','export function Button(){return <button/>}')
  put('src/features/tools/index.ts','export const factor=2')
  const provider=areaNotePath('src/ui')
  const independent=areaNotePath('src/features/tools')
  await initialize(root)
  const initial=read(provider)
  const stable=unchanged(independent)
  put('src/features/search/SearchView.tsx',"import {Button} from '../../ui/Button'; export function SearchView(){return <Button/>}")
  const next=await initialize(root)
  assert.deepEqual(next.saved!.updated.filter(p=>p.startsWith('areas/')).sort(),
    [provider,areaNotePath('src/features/search')].sort())
  const current=read(provider)
  assert.match(current,/1 importer or re-exporter in other areas/)
  assert.match(current,/src\/features\/search\/SearchView.tsx/)
  assert.equal(current.split('\n')[2],initial.split('\n')[2])
  stable()
  // A test can change the owning area's evidence without editing its component.
  put('src/features/search/SearchView.test.tsx',"import {SearchView} from './SearchView'")
  const linked=await initialize(root)
  assert.deepEqual(linked.saved!.updated.filter(p=>p.startsWith('areas/')),[areaNotePath('src/features/search')])
  assert.match(read(areaNotePath('src/features/search')),/1 with a test import or route visit/)
  stable()
})
