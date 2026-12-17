import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync,
  writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { doctor } from '../../packages/core/doctor.js'
import { initialize } from '../../packages/init/index.js'

function checkout(t:TestContext) {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'design-loop-doctor-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  function put(file:string,content='') {
    const path=join(root,file)
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,content)
    return path
  }
  return {root,put,files:()=>readdirSync(root,{recursive:true}).sort()}
}

async function withTemporaryDirectory<T>(folder:string,run:()=>Promise<T>) {
  const vars=['TMPDIR','TEMP','TMP']
  const old=vars.map(key=>process.env[key])
  try {
    for (const key of vars) process.env[key]=folder
    return await run()
  } finally {
    vars.forEach((key,i)=>{
      if (old[i]===undefined) delete process.env[key]
      else process.env[key]=old[i]
    })
  }
}

test('doctor is read-only on an empty checkout and missing optional tools are advisory',async t=>{
  const {root,files}=checkout(t)
  const result=await doctor(root)
  assert.equal(result.ok,true)
  assert.equal(result.rendered,'not-run')
  assert.deepEqual(result.selfTest,{state:'not-run',passed:[]})
  assert.equal(result.sources?.eligible,0)
  for (const id of ['node','sqlite','workspace']) assert.equal(result.checks.find(c=>c.id===id)?.state,'pass')
  for (const id of ['sources','playwright','axe-core','pngjs','storybook'])
    assert.equal(result.checks.find(c=>c.id===id)?.state,'limited')
  assert.deepEqual(files(),[])
})

test('doctor reports bounded counts and package markers without loading target code or exposing source names',async t=>{
  const {root,put,files}=checkout(t)
  const sentinel=join(root,'unexpected-load')
  const hostile="require('node:fs').writeFileSync("+JSON.stringify(sentinel)+",'untrusted')"
  for (const name of ['playwright-core','storybook']) {
    put('node_modules/'+name+'/package.json','{"main":"index.js"}')
    put('node_modules/'+name+'/index.js',hostile)
  }
  put('.storybook/main.js',hostile)
  put('.design-loop/config.toml','version=1\n[analysis]\nmaxFiles=2')
  for (let i=0;i<17;i++) put('src/hidden-label-'+i+'.ts',hostile)
  put('src/hidden-label-binary.ts','x\0x')
  const before=files()
  const result=await doctor(root)
  assert.equal(result.ok,true)
  assert.equal(result.checks.find(c=>c.id==='sources')?.state,'limited')
  assert.deepEqual(result.sources,{eligible:18,scanned:17,skipped:1,batches:9})
  for (const id of ['playwright','storybook']) assert.equal(result.checks.find(c=>c.id===id)?.state,'pass')
  assert.doesNotMatch(JSON.stringify(result),/hidden-label|unexpected-load|untrusted|design-loop-doctor-/)
  assert.ok(JSON.stringify(result).length<4096)
  assert.deepEqual(files(),before)
})

test('self-test uses separate disposable data and cleans it without touching an existing target baseline',async t=>{
  const {root,put,files}=checkout(t)
  const external=checkout(t)
  put('src/pages/Landing.tsx','export function Landing(){return <main/>}')
  await initialize(root)
  const before=files()
  const state=join(root,'.design-loop/state.sqlite')
  const db=readFileSync(state)
  const result=await withTemporaryDirectory(external.root,()=>doctor(root,{selfTest:true}))
  assert.equal(result.ok,true,JSON.stringify(result))
  assert.equal(result.selfTest.state,'passed')
  assert.equal(result.rendered,'not-run')
  assert.deepEqual(result.selfTest.passed,['read-only audit','legacy upgrade','cold index','alias and shared UI',
    'static stories','warm index','edit and affected tests','partial coverage'])
  assert.equal(result.sources?.scanned,1)
  assert.deepEqual(files(),before)
  assert.deepEqual(readFileSync(state),db)
  assert.deepEqual(external.files(),[])
})

test('self-test refuses a temporary directory inside the target and creates nothing',async t=>{
  const {root,put,files}=checkout(t)
  put('local-temp/keep')
  const before=files()
  const result=await withTemporaryDirectory(join(root,'local-temp'),()=>doctor(root,{selfTest:true}))
  assert.equal(result.ok,false)
  assert.equal(result.selfTest.state,'blocked')
  assert.match(result.selfTest.issue!,/outside the target/)
  assert.deepEqual(files(),before)
})

test('doctor blocks malformed settings, unrecognized state and hard-linked sidecars without repair',async t=>{
  const {root,put}=checkout(t)
  put('.design-loop/config.toml','version="do-not-echo"')
  const invalid=await doctor(root)
  assert.equal(invalid.ok,false)
  assert.doesNotMatch(JSON.stringify(invalid),/do-not-echo/)
  put('.design-loop/config.toml','version=1')
  const state=put('.design-loop/state.sqlite','owner database')
  assert.equal((await doctor(root)).ok,false)
  assert.equal(readFileSync(state,'utf8'),'owner database')
  rmSync(state)
  await initialize(root)
  const foreign=put('foreign-file','keep')
  linkSync(foreign,state+'-journal')
  assert.equal((await doctor(root)).ok,false)
  assert.equal(readFileSync(foreign,'utf8'),'keep')
})

test('linked output directories block self-test and external dependencies are ignored',async t=>{
  const {root,put}=checkout(t)
  const external=checkout(t)
  external.put('foo/package.json','{}')
  put('node_modules/keep')
  symlinkSync(join(external.root,'foo'),join(root,'node_modules/playwright'),'junction')
  assert.equal((await doctor(root)).checks.find(c=>c.id==='playwright')?.state,'limited')
  put('.design-loop/keep')
  symlinkSync(external.root,join(root,'.design-loop/reports'),'junction')
  const before=external.files()
  const result=await doctor(root,{selfTest:true})
  assert.equal(result.ok,false)
  assert.equal(result.checks.find(c=>c.id==='workspace')?.state,'blocked')
  assert.equal(result.selfTest.state,'blocked')
  assert.deepEqual(external.files(),before)
})

test('unsupported sqlite runtime is diagnosed even when self-test was requested',t=>{
  const {root,files}=checkout(t)
  const script=`import {doctor} from ${JSON.stringify(new URL('../../packages/core/doctor.ts',import.meta.url).href)}
    console.log(JSON.stringify(await doctor(process.argv[1],{selfTest:true})))`
  const body=execFileSync(process.execPath,['--no-experimental-sqlite','--import','tsx','--input-type=module','-e',script,root],
    {encoding:'utf8'})
  const result=JSON.parse(body) as Awaited<ReturnType<typeof doctor>>
  assert.equal(result.ok,false)
  assert.equal(result.checks.find(c=>c.id==='sqlite')?.state,'blocked')
  assert.equal(result.selfTest.state,'blocked')
  assert.deepEqual(files(),[])
})
