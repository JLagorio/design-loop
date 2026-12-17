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
import { notes } from '../../packages/init/notes.js'
import type { Baseline, Finding } from '../../packages/init/types.js'
import { profile } from '../../packages/profile/index.js'

function render(t:TestContext, input:Record<string,string>) {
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
    areas,coverageDetail:coverage,counts:snapshot.counts,stack:project.stack,appRoots:project.appRoots,
    backend:project.backend,storybook:project.storybook,stages:[],findings:ranked,limits:snapshot.limits,next:'',
    stats:{components:components.stats,styles:styles.stats,architecture:architecture.stats,profile:project.stats}
  }
  const output = notes(data,snapshot,project,files)
  assert.deepEqual(notes(data,snapshot,project,new Map([...files].reverse())),output)
  assert.deepEqual(Object.keys(output).sort(),['ARCHITECTURE.md','DESIGN.md','DOMAIN.md','NAVIGATION.md','PRODUCT.md','WORKFLOWS.md'])
  return output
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
  assert.match(output['WORKFLOWS.md'].split('\n- ')[1],/src\/pages\//)
  assert.match(output['WORKFLOWS.md'],/onSubmit.*src\/pages\/orders.tsx:4.*Interrupt submission/)
  assert.match(output['WORKFLOWS.md'],/onChange.*src\/pages\/shipping.tsx:2.*validation/)
  assert.match(output['NAVIGATION.md'],/\/orders.*src\/pages\/orders.tsx:1/)
  assert.match(output['NAVIGATION.md'],/\/shipping.*src\/pages\/shipping.tsx:1/)
  assert.doesNotMatch(Object.values(output).join(''),/Bogus|Fake|Misleading|CONTENT-MARKER|SENSITIVE-DATA/)
})

test('a busy feature cannot push unrelated route candidates out of the workflow summary', t=>{
  const pages:Record<string,string> = {'src/pages/wallet/index.tsx':'export default function Wallet(){return <div/>}'}
  for (let i=0;i<30;i++) pages['src/pages/catalog/p'+i+'.tsx']='export default function Page(){return <div/>}'
  const output = render(t,pages)
  assert.match(output['WORKFLOWS.md'],/\/wallet/)
  assert.match(output['NAVIGATION.md'],/\/wallet/)
  assert.match(output['NAVIGATION.md'],/entries omitted/)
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
