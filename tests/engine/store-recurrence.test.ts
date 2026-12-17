import assert from 'node:assert/strict'
import {existsSync,mkdtempSync,readFileSync,rmSync,statSync,utimesSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {test,type TestContext} from 'node:test'
import {scanProduct} from '../../packages/core/index.js'
import type {RecurrenceHistory} from '../../packages/init/recurrence.js'
import {drift,history,lastBaseline,readRecurrence,rememberBaseline,save} from '../../packages/store/index.js'

function fixture(t:TestContext) {
  const root = mkdtempSync(join(tmpdir(),'dl-store-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const put = (name:string,body:string)=>writeFileSync(join(root,name),body)
  put('Panel.tsx','export const Panel = () => <section/>')
  const state = join(root,'.design-loop/state.sqlite')
  function unchanged() {
    // Make even an immediate rewrite visible on coarse-grained filesystems.
    utimesSync(state,1_000_000_000,1_000_000_000)
    const bytes = readFileSync(state), time = statSync(state).mtimeMs
    return () => {
      assert.equal(statSync(state).mtimeMs,time)
      assert.deepEqual(readFileSync(state),bytes)
    }
  }
  return {root,put,unchanged}
}

const a = 'a'.repeat(64), b = 'b'.repeat(64), c = 'c'.repeat(64)
function revision(digest:string,previousDigest:string|null=null):RecurrenceHistory {
  return {version:1,engine:'0.5.0',digest,series:[],report:{
    version:1,digest,previousDigest,mode:previousDigest ? 'compared' : 'initial',
    counts:{new:0,persisting:0,noLongerObserved:0,reappeared:0,unknown:0},items:[]
  }}
}

test('cold and v0.4.1 reads never initialize tables, upgrade retains old runs',async t=>{
  const {root,unchanged} = fixture(t)
  assert.equal(await readRecurrence(root),undefined)
  assert.equal(existsSync(join(root,'.design-loop')),false)
  const graph = scanProduct(root)
  const old = await save(root,{...graph,engine:'0.4.1',resolution:undefined})
  await rememberBaseline(root,a,a,old.run,()=>{})
  const check = unchanged()
  assert.equal(await readRecurrence(root),undefined)
  assert.equal((await history(root)).runs[0].resolutionDigest,undefined)
  assert.equal((await lastBaseline(root))?.digest,a)
  check()
  const current = await save(root,graph)
  await rememberBaseline(root,b,b,current.run,()=>{},{history:revision(b)})
  assert.deepEqual(await readRecurrence(root),revision(b))
  assert.deepEqual((await history(root)).runs.map(r=>r.resolutionDigest),[graph.resolution!.digest,undefined])
})

test('only the winning comparison publishes, rollback preserves history and identical retries leave SQLite untouched',async t=>{
  const {root,unchanged} = fixture(t)
  const {run} = await save(root,scanProduct(root))
  const write = (digest:string,expected?:string,publish=()=>{}) =>
    rememberBaseline(root,digest,digest,run,publish,{history:revision(digest,expected),expected})
  await write(a)
  await assert.rejects(write(b,a,()=>{throw Error('publication failed')}),/publication failed/)
  assert.deepEqual(await readRecurrence(root),revision(a))
  assert.equal((await lastBaseline(root))?.digest,a)
  await write(b,a)
  const check = unchanged()
  await write(b,a)
  await rememberBaseline(root,b,b,run,()=>{},{history:revision(b,a),expected:b})
  const stale = ()=>assert.fail('stale publication')
  await assert.rejects(write(c,a,stale),/history changed/)
  await assert.rejects(write(c,undefined,stale),/history changed/)
  await assert.rejects(rememberBaseline(root,c,c,run,stale,{history:revision(b),expected:b}),/digests differ/)
  assert.deepEqual(await readRecurrence(root),revision(b,a))
  assert.equal((await lastBaseline(root))?.digest,b)
  check()
  await write(a,b)
  assert.deepEqual(await readRecurrence(root),revision(a,b))
})

test('alias-only edits invalidate the recorded graph while preserving the source fingerprint',async t=>{
  const {root,put,unchanged} = fixture(t)
  put('Alternative.tsx','export const Panel = () => <div/>')
  put('App.tsx',"import {Panel} from '@panel'; export const App = () => <Panel/>")
  const choose = (name:string)=>put('tsconfig.json',JSON.stringify({compilerOptions:{paths:{'@panel':[name]}}}))
  choose('./Panel.tsx')
  const first = scanProduct(root)
  await save(root,first)
  const check = unchanged()
  choose('./Alternative.tsx')
  const next = scanProduct(root)
  const diff = await drift(root,next)
  assert.equal(diff.previous.sourceDigest,diff.current.sourceDigest)
  assert.equal(diff.previous.resolutionDigest,first.resolution!.digest)
  assert.notEqual(diff.current.resolutionDigest,diff.previous.resolutionDigest)
  assert.ok(diff.sourceChanged && diff.resolutionChanged)
  assert.ok(diff.edges.added.length && diff.edges.removed.length)
  check()
  await save(root,next)
  const retry = await drift(root,next)
  assert.equal(retry.sourceChanged,false)
  assert.equal(retry.resolutionChanged,false)
})
