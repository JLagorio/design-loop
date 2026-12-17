import {strict as assert} from 'node:assert'
import {test,type TestContext} from 'node:test'
import {mkdtempSync, mkdirSync,readFileSync, writeFileSync, existsSync,rmSync,readdirSync,symlinkSync,realpathSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {storybook} from '../../packages/storybook/index.js'
import {contracts} from '../../packages/storybook/fixtures.js'

const target='src/Action.tsx#Action'
const component=`import React from 'react'
interface Input { label: string; onClick: () => void; disabled?: boolean; variant?: 'quiet'|'loud'; error?: string }
export function Action({label,onClick,disabled,variant,error}: Input) {
 return <button disabled={disabled} onClick={onClick}>{label}</button>
}`
function rig(t:TestContext) {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'story-fixture-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const path=(file:string)=>join(root,file)
  function put(file:string,source:string) {mkdirSync(dirname(path(file)),{recursive:true});writeFileSync(path(file),source)}
  put('package.json','{"dependencies":{"react":"19.0.0"}}')
  put('src/Action.tsx',component)
  put('src/Page.tsx',"import {Action} from './Action';export const Page=()=> <Action label='never use this real label'/>")
  put('.storybook/main.js',"throw Error('do not run project code')")
  return {root,put,path}
}

test('story plan prioritizes consumers, drafts stay inert and an explicit new story round-trips through discovery',async t=>{
  const {root,path}=rig(t)
  const plan=await storybook(root)
  assert.equal(plan.state,'planned')
  assert.equal(plan.plan[0].target,target)
  assert.deepEqual(plan.plan[0].consumers,['src/Page.tsx'])
  assert.deepEqual(plan.plan[0].missing,['Ready','Disabled','VariantQuiet','VariantLoud','Error','LongLabel'])
  assert.equal(existsSync(path('.design-loop')),false)
  const draft=await storybook(root,{target,stage:true})
  assert.ok('saved' in draft)
  assert.match(draft.saved.path,/^\.design-loop\/storybook\/drafts\/[a-f0-9]+\.txt$/)
  const source=readFileSync(path(draft.saved.path),'utf8')
  assert.match(source,/onClick.*fn\(\)/)
  assert.match(source,/toHaveBeenCalledTimes\(1\)/)
  assert.match(source,/toBeDisabled/)
  assert.doesNotMatch(source,/never use|do not run/)
  assert.equal(existsSync(path(draft.saved.destination)),false)
  const again=await storybook(root,{target,stage:true})
  assert.ok('saved' in again && again.saved.reused)
  const written=await storybook(root,{target,write:true})
  assert.ok('saved' in written)
  assert.equal(written.saved.sha256,draft.saved.sha256)
  assert.equal(readFileSync(path(written.saved.path),'utf8'),source)
  const after=await storybook(root,{target})
  assert.equal(after.plan[0].existing.length,6)
  assert.equal(after.plan[0].missing.length,0)
  assert.equal((await storybook(root,{target,write:true})).ok,false)
  assert.equal(readFileSync(path(written.saved.path),'utf8'),source)
})

test('an existing state in a separate curated story is retained and omitted from the additive draft',async t=>{
  const {root,path,put}=rig(t)
  const previous="import {Action} from './Action'; export default {component:Action}; export const Disabled={args:{disabled:true}}"
  put('src/Actions.stories.tsx',previous)
  const result=await storybook(root,{target,stage:true})
  assert.ok('saved' in result)
  assert.ok(!result.saved.states.includes('Disabled'))
  assert.doesNotMatch(readFileSync(path(result.saved.path),'utf8'),/export const Disabled/)
  assert.equal(readFileSync(path('src/Actions.stories.tsx'),'utf8'),previous)
})

test('unknown props, risky fixtures, non-React projects and missing exports require manual work',async t=>{
  const {root,path,put}=rig(t)
  for(const body of [
    'export function Action(props){return <section/>}',
    'export function Action(props:{data:{id:string}}){return <section/>}',
    'export function Action(props:{password:string}){return <section/>}',
    'export function Action(props:{variant:"short"|"unsafe text"}){return <section/>}',
    'export function Action(props:{onSave:()=>number}){return <section/>}',
    'export function Action(props:{[key:string]:string}){return <section/>}',
    'function Action(){return <section/>}'
  ]) {
    put('src/Action.tsx',body)
    const result=await storybook(root,{target,write:true})
    assert.equal(result.state,'needs-review')
    assert.ok(result.plan[0].blockers.length)
    assert.equal(existsSync(path(result.plan[0].output)),false)
  }
  put('src/Action.tsx',component)
  put('package.json','{"dependencies":{"vue":"3"}}')
  assert.equal((await storybook(root,{target,write:true})).ok,false)
  assert.deepEqual(readdirSync(path('src')).sort(),['Action.tsx','Page.tsx'])
  assert.equal(existsSync(path('.design-loop')),false)
})

test('aliases, default exports, state labels and callback type are derived without evaluating expressions',()=>{
  const text=`type Flags={checked?:boolean, disabled?:boolean}
    type Props=Flags & {label?:React.ReactNode,onChange?:(checked:boolean)=>void}
    export default function Toggle(p:Props){return <input type="checkbox" checked={p.checked}/>}`
  const toggle=contracts('Toggle.tsx',text).get('Toggle')!
  assert.equal(toggle.imported,'default')
  assert.equal(toggle.control,'checkbox')
  assert.deepEqual(toggle.blockers,[])
  assert.deepEqual(toggle.states.map(s=>s.name),['Ready','Checked','Disabled','LongLabel'])
  assert.equal(contracts('View.jsx','function Local(){return <p/>} export {Local as View}').get('Local')!.imported,'View')
})

test('ambiguous options, linked outputs and unknown targets cannot create or replace files',async t=>{
  const {root,path,put}=rig(t)
  await assert.rejects(storybook(root,{stage:true}),/Select/)
  await assert.rejects(storybook(root,{target,write:true,build:'index'}),/Choose exactly one/)
  await assert.rejects(storybook(root,{target,stage:true,write:true}),/Choose exactly one/)
  await assert.rejects(storybook(root,{target:'../other#Action',write:true}),/exact target/)
  await assert.rejects(storybook(root,{target,ids:['one'],compile:true}),/existing selection/)
  await assert.rejects(storybook(root,{target,compile:true}),/Write the generated stories/)
  await assert.rejects(storybook(root,{ids:[]}),/Browser options/)
  put('existing.md','owner')
  symlinkSync(path('existing.md'),path('src/Action.design-loop.stories.tsx'))
  await assert.rejects(storybook(root,{target,write:true}),/Preserve any existing/)
  assert.equal(readFileSync(path('existing.md'),'utf8'),'owner')
  mkdirSync(path('.design-loop'))
  symlinkSync(path('src'),path('.design-loop/storybook'),'dir')
  await assert.rejects(storybook(root,{target,stage:true}),/without links/)
  assert.ok(!existsSync(path('src/drafts')))
})

test('compile is opt-in, never uses a stale index and reports a failed local build without leaking its output',async t=>{
  const {root,path,put}=rig(t)
  put('node_modules/storybook/package.json','{"name":"storybook","bin":"./build.cjs","version":"11.0.0"}')
  put('node_modules/storybook/build.cjs',`
    if(process.argv[2]!=='build' || process.env.STORYBOOK_DISABLE_TELEMETRY!=='1') process.exit(66)
    console.error('redact private output')
    process.exit(17)
  `)
  put('storybook-static/index.json','{"v":5,"entries":{}}')
  assert.equal((await storybook(root)).state,'planned')
  assert.equal(existsSync(path('.design-loop')),false)
  const result=await storybook(root,{compile:true})
  assert.equal(result.ok,false)
  assert.equal(result.state,'build-failed')
  assert.ok('buildRun' in result)
  assert.equal(result.buildRun?.code,17)
  assert.doesNotMatch(JSON.stringify(result),/redact private output/)
  const second=await storybook(root,{compile:true})
  assert.ok('buildRun' in second)
  assert.notEqual(second.buildRun?.build,result.buildRun?.build)
  put('node_modules/storybook/package.json','{"name":"storybook","bin":"../escape.js","version":"11.0.0"}')
  await assert.rejects(storybook(root,{compile:true}),/relative path/)
})

test('target verification demands all generated IDs and checks index ownership before starting Chromium',async t=>{
  const {root,put}=rig(t)
  put('src/Action.tsx','export function Action(){return <p>OK</p>}')
  const r=await storybook(root,{target,write:true})
  assert.ok('saved' in r)
  const text=readFileSync(resolve(root,r.saved.path),'utf8')
  const id=/id: "([^"]+)"/.exec(text)![1]+'--ready'
  const build='storybook-static'
  put(build+'/iframe.html','<html></html>')
  put(build+'/index.json',JSON.stringify({v:5,entries:{}}))
  await assert.rejects(storybook(root,{target,build}),/Unknown Storybook story/)
  put(build+'/index.json',JSON.stringify({v:5,entries:{[id]:{id,type:'story',importPath:'./other.js'}}}))
  await assert.rejects(storybook(root,{target,build}),/does not belong/)
})
