import {test,type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {storybook} from '../../packages/storybook/index.js'

function fixture(t:TestContext) {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'loop-setup-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  function put(file:string,body:string) {
    const path=join(root,file)
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,body)
  }
  put('package.json','{"dependencies":{"react":"19"}}')
  put('ui/Button.tsx','export function Button({disabled}:{disabled?:boolean}) {return <button disabled={disabled}>OK</button>}')
  put('features/Panel.tsx',`import {Button} from '../ui/Button'
    export function Panel({model}:{model:ComplexModel}) {return <div><Button/>{model.title}</div>}`)
  put('features/Page.tsx',`import {Button} from '../ui/Button'
    export function Page() {return <section><Button/></section>}`)
  put('ui/Button.stories.tsx',`import {Button} from './Button'
    export default {component:Button}
    export const Ready={}
    export const Disabled={}
    export const Loading={}`)
  put('.storybook/main.ts',"throw Error('never run on discovery')")
  return {root,put}
}
const setup=async (root:string,opts={})=>{
  const result=await storybook(root,{setup:true,...opts})
  if (!('setup' in result)) throw Error('Missing Storybook setup')
  return result
}

test('a starter gallery still needs discovery, a complete queue, human decisions and independent checks',async t=>{
  const {root}=fixture(t)
  const r=await setup(root)
  assert.equal(r.ok,true)
  assert.equal(r.setup.complete,false)
  assert.equal(r.counts.sourceStories,3)
  assert.equal(r.setup.counts.targets,3)
  assert.equal(r.setup.counts.verified,0)
  assert.equal(r.setup.counts.withSource,1)
  assert.equal(r.setup.counts.unlinked,2)
  assert.equal(r.setup.dispatch.length,3)
  assert.equal(new Set(r.setup.dispatch.map(a=>a.role)).size,3)
  assert.ok(r.setup.questions.length)
  assert.deepEqual(r.setup.batches.flatMap(b=>b.targets).sort(),r.plan.map(p=>p.target).sort())
  assert.ok(r.setup.matrix.rows.some(row=>row.target.endsWith('#Panel')&&row.states.length))
  assert.ok(r.setup.matrix.rows.some(row=>row.target.endsWith('#Button')&&row.states.some(s=>s.name==='Disabled')))
  assert.equal((await setup(root,{requireComplete:true})).ok,false)
  assert.equal(existsSync(join(root,'.design-loop')),false)
})

test('resume keeps manual and uncovered work, detects changed scope and cannot silently overwrite decisions',async t=>{
  const {root,put}=fixture(t)
  const a=await setup(root,{write:true})
  const file='.design-loop/storybook/setup.json'
  const content=readFileSync(join(root,file),'utf8')
  assert.deepEqual(JSON.parse(content),a.setup.matrix)
  await assert.rejects(setup(root,{write:true}),/existing|already/)
  const b=await setup(root)
  assert.equal(a.setup.scope,b.setup.scope)
  assert.equal(b.setup.resumed,true)
  put('ui/Button.stories.tsx',"import {Button} from './Button';export default {component:Button};export const Ready={}")
  const c=await setup(root)
  assert.equal(c.setup.scope,b.setup.scope)
  assert.equal(c.setup.matrix.rows.find(r=>r.target.endsWith('#Button'))!.states.length,3)
  put('ui/New.tsx','export function New() {return <div/>}')
  const changed=await setup(root,{requireComplete:true})
  assert.equal(changed.setup.counts.targets,4)
  assert.equal(changed.ok,false)
  assert.notEqual(changed.setup.scope,b.setup.scope)
  assert.match(changed.setup.blockers.join(' '),/scope/i)
  assert.equal(readFileSync(join(root,file),'utf8'),content)
})

test('no empty or unsupported scope, skipped work, copied story IDs, or assertion of completion can pass',async t=>{
  const {root,put}=fixture(t)
  const r=await setup(root)
  const m=r.setup.matrix
  const file='.design-loop/storybook/setup.json'
  for (const row of m.rows) for (const state of row.states) {
    state.file='ui/Button.stories.tsx'
    state.id='example--ready'
    state.expected='One button remains visible'
  }
  put(file,JSON.stringify(m))
  const copy=await setup(root,{requireComplete:true})
  assert.equal(copy.ok,false)
  assert.match(copy.setup.blockers.join(' '),/reused|duplicate/i)
  m.rows.pop()
  put(file,JSON.stringify(m))
  const dropped=await setup(root,{requireComplete:true})
  assert.match(dropped.setup.blockers.join(' '),/missing|unaccounted/i)
  assert.equal(dropped.ok,false)
  const empty=join(root,'blank')
  put('blank/src/Panel.vue','<template><button>Example</button></template>')
  const unknown=await setup(empty,{requireComplete:true})
  assert.equal(unknown.setup.complete,false)
  assert.match(unknown.setup.blockers.join(' '),/component|manual/i)
})

test('setup is distinct from scoped writes and review input cannot redirect through links',async t=>{
  const {root}=fixture(t)
  for (const bad of [{stage:true},{target:'ui/Button.tsx#Button'},{ids:['x']},{build:'storybook-static'},{write:true,compile:true}])
    await assert.rejects(setup(root,bad),/setup/i)
  await assert.rejects(storybook(root,{requireComplete:true}),/setup/i)
  symlinkSync(root,join(root,'.design-loop'),'dir')
  await assert.rejects(setup(root,{write:true}),/link/i)
  assert.equal(existsSync(join(root,'storybook')),false)
})

test('identically named stories and components in different areas cannot stand in for one another',async t=>{
  const {root,put}=fixture(t)
  put('features/More.stories.tsx',`import {Button} from '../ui/Button'
    export default {component:Button}
    export const Ready={}`)
  put('other/Button.tsx','export const Button=()=> <button/>')
  put('e2e/Fake.tsx','export const Fake=()=> <button/>')
  const {setup:report}=await setup(root)
  const buttons=report.matrix.rows.filter(r=>r.target.endsWith('#Button'))
  assert.equal(buttons.length,2)
  const states=buttons.find(b=>b.target==='ui/Button.tsx#Button')!.states
  assert.equal(states.filter(s=>s.name.startsWith('Ready')).length,2)
  assert.equal(report.counts.targets,4)
  assert.equal(new Set(states.map(s=>s.name)).size,states.length)
})

test('setup keeps a long inventory in disjoint batches and exposes new scope without accepting it',async t=>{
  const {root,put}=fixture(t)
  for (let i=0;i<22;i++) put('ui/Field'+i+'.tsx','export const Field'+i+'=()=> <input/>')
  const r=await setup(root,{write:true})
  assert.equal(r.setup.counts.targets,25)
  assert.ok(r.setup.batches.length>=4)
  assert.equal(new Set(r.setup.batches.flatMap(b=>b.targets)).size,25)
  put('ui/Blocked.tsx','export function Blocked(){ return <button/> }')
  const c=await setup(root)
  assert.equal(c.setup.matrix.rows.length,25)
  assert.equal(c.setup.template?.rows.length,26)
  assert.notEqual(c.setup.scope,c.setup.matrix.scope)
  assert.equal(c.setup.complete,false)
})

test('one exported story cannot stand in for later states and new decisions stay open',async t=>{
  const {root,put}=fixture(t)
  const {matrix,path}=(await setup(root)).setup
  for (const decision of matrix.decisions) decision.resolution='Include every supported target'
  matrix.decisions.push({key:'focus-after-save',resolution:''})
  const button=matrix.rows.find(r=>r.target.endsWith('#Button'))!
  button.states.push({name:'Saving',file:'ui/Button.stories.tsx',omit:'',id:'',expected:''})
  for (const state of button.states) {
    state.id='button--'+state.name.toLowerCase()
    state.expected='Show '+state.name
  }
  put(path,JSON.stringify(matrix))
  const pending=(await setup(root)).setup
  assert.equal(pending.counts.mapped,0)
  assert.deepEqual(pending.openQuestions,['focus-after-save'])
  assert.match(pending.blockers.join(' '),/No Storybook source link for Saving/)
  matrix.decisions.push({key:'scope',resolution:'Leave out the button'})
  put(path,JSON.stringify(matrix))
  assert.ok((await setup(root)).setup.openQuestions.includes('scope'))
})

test('a CSF render linked to a production function counts even for a lowercase HTML renderer',async t=>{
  const {root,put}=fixture(t)
  put('other.js','export function renderCard(){return document.createElement("div")}')
  put('other.stories.js',"import {renderCard} from './other';export default {render:renderCard};export const Ready={}")
  const {plan}=await setup(root)
  assert.deepEqual(plan.find(r=>r.target==='other.js#renderCard')?.existing,[{file:'other.stories.js',name:'Ready'}])
})
