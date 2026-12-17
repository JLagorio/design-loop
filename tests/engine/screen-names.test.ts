import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {test,type TestContext} from 'node:test'
import {initialize} from '../../packages/init/index.js'

async function generate(t:TestContext,files:Record<string,string>) {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'dl-screen-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for (const [file,body] of Object.entries(files)) {
    mkdirSync(dirname(join(root,file)),{recursive:true})
    writeFileSync(join(root,file),body)
  }
  const {workflow}=await initialize(root)
  const read=(path:string)=>readFileSync(join(root,'.design-loop',path),'utf8')
  const screens=(path:string)=>workflow.traces.find(trace=>trace.routes.includes(path))?.screens
  return {read,screens}
}

test('a local control before the default page never names the product or workflow surface',async t=>{
  const {read,screens}=await generate(t,{
    'src/app/(account)/settings/page.tsx':`
      export function QuietButton(){return <button/>}
      export default function Settings(){return <section onClick={open}><QuietButton/></section>}
    `
  })
  assert.deepEqual(screens('/settings'),['Settings','QuietButton'])
  for (const name of ['PRODUCT','WORKFLOWS']) {
    const body=read('reports/current/'+name+'.md')
    assert.match(body,/`\/settings` · `Settings`/)
    assert.doesNotMatch(body,/`\/settings` · `QuietButton`/)
  }
  const registry=JSON.parse(read('intelligence/component-registry.json'))
  assert.deepEqual(registry.components.map((c:{name:string})=>c.name).sort(),['QuietButton','Settings'])
})

test('resolved bindings take precedence over filename and suffix matches, including aliases and barrels',async t=>{
  const {screens}=await generate(t,{
    'src/pages/Billing.tsx':`
      export function Billing(){return <i/>}
      const Invoices=()=> <section/>
      export {Invoices as default}
    `,
    'src/app/edit/page.tsx':`
      export function HelperForm(){return <form/>}
      const Preferences=()=> <section/>
      export default (Preferences satisfies React.FC)
    `,
    'src/app/orders/page.tsx':`
      export const QuickView=()=> <i/>
      export default class Orders extends React.Component {render(){return <main/>}}
    `,
    'src/app/account/page.tsx':`
      export const HelperDialog=()=> <aside/>
      export {Account as default} from '../../views/index'
    `,
    'src/views/index.ts':"export {default as Account} from './Owner'",
    'src/views/Owner.tsx':'export default function Owner(){return <main/>}',
  })
  assert.equal(screens('/Billing')?.[0],'Invoices')
  assert.equal(screens('/edit')?.[0],'Preferences')
  assert.equal(screens('/orders')?.[0],'Orders')
  assert.equal(screens('/account')?.[0],'Owner')
})

test('anonymous default pages retain the path without presenting a helper as the page',async t=>{
  const {read,screens}=await generate(t,{
    'app/help/page.tsx':'export const HelpDialog=()=> <aside/>; export default () => <main/>'
  })
  assert.deepEqual(screens('/help'),[])
  for (const name of ['PRODUCT','WORKFLOWS']) {
    const body=read('reports/current/'+name+'.md')
    assert.match(body,/`\/help`/)
    assert.doesNotMatch(body,/`\/help` · `HelpDialog`/)
  }
})
