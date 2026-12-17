import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { scanProduct } from '../../packages/core/index.js'
import { planBreadth } from '../../packages/init/breadth.js'
import type { Finding } from '../../packages/init/types.js'

function app(t:TestContext, sources:Record<string,string>, findings:Finding[]) {
  const root = mkdtempSync(join(tmpdir(),'areas-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for (const [file,source] of Object.entries(sources)) {
    mkdirSync(dirname(join(root,file)),{recursive:true})
    writeFileSync(join(root,file),source)
  }
  const snapshot = scanProduct(root)
  const files = Object.entries(sources)
  const result = planBreadth(new Map(files),snapshot,findings)
  assert.deepEqual(result,planBreadth(new Map(files.reverse()),snapshot,findings))
  assert.deepEqual(result.findings.slice(0,result.top.length),result.top)
  assert.equal(result.findings.length,findings.length)
  assert.deepEqual(result.areas.flatMap(a=>a.reviewFiles).sort(),result.reviewFiles)
  assert.ok(result.top.length<=6 && result.reviewFiles.length<=32)
  assert.ok(result.top.every(f=>result.reviewFiles.includes(f.file)))
  assert.ok(result.areas.every(a=>a.representatives.length<=3 && a.leading.length<=3))
  return result
}
const view = 'export const View=()=> <section/>'
const issue = (file:string, rule:string, category:Finding['category']='design',severity:Finding['severity']='warning'):Finding =>
  ({file,line:1,rule,category,severity,message:'Signal',confidence:'medium',action:'Check locally'})

test('hundreds of repeated concerns cannot consume the whole summary, report or reviewer packet', t=>{
  const first = 'src/features/archive/History.tsx'
  const duplicate = Array.from({length:420},(_,i)=>({...issue(first,'focus','design','error'),line:i+1}))
  const sources:Record<string,string> = {
    [first]:view,
    'src/features/queue/Queue.tsx':view,
    'src/features/queue/status.css':'a { color: red }',
    'src/features/planning/Overview.tsx':view,
    'src/pages/Inbox.tsx':view,
    'src/ui/Button.tsx':view,
    'src/features/people/Person.tsx':view,
    'src/screens/Preferences.tsx':view
  }
  for (let i=0;i<60;i++) sources['src/features/archive/Summary'+i+'.tsx']=view
  const findings = [
    ...duplicate,
    {...issue(first,'override','styles'),line:421},
    issue('src/features/queue/Queue.tsx','focus'),
    issue('src/features/queue/status.css','override','styles'),
    issue('src/features/planning/Overview.tsx','cycle','architecture'),
    issue('src/pages/Inbox.tsx','contrast'),
    {...issue('src/features/people/Person.tsx','reuse','components'),related:[{file:'src/ui/Button.tsx',line:1}]},
    issue('src/screens/Preferences.tsx','spacing','styles','info')
  ]
  const result = app(t,sources,findings)
  assert.equal(result.top[0].severity,'error')
  assert.equal(new Set(result.top.map(f=>f.area)).size,6)
  assert.equal(new Set(result.top.map(f=>f.category)).size,4)
  assert.equal(result.findings.filter(f=>f.severity==='error').length,420)
  assert.deepEqual(new Set(result.findings.map(f=>f.line)),new Set(findings.map(f=>f.line)))
  assert.ok(result.reviewFiles.includes('src/ui/Button.tsx'))
  assert.ok(result.areas.every(a=>a.reviewFiles.length>0))
  assert.ok(result.areas.some(a=>a.id==='src/features/archive' && a.findings===421 && a.files===61))
  assert.ok(result.areas.some(a=>a.id==='src/features/queue' && a.files===2))
  assert.ok(result.areas.some(a=>a.id==='src/pages/Inbox' && a.routes===1))
  assert.ok(findings.every(f=>!('area' in f)))
})

test('isolates workspace and flat screen names and pairs stylesheet modules with views', t=>{
  const files = ['apps/mobile/src/Orders.tsx','apps/web/src/Orders.tsx','apps/web/src/Profile.tsx',
    'src/ui/features/shipping/Index.tsx','src/ui/features/billing/Index.tsx','src/app/(main)/orders/page.tsx',
    'src/app/(main)/settings/page.tsx','Solo.tsx','Panel.tsx']
  const styles = 'apps/web/src/Orders.module.css'
  const result = app(t,{...Object.fromEntries(files.map(f=>[f,view])),[styles]:'.row {color: red}'},
    files.map(f=>issue(f,'focus')))
  assert.equal(result.areas.length,files.length)
  const orders = result.areas.find(a=>a.id==='apps/web/src/Orders')!
  assert.equal(orders.files,2)
  assert.equal(orders.uiFiles,2)
  assert.equal(orders.components,1)
  assert.ok(orders.representatives.includes(styles))
  assert.ok(result.areas.some(a=>a.id==='apps/mobile/src/Orders'))
  assert.equal(new Set(result.top.map(f=>f.area)).size,6)
  assert.ok(result.areas.every(a=>a.reviewFiles.length))
})

test('single-screen summaries rotate concerns and keep repeated findings in the backlog',t=>{
  const single = 'src/features/checkout/Card.tsx'
  const result = app(t,{[single]:view},[issue(single,'focus'),issue(single,'focus'),issue(single,'contrast'),
    issue(single,'cycle','architecture'),issue(single,'inline','styles')])
  assert.equal(result.areas.length,1)
  assert.deepEqual(result.top.map(f=>f.rule),['focus','cycle','inline','contrast'])
  assert.equal(result.areas[0].findings,5)
  assert.deepEqual(result.reviewFiles,[single])
  assert.equal(result.findings.length,5)
})

test('tests, fixtures, previews, empty files, and static shells cannot stand in for production screens',t=>{
  const excluded = ['src/examples/Catalog.tsx','src/__fixtures__/Panel.tsx','src/mocks/Panel.tsx','src/demo/Demo.tsx',
    'src/test/Preview.tsx','src/Card.stories.tsx','src/Card.spec.tsx','src/Detail.test.tsx']
  const result = app(t,{
    ...Object.fromEntries(excluded.map(file=>[file,view])),
    'index.html':'<html><body><div id="root"></div></body></html>',
    'src/empty.tsx':' ',
    'src/service.ts':'export const below=(x:number)=>x<3'
  },excluded.map(file=>issue(file,'focus')))
  assert.equal(result.areas.length,1)
  assert.equal(result.areas[0].uiFiles,0)
  assert.equal(result.areas[0].findings,0)
  assert.deepEqual(result.reviewFiles,['src/service.ts'])
  assert.deepEqual(result.top,[])
  assert.ok(result.findings.every(f=>!f.area))
  const none = app(t,{'test/a.tsx':view},[])
  assert.deepEqual(none.areas,[])
  assert.deepEqual(none.reviewFiles,[])
})

test('a review sample has a hard file limit, exposes omissions and reaches sibling apps', t=>{
  const sources:Record<string,string> = {}
  for (let i=0;i<90;i++) sources['apps/alpha/src/features/task-'+i+'/Panel.tsx']=view
  sources['apps/omega/src/screens/Settings.tsx']=view
  sources['packages/widgets/src/ui/Button.tsx']=view
  const result = app(t,sources,[])
  assert.equal(result.areas.length,92)
  assert.equal(result.reviewFiles.length,32)
  assert.ok(result.reviewFiles.includes('apps/omega/src/screens/Settings.tsx'))
  assert.ok(result.reviewFiles.includes('packages/widgets/src/ui/Button.tsx'))
  assert.equal(result.areas.filter(a=>a.reviewFiles.length===0).length,60)
  assert.match(result.limits.join(' '),/60 .*32-file/)
  assert.deepEqual(result.top,[])
})

test('broad repetitive warnings cannot crowd out a different concern or equivalent sibling app finding',t=>{
  const sources:Record<string,string> = {}
  const warnings:Finding[]=[]
  for (let i=0;i<20;i++) {
    const path = 'apps/alpha/src/features/surface-'+i+'/Page.tsx'
    sources[path]=view
    warnings.push(issue(path,'unresolved-import','discovery'))
  }
  const css = 'apps/alpha/src/styles/treatment.css'
  const other = 'apps/zeta/src/pages/Pricing.tsx'
  Object.assign(sources,{[css]:'.row { color:red }',[other]:view})
  const result = app(t,sources,[...warnings,issue(other,'unresolved-import','discovery'),issue(css,'spacing','styles','info')])
  assert.ok(result.top.some(f=>f.file===css))
  assert.ok(result.top.some(f=>f.file===other))
})
