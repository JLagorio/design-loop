import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { scanProduct } from '../../packages/core/index.js'
import { scan } from '../../packages/discovery/source.js'
import { analyzeArchitecture } from '../../packages/frontend/architecture.js'
import { analyzeComponents } from '../../packages/frontend/components.js'
import { analyzeStyles } from '../../packages/frontend/styles.js'
import { planBreadth } from '../../packages/init/breadth.js'
import { areaNotePath, areaNotes, notes } from '../../packages/init/notes.js'
import { traceWorkflows } from '../../packages/init/traces.js'
import type { Baseline, Finding } from '../../packages/init/types.js'
import { profile } from '../../packages/profile/index.js'

function generate(t:TestContext, input:Record<string,string>, withTraces=true, prepare?:(workflow:ReturnType<typeof traceWorkflows>)=>void) {
  const root = mkdtempSync(join(tmpdir(),'dl-docs-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for (const [file,source] of Object.entries(input)) {
    mkdirSync(dirname(join(root,file)),{recursive:true})
    writeFileSync(join(root,file),source)
  }
  const snapshot = scanProduct(root)
  const {files,coverage} = scan(root)
  const project = profile(root,snapshot)
  const components = analyzeComponents(files,snapshot)
  const styles = analyzeStyles(files,snapshot)
  const architecture = analyzeArchitecture(files,snapshot)
  const findings:Finding[] = components.findings.map(f=>({...f,category:'components'}))
  const {areas,findings:ranked} = planBreadth(files,snapshot,findings)
  const data:Baseline = {
    version:1,engine:snapshot.engine,sourceDigest:snapshot.sourceDigest,digest:'c'.repeat(64),
    areas,workflow:withTraces?traceWorkflows(files,snapshot):undefined,coverageDetail:coverage,counts:snapshot.counts,stack:project.stack,appRoots:project.appRoots,
    backend:project.backend,storybook:project.storybook,stages:[],findings:ranked,limits:snapshot.limits,next:'',
    stats:{components:components.stats,styles:styles.stats,architecture:architecture.stats,profile:project.stats}
  }
  if (data.workflow) prepare?.(data.workflow)
  const output = notes(data,snapshot,project,files)
  assert.deepEqual(notes(data,snapshot,project,new Map([...files].reverse())),output)
  assert.deepEqual(Object.keys(output).sort(),['ARCHITECTURE.md','DESIGN.md','DOMAIN.md','NAVIGATION.md','PRODUCT.md','WORKFLOWS.md'])
  const details = areaNotes(data,snapshot,project,files)
  assert.deepEqual(areaNotes(data,snapshot,project,new Map([...files].reverse())),details)
  assert.equal(Object.keys(details).length,areas.length)
  for (const {id} of areas) {
    const path = areaNotePath(id)
    assert.ok(output['PRODUCT.md'].includes(']('+path+')'))
    assert.ok(details[path].includes('[Product](../PRODUCT.md)'))
  }
  return {output,details}
}
function render(t:TestContext, input:Record<string,string>) {
  return generate(t,input).output
}

test('the six product notes cite multiple areas, data types, token names and observed event locations', t=>{
  const output = render(t,{
    'package.json':JSON.stringify({dependencies:{react:'19'}}),
    'src/pages/orders.tsx':"import {Button} from '../ui/Button'\nexport function Orders() {\n  const [cart,setCart] = useState([])\n  return <form onSubmit={save}><Button /></form>\n}",
    'src/pages/shipping.tsx':'export function Shipping() {\n  return <input onChange={edit} value="SENSITIVE-DATA"/>\n}',
    'src/ui/Button.tsx':'export const Button = () => <button>CONTENT-MARKER</button>',
    'src/types/Order.ts':'export interface Order { quantity:number }',
    'src/colors.css':':root { --accent: #000; }',
    'src/pages/__fixtures__/Bogus.tsx':'export const Fake = () => <section/>',
    'src/Example.stories.tsx':'export const Misleading = () => <section/>'
  })
  assert.match(output['PRODUCT.md'],/React/)
  assert.match(output['PRODUCT.md'],/src\/pages\/shipping/)
  assert.match(output['DESIGN.md'],/--accent.*src\/colors.css:1/)
  assert.match(output['DESIGN.md'],/Button.*src\/ui\/Button.tsx:1/)
  assert.match(output['ARCHITECTURE.md'],/src\/ui\/Button.tsx.*src\/pages\/orders.tsx/)
  assert.match(output['DOMAIN.md'],/Order.*src\/types\/Order.ts:1/)
  assert.match(output['DOMAIN.md'],/cart.*src\/pages\/orders.tsx:3/)
  assert.match(output['WORKFLOWS.md'],/src\/pages\//)
  assert.match(output['WORKFLOWS.md'],/onSubmit.*save.*src\/pages\/orders.tsx:4/)
  assert.match(output['WORKFLOWS.md'],/onChange.*edit.*src\/pages\/shipping.tsx:2/)
  assert.match(output['NAVIGATION.md'],/\/orders.*src\/pages\/orders.tsx:1/)
  assert.match(output['NAVIGATION.md'],/\/shipping.*src\/pages\/shipping.tsx:1/)
  assert.doesNotMatch(Object.values(output).join(''),/Bogus|Fake|Misleading|CONTENT-MARKER|SENSITIVE-DATA/)
})

test('a busy feature cannot push unrelated route candidates out of the workflow summary', t=>{
  const pages:Record<string,string> = {'src/pages/wallet/index.tsx':'export default function Wallet(){return <div/>}'}
  for (let i=0;i<30;i++) pages['src/pages/catalog/p'+i+'.tsx']='export default function Page(){return <div/>}'
  const {output,details} = generate(t,pages)
  const path=areaNotePath('src/pages/catalog')
  assert.ok(output['WORKFLOWS.md'].includes(path))
  assert.match(output['WORKFLOWS.md'],/\/wallet/)
  assert.match(output['NAVIGATION.md'],/\/wallet/)
  for (let i=0;i<30;i++) {
    assert.ok(output['NAVIGATION.md'].includes('/catalog/p'+i+'.tsx'))
    assert.ok(details[path].includes('/catalog/p'+i+'.tsx'))
  }
})

test('sparse repositories expose uncertainty and actionable next checks instead of inventing an app', t=>{
  const output = render(t,{'Cargo.toml':'[package]','src/main.rs':'fn main(){}'})
  assert.match(output['PRODUCT.md'],/Cargo.toml/)
  assert.match(output['ARCHITECTURE.md'],/Rust.*1 file/)
  assert.match(output['DOMAIN.md'],/No model declarations resolved/)
  assert.match(output['WORKFLOWS.md'],/No routes, views or event signals/)
  assert.match(output['DESIGN.md'],/Freshness and rendering remain unverified/)
  assert.match(output['NAVIGATION.md'],/No supported path declarations/)
  for (const doc of Object.values(output)) {
    assert.match(doc,/0 of 0 enumerated source files/)
    assert.doesNotMatch(doc,/undefined|NaN|null/)
  }
})

test('file names cannot inject executable HTML or end Markdown code spans', t=>{
  const name = 'src/pages/' + String.fromCharCode(96) + '<img src=x>.tsx'
  const output = render(t,{[name]:'export function View(){return <main/>}'})
  assert.match(output['NAVIGATION.md'],/‹img src=x›/)
  for (const doc of Object.values(output)) assert.doesNotMatch(doc,/<img/)
})

test('task notes connect handlers, recovery, nested controls, storage and specific test evidence', t=>{
  const {output,details} = generate(t,{
    'src/pages/invoices.tsx':"import {InvoiceForm} from '../features/billing/InvoiceForm'\nexport function Invoices(){return <InvoiceForm/>}",
    'src/features/billing/InvoiceForm.tsx':[
      "import {Button} from '../../ui/Button'",
      "import {saveInvoice} from './persist'",
      "const cancelDraft=()=>{}",
      "export function InvoiceForm(){",
      "  const [draft,setDraft]=useState('PRIVATE-LABEL')",
      "  return <form onSubmit={saveInvoice} onReset={cancelDraft}><Button/></form>}"
    ].join('\n'),
    'src/features/billing/persist.ts':"export function saveInvoice(){localStorage.setItem('PRIVATE-KEY','PRIVATE-PAYLOAD')}",
    'src/ui/Button.tsx':'export const Button=()=> <button>PRIVATE-TEXT</button>',
    'tests/invoices.spec.ts':"page.goto('/invoices')",
    'tests/billing.spec.ts':"import {saveInvoice} from '../src/features/billing/persist'"
  })
  const invoice = details[areaNotePath('src/pages/invoices')]
  for (const doc of [output['WORKFLOWS.md'],invoice]) {
    assert.match(doc,/Invoices/)
    assert.match(doc,/onSubmit.*saveInvoice.*InvoiceForm.tsx:6/)
    assert.match(doc,/localStorage.setItem.*persist.ts:1/)
    assert.match(doc,/onReset.*cancelDraft.*InvoiceForm.tsx:6/)
    assert.match(doc,/draft.*InvoiceForm.tsx:5/)
    assert.match(doc,/Button.*ui\/Button.tsx:1/)
    assert.match(doc,/invoices.spec.ts:1.*route visit/i)
    assert.match(doc,/billing.spec.ts:1.*write module/i)
    assert.doesNotMatch(doc,/Confirm the entry point|Interrupt submission|tests? passed|PRIVATE-/i)
  }
  assert.match(output['ARCHITECTURE.md'],/InvoiceForm.tsx.*persist.ts/)
  assert.match(output['NAVIGATION.md'],/\/invoices.*Invoices/)
  assert.match(output['DOMAIN.md'],/draft.*InvoiceForm.tsx:5/)
  assert.match(details[areaNotePath('src/ui')],/InvoiceForm.tsx/)
  assert.doesNotMatch(Object.values({...details,...output}).join(''),/PRIVATE-/)
})

test('area pages include non-UI sources and distinct bounded destinations even for unusual names', t=>{
  const {details} = generate(t,{
    'src/Editor.tsx':'export const Editor=()=> <form/>',
    'src/Editor.module.css':':root{--editor-size:12px}',
    'src/features/A B/types.ts':'export type RecordId=string',
    'src/features/a-b/types.ts':'export type OrderId=number',
    'src/features/你好/types.ts':'export interface PageInfo {size:number}'
  })
  assert.equal(Object.keys(details).length,4)
  assert.match(details[areaNotePath('src/Editor')],/--editor-size/)
  assert.match(details[areaNotePath('src/features/A B')],/RecordId/)
  assert.match(details[areaNotePath('src/features/a-b')],/OrderId/)
  assert.match(details[areaNotePath('src/features/你好')],/PageInfo/)
  for (const id of ['..','src/你好','CON','src/a'.repeat(50),'x](javascript:bad)']) {
    assert.match(areaNotePath(id),/^areas\/[a-z0-9-]{1,52}-[a-f0-9]{12}\.md$/)
  }
})

test('legacy input without traces never invents event relationships or outcomes', t=>{
  const {output} = generate(t,{
    'src/pages/start.tsx':'export function Start(){return <button onClick={begin}/>}'
  },false)
  assert.match(output['WORKFLOWS.md'],/onClick.*start.tsx:1/)
  assert.doesNotMatch(output['WORKFLOWS.md'],/begin|Confirm the entry point|undefined/)
})

test('links point to scanned files and repeated compositions name their actual consumers and stories',t=>{
  const {output,details}=generate(t,{
    'src/pages/reports.tsx':"import {Badge,Button} from '../ui/Widgets'; export function Reports(){return <Badge><Button onClick={refresh}/></Badge>}",
    'src/pages/folder (list)/index.tsx':"import {Badge,Button} from '../../ui/Widgets'; export function Folders(){return <Button><Badge/></Button>}",
    'src/ui/Widgets.tsx':"export const Button=()=> <button/>; export const Badge=()=> <div/>",
    'src/ui/Widgets.stories.tsx':"import {Button} from './Widgets';export default {component:Button};export const Primary={}",
    'src/pages/evil](bad)<b>.tsx':"export const Unsafe=()=> <form/>"
  })
  assert.ok(output['WORKFLOWS.md'].includes('](../src/pages/folder%20%28list%29/index.tsx#L1)'))
  assert.ok(output['WORKFLOWS.md'].includes('](../src/ui/Widgets.tsx#L1)'))
  assert.ok(details[areaNotePath('src/pages/reports')].includes('](../../src/ui/Widgets.tsx#L1)'))
  assert.doesNotMatch(output['WORKFLOWS.md'],/\]\(\.\.\/src\/pages\/evil|<b>/)
  assert.match(output['DESIGN.md'],/Together in .*folder .*reports.tsx/)
  assert.match(output['DESIGN.md'],/Button.*1 linked story.*Widgets.stories.tsx:1/)
  assert.match(output['ARCHITECTURE.md'],/src\/ui.*2 incoming dependencies.*src\/pages\/reports/)
})

test('desktop handlers, same-line writes and gaps stay distinct from native behavior',t=>{
  const {output,details}=generate(t,{
    'package.json':JSON.stringify({dependencies:{'@tauri-apps/api':'2'}}),
    'src/App.tsx':[
      "import {invoke} from '@tauri-apps/api/core'",
      "function saveDraft(){sessionStorage.setItem('never-store','value')}",
      "function resetDraft(){sessionStorage.removeItem('never-store')}",
      "function sendFeedback(){invoke('never-store')}",
      "export function App(){return <><button onClick={saveDraft}/><button onClick={resetDraft}/><button onClick={sendFeedback}/></>}"
    ].join('\n')
  })
  const workflow=output['WORKFLOWS.md']
  assert.match(workflow,/Action .*saveDraft.*sessionStorage.setItem/)
  assert.match(workflow,/Possible alternate path .*resetDraft.*sessionStorage.removeItem/)
  assert.match(workflow,/Action .*sendFeedback/)
  assert.doesNotMatch(workflow,/saveDraft.*sessionStorage.removeItem|sendFeedback.*sessionStorage|never-store/)
  assert.match(output['ARCHITECTURE.md'],/Tauri.*Native command behavior.*unverified/)
  assert.match(Object.values(details).join(''),/Evidence gaps/)
})

test('repeated anonymous controls collapse into counts while named inline calls remain visible',t=>{
  const controls=Array.from({length:250},()=>'<button onClick={()=>{if(ready){open()}}}/>').join('\n')
  const {output,details}=generate(t,{
    'src/pages/items.tsx':'export function Items(){return <><button onClick={()=>saveDraft()}/>'+controls+'</>}'
  })
  const page=details[areaNotePath('src/pages/items')]
  for (const doc of [output['WORKFLOWS.md'],page]) {
    assert.match(doc,/onClick.*calls .*saveDraft/)
    assert.match(doc,/onClick. × 250/)
    assert.match(doc,/intelligence\/workflow-traces.json/)
    assert.ok(doc.length<4000)
  }
})

test('native command candidates stay separate from writes and only known frontend sources become links',t=>{
  const {output,details}=generate(t,{
    'src/pages/preferences.tsx':"import {load} from '../bridge';export function Preferences(){return <button onClick={load}/>}",
    'src/bridge.ts':"import {invoke} from '@tauri-apps/api/core'; export function load(){invoke('list_preferences',{key:'USER-PAYLOAD'})}"
  },true,workflow=>{
    for (const call of [...workflow.nativeCalls,...workflow.traces.flatMap(t=>t.nativeCalls)])
      call.targets=[{file:'src-tauri/src/commands.rs',line:47}]
  })
  for (const doc of [output['WORKFLOWS.md'],details[areaNotePath('src/pages/preferences')]]) {
    assert.match(doc,/onClick.*load.*Native call.*list_preferences.*bridge.ts:1.*Rust candidate.*commands.rs:47/)
    assert.doesNotMatch(doc,/USER-PAYLOAD|commands.rs#L47/)
  }
  assert.match(output['WORKFLOWS.md'],/0 with a write path/)
  assert.match(output['ARCHITECTURE.md'],/1 native call site/)
})

test('multiple controls reaching the same native site share one cited command path',t=>{
  const {output}=generate(t,{
    'src/App.tsx':"import {invoke} from '@tauri-apps/api/core'; function persist(){invoke('save_prefs')} export function App(){return <><button onClick={persist}/><form onSubmit={persist}/></>}"
  })
  assert.match(output['WORKFLOWS.md'],/Native call .*save_prefs.*2 observed paths/)
  assert.equal(output['WORKFLOWS.md'].match(/Native call .*save_prefs/g)?.length,1)
})

test('desktop selection conditions connect the source and target areas without fabricating a URL', t=>{
  const {output,details}=generate(t,{
    'package.json':JSON.stringify({dependencies:{'@tauri-apps/api':'2'}}),
    'src/App.tsx':"import {InboxPage} from './pages/InboxPage'\nexport function App({selection}){switch(selection.kind){case 'inbox': return <InboxPage/>}}",
    'src/pages/InboxPage.tsx':'export const InboxPage=()=> <article/>'
  })
  assert.match(output['NAVIGATION.md'],/0 route candidates/)
  for (const doc of [output['NAVIGATION.md'],details[areaNotePath('src')],details[areaNotePath('src/pages/InboxPage')]]) {
    assert.match(doc,/selection.kind.*inbox.*App.tsx:2.*InboxPage.*InboxPage.tsx:1/)
  }
  assert.doesNotMatch(output['NAVIGATION.md'],/\x60\/InboxPage\x60/)
})
