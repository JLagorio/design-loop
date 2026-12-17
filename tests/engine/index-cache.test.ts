import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import { analyze } from '../../packages/discovery/index.js'
import { scan } from '../../packages/discovery/source.js'
import { loadIndex, validateIndex } from '../../packages/store/index-cache.js'
import { rememberBaseline } from '../../packages/store/index.js'

function fixture(t:TestContext) {
  const root=mkdtempSync(join(tmpdir(),'discovery-cache-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const put=(name:string,data:string|Buffer)=>{
    mkdirSync(dirname(join(root,name)),{recursive:true})
    writeFileSync(join(root,name),data)
  }
  const state=join(root,'.design-loop/state.sqlite')
  const run=async ()=>{
    const index=await loadIndex(root)
    const prepared=scan(root,{maxFiles:1,maxBytes:64})
    const graph=analyze(root,{},prepared,index)
    assert.deepEqual(graph,analyze(root), 'Every cached result must match clean discovery')
    const publish=(fail=false)=>rememberBaseline(root,graph.sourceDigest,graph.sourceDigest,1,db=>{
      index.publish(db)
      if (fail) throw Error('publication failed')
    })
    return {graph,publish,...index.stats}
  }
  // A minimal run parent for the database's foreign-key checks.
  const seed=async ()=>{
    const {save}=await import('../../packages/store/index.js')
    const {scanProduct}=await import('../../packages/core/index.js')
    await save(root,scanProduct(root))
  }
  return {root,put,state,run,seed}
}

test('warm script and CSS discovery relinks aliases, Storybook, selectors, package exports and token references',async t=>{
  const {root,put,state,run,seed}=fixture(t)
  put('src/App.tsx',`import {Card} from '@card'
    import {Dock} from '@lib/dock'
    export function App({page}) {if(page==='catalog') return <Card/>;return <Dock/>}`)
  put('src/App.stories.tsx',`import {App} from './App';export default {component:App}; export const Primary={}`)
  put('src/One.tsx','export function Card(){return <button/>}')
  put('src/Two.tsx','export function Card(){return <section/>}')
  put('lib/a.tsx','export function Dock(){return <aside/>}')
  put('lib/b.tsx','export function Dock(){return <nav/>}')
  put('src/base.css','@import "./theme.css"; .card {color:var(--ink)}')
  put('src/theme.css',':root {--ink:blue}')
  put('src/pages/Account.tsx','export default ()=> <p/>')
  put('index.html','<html><body><div id="root"></div></body></html>')
  put('App.vue','<template/>')
  function configure(alias:string,pkg:string) {
    put('tsconfig.json',JSON.stringify({compilerOptions:{paths:{'@card':['src/'+alias]}}}))
    put('lib/package.json',JSON.stringify({name:'@lib/dock',exports:'./'+pkg+'.tsx'}))
  }
  configure('One','a')
  const first=await run()
  assert.equal(first.parsed,11)
  assert.equal(first.uncacheable,0)
  assert.equal(existsSync(state),false)
  await seed()
  await first.publish()
  utimesSync(state,1_000_000_000,1_000_000_000)
  const bytes=readFileSync(state),mtime=statSync(state).mtimeMs
  const warm=await run()
  assert.equal(warm.reused,11)
  assert.deepEqual(warm.graph,first.graph)
  assert.equal(warm.graph.nodes.find(n=>n.id==='src/App.tsx')?.navigation?.[0]?.targetId,'src/One.tsx#component:Card')
  await warm.publish()
  assert.equal(statSync(state).mtimeMs,mtime)
  assert.deepEqual(readFileSync(state),bytes)
  configure('Two','b')
  const swapped=await run()
  assert.equal(swapped.reused,11)
  assert.equal(swapped.graph.sourceDigest,first.graph.sourceDigest)
  assert.notEqual(swapped.graph.resolution?.digest,first.graph.resolution?.digest)
  assert.ok(swapped.graph.edges.some(e=>e.kind==='renders' && e.to==='lib/b.tsx#component:Dock'))
  assert.equal(swapped.graph.nodes.find(n=>n.id==='src/App.tsx')?.navigation?.[0]?.targetId,'src/Two.tsx#component:Card')
  rmSync(join(root,'src/theme.css'))
  put('src/palette.css',':root{--ink:red}')
  const renamed=await run()
  assert.equal(renamed.parsed,1)
  assert.equal(renamed.removed,1)
  assert.ok(renamed.graph.edges.some(e=>e.to==='src/palette.css#token:--ink' && e.kind==='uses-token'))
  assert.ok(renamed.graph.findings.some(f=>f.rule==='unresolved-import'))
  await renamed.publish()
  assert.equal((await run()).removed,0)
})

test('byte changes invalidate one file despite a preserved timestamp or matching decoded text, failed publication rolls back',async t=>{
  const {root,put,state,run,seed}=fixture(t)
  const script='export const x=1'
  put('a.ts',script)
  put('b.ts','export const b=2')
  const path=join(root,'a.ts')
  const before=statSync(path)
  await seed()
  const first=await run()
  await first.publish()
  const initial=readFileSync(state)
  put('a.ts','export const y=2')
  utimesSync(path,before.atime,before.mtime)
  const edit=await run()
  assert.equal(edit.parsed,1)
  assert.equal(edit.reused,1)
  assert.notEqual(edit.graph.sourceDigest,first.graph.sourceDigest)
  await assert.rejects(edit.publish(true),/publication failed/)
  assert.deepEqual(readFileSync(state),initial)
  put('a.ts',script)
  assert.equal((await run()).reused,2)
  put('a.ts',Buffer.from('\ufeff'+script,'utf16le'))
  const changedEncoding=await run()
  assert.equal(changedEncoding.parsed,1)
  assert.deepEqual(changedEncoding.graph.nodes,first.graph.nodes)
})

test('private cache contains no source names or values, corrupt checksums, invalid spans and mismatched extractor versions reparse safely',async t=>{
  const {put,state,run,seed}=fixture(t)
  put('src/LocalExampleView.tsx',`import {Widget} from './offsite-context?unique-marker'
    export function UniquePage(){return <Widget title="secret-copy"/>}`)
  put('lib/theme.css','.x{--distinctive:blue;color:var(--distinctive)}')
  put('src/read.ts','export function read(){return "secret-text"}')
  await seed()
  const first=await run()
  await first.publish()
  const db=new DatabaseSync(state)
  try {
    const records=db.prepare('SELECT * FROM discovery_index ORDER BY key').all()
    assert.equal(records.length,3)
    assert.doesNotMatch(JSON.stringify(records),/LocalExample|UniquePage|Widget|offsite|unique-marker|secret-copy|secret-text|distinctive|theme\.css|return |function /)
    db.prepare('UPDATE discovery_index SET payload=? WHERE key=?').run('[]',records[0].key)
    db.prepare("UPDATE discovery_index SET revision='old' WHERE key=?").run(records[1].key)
    const bad='{"type":{"$":[0,999999999]}}'
    const row=records[2]
    const checksum=createHash('sha256').update([row.revision,row.key,row.bytes,bad].join('\n')).digest('hex')
    db.prepare('UPDATE discovery_index SET payload=?,checksum=? WHERE key=?').run(bad,checksum,row.key)
  } finally {db.close()}
  const cold=await run()
  assert.equal(cold.invalid,2)
  assert.equal(cold.parsed,3)
  assert.deepEqual(cold.graph,first.graph)
  await cold.publish()
  assert.equal((await run()).reused,3)
})

test('syntax errors and non-representable escape sequences reparse without dropping the rest of the graph',async t=>{
  const {put,run,seed}=fixture(t)
  put('invalid.ts','export const = ;')
  put('escape.ts',String.raw`import './ca\u0066e'`)
  put('cafe.ts','export const ok=true')
  await seed()
  const first=await run()
  assert.equal(first.uncacheable,2)
  assert.ok(first.graph.findings.some(f=>f.rule==='unsupported-script'))
  await first.publish()
  const warm=await run()
  assert.equal(warm.reused,1)
  assert.equal(warm.parsed,2)
  assert.deepEqual(warm.graph,first.graph)
})

test('dense styles and modules rehydrate exact symbols and aliased imports even across overlapping names',async t=>{
  const {put,seed,run}=fixture(t)
  const names=Array.from({length:1200},(_,i)=>'Section'+i)
  put('dense.css',':root{'+names.map(n=>'--'+n+':#123456;').join('')+'}')
  put('dense.ts',names.map(n=>'export const '+n+'=false').join('\n'))
  put('imports.ts',names.map(n=>"import {"+n+" as alias"+n+"} from './dense'").join('\n'))
  await seed()
  const first=await run()
  assert.equal(first.parsed,3)
  assert.equal(first.uncacheable,0)
  await first.publish()
  const warm=await run()
  assert.equal(warm.reused,3)
  assert.deepEqual(warm.graph,first.graph)
  assert.equal(warm.graph.nodes.filter(n=>n.kind==='token').length,1200)
})

test('fast replay requires all matching byte hashes plus current versioned, intact records',async t=>{
  const {root,state,put,run,seed}=fixture(t)
  put('view.ts','export const value = 1')
  put('theme.css','a{display:block}')
  await seed()
  const {publish}=await run()
  const db=new DatabaseSync(state)
  try {
    const valid=()=>validateIndex(db,scan(root).files)
    assert.equal(valid(),undefined)
    await publish()
    assert.deepEqual(valid(),{examined:2,reused:2,parsed:0,removed:0,uncacheable:0,invalid:0,replayed:true})
    assert.equal(validateIndex(db,new Map(scan(root).files)),undefined)
    put('view.ts','export const value = 2')
    assert.equal(valid(),undefined)
    put('view.ts','export const value = 1')
    put('extra.ts','export const extra=true')
    assert.equal(valid(),undefined)
    rmSync(join(root,'extra.ts'))
    for (const sql of [
      "UPDATE discovery_index SET revision='old-format'",
      "UPDATE discovery_index SET payload='damaged'",
      "UPDATE discovery_index SET checksum='damaged'",
      'DELETE FROM discovery_index'
    ]) {
      db.exec('BEGIN;'+sql)
      assert.equal(valid(),undefined)
      db.exec('ROLLBACK')
      assert.equal(valid()?.replayed,true)
    }
    rmSync(join(root,'theme.css'))
    assert.equal(valid(),undefined)
  } finally {db.close()}
})
