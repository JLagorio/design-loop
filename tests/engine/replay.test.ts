import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync,statSync,symlinkSync,utimesSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {test,type TestContext} from 'node:test'
import {initialize} from '../../packages/init/index.js'
import {replay} from '../../packages/init/replay.js'
import {scan} from '../../packages/discovery/source.js'

function project(t:TestContext) {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'replay-product-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const path=(p:string)=>join(root,p)
  function put(file:string,text:string) {
    mkdirSync(dirname(path(file)),{recursive:true})
    writeFileSync(path(file),text)
  }
  function mutate(sql:string) {
    const db=new DatabaseSync(path('.design-loop/state.sqlite'))
    try {db.exec(sql)} finally {db.close()}
  }
  function snapshot() {
    return readdirSync(root,{recursive:true,encoding:'utf8'}).sort().map(name=>{
      const f=path(name), stat=statSync(f)
      return [name,stat.mtimeMs,stat.isFile()?createHash('sha256').update(readFileSync(f)).digest('hex'):null]
    })
  }
  put('src/pages/Apply.tsx',`import {Action} from '@/ui/Action'
    export function Apply(){return <Action tone="warning" onClick={()=>localStorage.setItem('x','y')}/>}`)
  put('tsconfig.json','{"compilerOptions":{"paths":{"@/*":["src/*"]}}}')
  put('src/ui/Action.tsx',`export function Action({tone,...rest}:{tone:'warning'|'quiet'}){return <button {...rest}/>}`)
  put('src/ui/Action.stories.tsx',`import {Action} from './Action'; export default {component:Action}; export const Primary={}`)
  put('src/styles.css',':root{--brand:#fff}.a:focus{outline:none}')
  put('src/server.rs','fn server(){}')
  return {root,path,put,mutate,snapshot}
}

type Result=Awaited<ReturnType<typeof initialize>>
function baseline({indexing:_,saved,...data}:Result) {
  return JSON.parse(JSON.stringify({...data,saved:{...saved,reused:true,updated:[]}}))
}

test('an identical input replays the entire result, preserving owner docs without mutating views, history or cache',async t=>{
  const {root,snapshot,put}=project(t)
  put('.design-loop/PRODUCT.md','# Existing decisions')
  const cold=await initialize(root)
  assert.equal(cold.indexing.parsed,4)
  const before=snapshot()
  const progress:number[]=[]
  const warm=await initialize(root,false,(_,n)=>progress.push(n))
  assert.deepEqual(warm.indexing,{examined:4,reused:4,parsed:0,removed:0,invalid:0,uncacheable:0,replayed:true})
  assert.deepEqual(progress,[4])
  assert.equal(warm.saved?.reused,true)
  assert.deepEqual(warm.saved?.updated,[])
  assert.deepEqual(warm.saved?.preserved,['PRODUCT.md'])
  assert.deepEqual(baseline(warm),baseline(cold))
  assert.ok(warm.top.every(f=>warm.findings.includes(f)))
  assert.ok(warm.workflow.traces.length>0)
  assert.equal(warm.counts.files,4)
  const audit=await initialize(root,true)
  assert.equal(audit.saved,null)
  assert.ok(!audit.indexing.replayed)
  assert.deepEqual(snapshot(),before)
})

test('an edit, resolver change, backend-only change, policy change or an interrupted reread defeats replay',async t=>{
  const {root,path,put}=project(t)
  const cold=await initialize(root)
  await assert.rejects(replay(root,scan(root),()=>cold.digest,()=>''),/Product changed/)
  const file=path('src/styles.css')
  const stamp=statSync(file)
  put('src/styles.css',':root{--brand:#aaa}.a:focus{outline:none}')
  utimesSync(file,stamp.atime,stamp.mtime)
  const first=await initialize(root)
  assert.ok(!first.indexing.replayed)
  assert.deepEqual(first.delta.edited,['src/styles.css'])
  assert.deepEqual(baseline(await initialize(root)),baseline(first))
  let previous=first.digest
  for (const [file,body] of [
    ['tsconfig.json','{"compilerOptions":{"paths":{"@/*":["other/*"]}}}'],
    ['src/server.rs','fn another(){}'],
    ['.design-loop/config.toml','version=1\n[analysis]\nmaxFiles=1']
  ]) {
    put(file,body)
    const next=await initialize(root)
    assert.ok(!next.indexing.replayed,file)
    assert.notEqual(previous,next.digest)
    assert.equal(next.indexing.parsed,0)
    previous=next.digest
    assert.equal((await initialize(root)).indexing.replayed,true)
  }
})

test('edits to owner pages and local knowledge, review and learning inputs require a normal pass',async t=>{
  const {root,path,put}=project(t)
  await initialize(root)
  for (const [file,body] of [
    ['DOMAIN.md','New owner decisions'],['knowledge/local.md','Local design constraints'],
    ['reviews/notes.md','An open check'],['learning/observations.json','{'],
    ['DOMAIN.md','Revised owner decisions'],['dispatch/old/task.md','Previous handoff']
  ]) {
    put('.design-loop/'+file,body)
    const next=await initialize(root)
    assert.ok(!next.indexing.replayed,file)
    assert.ok(next.saved?.preserved.includes('DOMAIN.md'))
    assert.equal(readFileSync(path('.design-loop/'+file),'utf8'),body)
    const retry=await initialize(root)
    assert.equal(retry.indexing.replayed,true)
    assert.deepEqual(baseline(retry),baseline(next))
  }
})

test('missing managed views are repaired, conflicting generated files and unsafe redirects are refused',async t=>{
  const {root,path,put}=project(t)
  const first=await initialize(root)
  rmSync(path(first.saved!.graph))
  const repaired=await initialize(root)
  assert.ok(!repaired.indexing.replayed)
  assert.deepEqual(repaired.saved!.updated,['intelligence/application-graph.json'])
  const target=first.saved!.baseline
  put(target,'{"digest":"do not trust"}')
  await assert.rejects(initialize(root),/Existing baseline differs/)
  rmSync(path(target))
  symlinkSync(path(first.saved!.backlog),path(target))
  await assert.rejects(initialize(root),/Unsafe project map file/)
})

test('missing SQLite records, damaged discovery spans and altered graph history cannot report a whole replay',async t=>{
  const {root,mutate}=project(t)
  await initialize(root)
  mutate("UPDATE init_replay SET receipt='invalid'")
  assert.ok(!(await initialize(root)).indexing.replayed)
  mutate("DELETE FROM generated_files WHERE path='audits/profile.json'")
  assert.ok(!(await initialize(root)).indexing.replayed)
  mutate("DELETE FROM discovery_index WHERE key=(SELECT key FROM discovery_index LIMIT 1)")
  const index=await initialize(root)
  assert.ok(!index.indexing.replayed)
  assert.equal(index.indexing.parsed,1)
  mutate("UPDATE discovery_index SET payload='{}' WHERE key=(SELECT key FROM discovery_index LIMIT 1)")
  const damaged=await initialize(root)
  assert.equal(damaged.indexing.invalid,1)
  assert.equal((await initialize(root)).indexing.replayed,true)
  mutate("DELETE FROM edges WHERE run=1")
  assert.ok(!(await initialize(root)).indexing.replayed)
  assert.ok(!(await initialize(root)).indexing.replayed)
})

test('a missing graph report or damaged immutable archive is never hidden by intact current views',async t=>{
  const {root,path,put}=project(t)
  const first=await initialize(root)
  rmSync(path('.design-loop/cache/report-1.html'))
  assert.ok(!(await initialize(root)).indexing.replayed)
  put(first.saved!.archive.reviewPlan,'{}')
  await assert.rejects(initialize(root),/Existing baseline differs/)
})

test('an uncacheable source keeps its explicit coverage and is reanalyzed on every pass',async t=>{
  const {root,put}=project(t)
  put('src/pages/Broken.tsx','const Invalid = () => <button')
  const first=await initialize(root)
  const next=await initialize(root)
  assert.equal(first.indexing.uncacheable,1)
  assert.equal(next.indexing.uncacheable,1)
  assert.equal(next.indexing.parsed,1)
  assert.ok(!next.indexing.replayed)
  assert.deepEqual(baseline(first),baseline(next))
})
