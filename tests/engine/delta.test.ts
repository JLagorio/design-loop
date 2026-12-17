import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {initialize} from '../../packages/init/index.js'
import {surveyStatus} from '../../packages/init/survey.js'

test('incremental changes cross imports, cycles and tests, retain the last transition and retire paths',async t=>{
  const root=mkdtempSync(join(tmpdir(),'dl-delta-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const put=(file:string,text:string)=>{
    mkdirSync(dirname(join(root,file)),{recursive:true})
    writeFileSync(join(root,file),text)
  }
  put('src/ui/Price.tsx', 'export function Price(){return <div/>}')
  put('src/pages/Inbox.tsx', 'export function Inbox(){return <main/>}')
  put('src/pages/Orders.tsx', 'import { Price } from "../ui/Price";export function Orders(){return <Price/>}')
  put('src/pages/Orders.test.ts','import "./Orders"')
  const initial=await initialize(root)
  assert.equal(initial.delta.mode,'initial')
  const ledger=()=>readFileSync(join(root,initial.saved!.coverage),'utf8')
  const before=ledger()
  const again=await initialize(root)
  assert.equal(again.saved?.reused,true)
  assert.equal(again.indexing.reused,4)
  put('src/ui/Price.tsx','import "../pages/Orders"; export function Price(){return <strong/>}')
  const preview=await initialize(root,true)
  assert.equal(ledger(),before)
  const next=await initialize(root)
  assert.deepEqual(preview.delta,next.delta)
  assert.equal(next.indexing.reused,3)
  assert.deepEqual(next.delta.edited,['src/ui/Price.tsx'])
  assert.deepEqual(next.delta.tests,['src/pages/Orders.test.ts'])
  assert.deepEqual(next.delta.areas,['src/pages/Orders','src/ui'])
  assert.notEqual((await surveyStatus(root)).remaining[0],'src/pages/Inbox')
  assert.deepEqual((await initialize(root)).delta,next.delta)
  rmSync(join(root,'src/ui/Price.tsx'))
  const absent=await initialize(root)
  assert.equal(absent.delta.removed,1)
  assert.deepEqual(absent.delta.relinked,['src/pages/Orders.tsx'])
  assert.doesNotMatch(JSON.stringify(absent.delta),/Price/)
  put('package.json','{"name":"example"}')
  const metadata=await initialize(root)
  assert.equal(metadata.delta.metadataChanged,true)
  assert.equal(metadata.delta.affected.length,3)
})
