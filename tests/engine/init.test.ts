import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync,
  symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { initialize, initStatus } from '../../packages/init/index.js'
import { history } from '../../packages/store/index.js'
import pkg from '../../package.json' with {type:'json'}

function rig(t:TestContext) {
  const temp = realpathSync(mkdtempSync(join(tmpdir(),'design-loop-test-')))
  t.after(()=>rmSync(temp,{recursive:true,force:true}))
  const root = join(temp,'work app')
  mkdirSync(root)
  const path = (name:string) => join(root,name)
  const read = (name:string) => readFileSync(path(name),'utf8')
  function put(name:string,data:string) {
    mkdirSync(dirname(path(name)),{recursive:true})
    writeFileSync(path(name),data)
  }
  const engine = join(temp,'engine.mjs')
  copyFileSync('skills/design-loop/scripts/engine.mjs',engine)
  function run(expected:number,...args:string[]) {
    const result = spawnSync(process.execPath,[engine,...args,'--root',root,'--json'],{encoding:'utf8',cwd:temp,timeout:30000})
    assert.equal(result.status,expected,result.stderr.slice(-500) + ' ' + result.stdout.slice(-300))
    return JSON.parse(expected===2 ? result.stderr.split('\n').find(line=>line.startsWith('{'))! : result.stdout)
  }
  return {root,put,path,read,run}
}

test('installed init upgrades a two-note checkout into a usable offline baseline and dispatches distinct blind reviews', t=>{
  const {root,put,path,read,run} = rig(t)
  put('.design-loop/PRODUCT.md','existing product')
  put('.design-loop/DESIGN.md','existing design')
  put('package.json',JSON.stringify({dependencies:{react:'19'},scripts:{postinstall:'exit 1'}}))
  put('ui/Button.tsx','export const Button = p => <button {...p}/>')
  put('Checkout.tsx',`import {Button} from "./ui/Button"
    export const Checkout=()=> <form><Button>Cancel</Button>
    <button className="bg-pink-300 rounded-lg p-2">Costly local copy</button></form>`)
  put('theme.css','.save:focus{outline:none} .thing{padding:1px !important}')
  put('a.ts','import "./b"')
  put('b.ts','import "./a"')
  put('.storybook/main.ts','throw new Error("do not execute configuration")')
  const preview = run(0,'init','--read-only')
  assert.equal(preview.saved,null)
  assert.deepEqual(preview,run(0,'audit'))
  assert.deepEqual(readdirSync(path('.design-loop')).sort(),['DESIGN.md','PRODUCT.md'])
  const result = run(0,'init')
  assert.equal(result.engine,pkg.version)
  assert.equal(result.digest,preview.digest)
  assert.equal(result.storybook.state,'configured')
  assert.equal(result.storybook.verification,'not-run')
  assert.equal(result.stats.components.reuseCandidates,1)
  assert.equal(result.stats.architecture.cycles,1)
  assert.equal(result.stats.styles.importantDeclarations,1)
  assert.ok(result.top.length>=3 && result.top.length<=6)
  assert.equal(result.top[0].rule,'design.focus')
  assert.equal(result.saved.report,'.design-loop/reports/baseline.html')
  assert.equal(result.saved.state,'.design-loop/state.sqlite')
  assert.equal(result.saved.files.length,32+result.areas.length)
  assert.deepEqual(result.saved.preserved.sort(),['DESIGN.md','PRODUCT.md'])
  assert.ok(result.stages.filter((s:any)=>s.state==='pending').length>=2)
  const {report,baseline,graph,profile,backlog,reviewPlan} = result.saved
  for (const file of [report,baseline,graph,profile,backlog,reviewPlan]) {
    assert.match(file,/^\.design-loop\//)
    assert.doesNotMatch(read(file),/Costly local copy|exit 1|do not execute configuration/)
  }
  const summary = spawnSync(process.execPath,[join(dirname(root),'engine.mjs'),'init','--root',root],{encoding:'utf8'})
  assert.equal(summary.status,0)
  for (const file of [report,baseline,graph,profile,backlog,reviewPlan,result.reviewId]) assert.ok(summary.stdout.includes(file))
  assert.match(summary.stdout,/1 reuse candidate,/)
  assert.match(read(report),/Independent review pending/)
  assert.ok(JSON.parse(read(graph)).edges.length>0)
  assert.deepEqual(JSON.parse(read(backlog)).findings,result.findings)
  assert.equal(read('.design-loop/DESIGN.md'),'existing design')
  assert.equal(read('.design-loop/PRODUCT.md'),'existing product')
  assert.equal(run(0,'init').saved.reused,true)
  assert.equal(run(0,'history').runs.length,1)
  assert.equal(run(0,'status').baseline.state,'current')
  const dispatch = (designer:string)=>run(1,'init-review','--author','first','--engineering','second','--design',designer)
  assert.equal(dispatch('first').state,'blocked')
  assert.equal(existsSync(join(root,'.design-loop/dispatch')),false)
  const proposal = dispatch('third')
  assert.equal(proposal.state,'pending')
  assert.equal(proposal.packets.length,2)
  assert.doesNotMatch(JSON.stringify(proposal.packets),/shared-control-bypass|baseline.html|backlog.json/)
  assert.deepEqual(dispatch('third').written,[])
  assert.equal(run(0,'status').dispatch[0].state,'pending')
  put('Checkout.tsx','export const Checkout = () => <form/>')
  assert.equal(run(0,'status').baseline.state,'stale')
  assert.match(run(2,'init-review','--author','first','--engineering','second','--design','third').error,/current sources/)
})

test('metadata-only changes invalidate init and keep prior evidence without duplicating graphs', async t=>{
  const {root,put,path,read} = rig(t)
  put('App.tsx','export const App = () => <article/>')
  put('src/lib.rs','fn one() {}')
  const first = (await initialize(root)).saved!
  const old = read(first.archive.report)
  put('src/lib.rs','fn two() {}')
  assert.equal((await initStatus(root)).state,'stale')
  const second = (await initialize(root)).saved!
  assert.equal(first.report,second.report)
  assert.notEqual(first.archive.report,second.archive.report)
  assert.equal((await history(root)).runs.length,1)
  assert.equal(read(first.archive.report),old)
  mkdirSync(path('.storybook'))
  symlinkSync('missing',path('.storybook/main.ts'))
  assert.equal((await initStatus(root)).state,'stale')
  const third = await initialize(root)
  assert.ok(third.limits.includes('Profile links skipped'))
  assert.notEqual(second.archive.report,third.saved!.archive.report)
  put(third.saved!.report,'manual edit')
  assert.equal((await initStatus(root)).state,'damaged')
  await assert.rejects(initialize(root),/baseline differs/)
  assert.equal(read(third.saved!.report),'manual edit')
})

test('unsupported UI, test examples, and a JavaScript comparison do not imply JSX coverage', async t=>{
  const {root,put} = rig(t)
  put('index.js','export const soon = x => x < 3')
  put('__fixtures__/Fake.tsx','export const Fake = () => <button className="rounded p-2"/>')
  put('mocks/Data.tsx','export const Fake = () => <button className="rounded p-2"/>')
  const result = await initialize(root,true)
  assert.equal(result.stats.styles.jsxFiles,0)
  assert.equal(result.coverage,'unsupported')
  assert.deepEqual(result.storybook.unlinkedComponents,[])
  assert.equal(result.stats.components.nativeControls,0)
  assert.ok(result.limits.some(l=>l.includes('No production CSS')))
  assert.deepEqual(await initStatus(root),{state:'missing'})
})

test('an archive redirect cannot cause writes outside the chosen root', async t=>{
  const {root,put,path} = rig(t)
  put('a.css','.one { padding: 2px }')
  mkdirSync(path('.design-loop'))
  mkdirSync(path('other'))
  symlinkSync(path('other'),path('.design-loop/cache'),'dir')
  await assert.rejects(initialize(root),/without links/)
  assert.deepEqual(readdirSync(path('other')),[])
})

test('stable product files refresh safely and a conflicting artifact cannot advance history', async t=>{
  const {root,put,path,read} = rig(t)
  put('src/ui/Button.tsx','export const Button=()=> <button/>')
  put('src/features/cart/Panel.tsx','export const Panel=()=> <div onClick={run}/> ')
  put('src/features/offers/Offer.tsx','export const Offer=()=> <button className="bg-red-400 p-2"/>')
  put('.design-loop/DOMAIN.md','Owner vocabulary')
  put('.design-loop/knowledge/previous.md','Prior learning')
  put('.design-loop/dispatch/prior/notes.md','Old review')
  const first = (await initialize(root)).saved!
  assert.deepEqual(first.preserved,['DOMAIN.md'])
  assert.ok(first.files.every(file=>read(file).length>0))
  for (const file of first.files.filter(f=>f.endsWith('.json'))) JSON.parse(read(file))
  assert.match(read('.design-loop/WORKFLOWS.md'),/Panel/)
  assert.match(read('.design-loop/WORKFLOWS.md'),/Offer/)
  const plan = JSON.parse(read(first.reviewPlan))
  assert.ok(plan.cases.some((c:any)=>c.expected.includes('cart')))
  assert.ok(plan.cases.some((c:any)=>c.expected.includes('offers')))
  put('.design-loop/WORKFLOWS.md','Human annotations')
  put('src/features/cart/Panel.tsx','export const Panel=()=> <section/>')
  const second = (await initialize(root)).saved!
  assert.deepEqual(second.preserved,['DOMAIN.md','WORKFLOWS.md'])
  assert.equal(read('.design-loop/WORKFLOWS.md'),'Human annotations')
  assert.equal(read('.design-loop/DOMAIN.md'),'Owner vocabulary')
  assert.equal(read('.design-loop/knowledge/previous.md'),'Prior learning')
  assert.equal(read('.design-loop/dispatch/prior/notes.md'),'Old review')
  assert.ok(second.updated.includes('reports/baseline.html'))
  const dashboard = read(second.report)
  rmSync(path(first.graph))
  assert.equal((await initStatus(root)).state,'damaged')
  const restored = (await initialize(root)).saved!
  assert.deepEqual(restored.updated,['intelligence/application-graph.json'])
  put(first.graph,'owner override')
  put('src/features/checkout/Page.tsx','export const Page=()=> <form/>')
  const before = await history(root)
  await assert.rejects(initialize(root),/Existing baseline differs/)
  assert.deepEqual(await history(root),before)
  assert.equal(read(first.graph),'owner override')
  assert.equal(read(first.report),dashboard)
})

test('a redirected registry is refused before creating a database',async t=>{
  const {put,path,root} = rig(t)
  put('src/app.tsx','export const App=()=> <article/>')
  mkdirSync(path('.design-loop'))
  mkdirSync(path('other'))
  symlinkSync(path('other'),path('.design-loop/intelligence'),'dir')
  await assert.rejects(initialize(root),/without links/)
  assert.equal(existsSync(path('.design-loop/state.sqlite')),false)
  assert.deepEqual(readdirSync(path('other')),[])
})

test('legacy SQLite is read in place until the first persistent init, then copied with intact history',async t=>{
  const {root,path,put} = rig(t)
  put('src/app.tsx','export const App=()=> <article/>')
  const store=await import('../../packages/store/index.js')
  const {scanProduct}=await import('../../packages/core/index.js')
  const {renameSync}=await import('node:fs')
  await store.save(root,{...scanProduct(root),engine:'0.4.0'})
  const old=path('.design-loop/cache/analysis.sqlite')
  const current=path('.design-loop/state.sqlite')
  renameSync(current,old)
  const bytes=readFileSync(old)
  assert.equal((await history(root)).runs[0].engine,'0.4.0')
  await initialize(root,true)
  assert.equal(existsSync(current),false)
  await initialize(root)
  assert.deepEqual((await history(root)).runs.map(run=>run.engine),[pkg.version,'0.4.0'])
  assert.deepEqual(readFileSync(old),bytes)
  assert.equal((await initStatus(root)).state,'current')
})

test('one-file batches connect the event to an alias, a native declaration, and a test without assuming the outcome',async t=>{
  const {root,put,read}=rig(t)
  put('.design-loop/config.toml','version = 1\n[analysis]\nmaxFiles = 1\nmaxBytes = 128')
  put('tsconfig.json','{"compilerOptions":{"paths":{"@/*":["src/*"]}}}')
  put('src/ui/Button.tsx','export function Button(props){return <button {...props}/>}')
  put('src/api.ts',`import {invoke} from '@tauri-apps/api/core'
    export function applyFilter(){ return invoke('apply_filter', {arg:'never-retain-this'}) }`)
  put('src/pages/FilterPage.tsx',`import { Button } from '@/ui/Button'
    import {applyFilter} from '@/api'
    export function FilterPage(){return <Button onClick={applyFilter}/>}`)
  put('src/pages/FilterPage.test.ts',"import {FilterPage} from './FilterPage'")
  put('src-tauri/src/lib.rs',`// #[tauri::command] fn apply_filter(){}
const DOC:&str = r#"
#[tauri::command]
fn apply_filter(){}
"#;
/* /* nested */
#[tauri::command]
fn apply_filter(){}
*/
#[tauri::command(async)]
pub(crate) async fn apply_filter() {}`)
  put('src-tauri/tests/example.rs','#[tauri::command]\nfn apply_filter(){}')
  put('src-tauri/src/helper.rs','#[tauri::command(rename = "different")]\nfn apply_filter(){}')
  const progress:number[]=[]
  const first=await initialize(root,false,(_batch,total)=>progress.push(total))
  assert.deepEqual(progress,[1,2,3,4])
  const ledger=JSON.parse(read(first.saved!.coverage))
  assert.equal(ledger.included.length,4)
  assert.equal(ledger.resolution.aliases,2)
  assert.equal(ledger.sourceDigest,first.sourceDigest)
  assert.equal(ledger.included.filter((x:{area?:string})=>x.area).length,3)
  assert.ok(ledger.productionAreas.every((x:{page:string})=>read('.design-loop/'+x.page).length))
  const trace=first.workflow.traces.find(t=>t.file.endsWith('FilterPage.tsx'))!
  assert.equal(trace.tests.length,1)
  assert.equal(trace.writes.length,0)
  assert.equal(trace.nativeCalls[0].command,'apply_filter')
  assert.deepEqual(trace.nativeCalls[0].targets,[{file:'src-tauri/src/lib.rs',line:11}])
  assert.ok(trace.components.some(c=>c.name==='Button' && c.shared))
  assert.doesNotMatch(read(first.saved!.traces),/never-retain-this/)
  assert.match(read('.design-loop/reports/current/WORKFLOWS.md'),/apply_filter/)
  assert.equal((await initStatus(root)).state,'current')
  put('tsconfig.json','{"compilerOptions":{"paths":{"@/*":["nothing/*"]}}}')
  assert.equal((await initStatus(root)).state,'stale')
  const next=await initialize(root)
  assert.equal(next.sourceDigest,first.sourceDigest)
  assert.notEqual(next.digest,first.digest)
  assert.ok(next.workflow.traces.every(t=>!t.nativeCalls.length))
})

test('revisiting an earlier revision retains immutable archives and reports reappearance in the live dashboard',async t=>{
  const {root,put,read}=rig(t)
  const bad='.main:focus{outline:none}'
  put('app.css',bad)
  const a=await initialize(root)
  const original=read(a.saved!.archive.report)
  assert.ok(a.changes.counts.new)
  put('app.css','.main:focus{outline:2px solid currentColor}')
  const b=await initialize(root)
  assert.ok(b.changes.counts.noLongerObserved)
  put('app.css',bad)
  const replay=await initialize(root)
  assert.equal(replay.digest,a.digest)
  assert.equal(read(replay.saved!.archive.report),original)
  assert.ok(replay.changes.counts.reappeared)
  assert.equal(JSON.parse(read(replay.saved!.recurrence)).previousDigest,b.digest)
  assert.match(read(replay.saved!.report),/reappeared/)
  const repeat=await initialize(root)
  assert.equal(repeat.saved!.reused,true)
  assert.deepEqual(repeat.changes,replay.changes)
  assert.equal((await initStatus(root)).state,'current')
})
