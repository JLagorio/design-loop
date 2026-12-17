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
    return JSON.parse(expected===2 ? result.stderr : result.stdout)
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
  assert.equal(result.top.length,3)
  assert.equal(result.top[0].rule,'design.focus')
  assert.ok(result.stages.filter((s:any)=>s.state==='pending').length>=2)
  const {report,baseline,graph,profile,backlog,reviewPlan} = result.saved
  for (const file of [report,baseline,graph,profile,backlog,reviewPlan]) {
    assert.match(file,/^\.design-loop\/cache\/init-[a-f0-9]+\//)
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
  const old = read(first.report)
  put('src/lib.rs','fn two() {}')
  assert.equal((await initStatus(root)).state,'stale')
  const second = (await initialize(root)).saved!
  assert.notEqual(first.report,second.report)
  assert.equal((await history(root)).runs.length,1)
  assert.equal(read(first.report),old)
  mkdirSync(path('.storybook'))
  symlinkSync('missing',path('.storybook/main.ts'))
  assert.equal((await initStatus(root)).state,'stale')
  const third = await initialize(root)
  assert.ok(third.limits.includes('Profile links skipped'))
  assert.notEqual(second.report,third.saved!.report)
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
