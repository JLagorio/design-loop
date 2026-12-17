import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { analyze } from '../../packages/discovery/index.js'
import { boundedFindings } from '../../packages/discovery/findings.js'
import { auditDesign } from '../../packages/design/index.js'
import { analyzeComponents } from '../../packages/frontend/components.js'
import { analyzeStyles } from '../../packages/frontend/styles.js'
import { analyzeArchitecture } from '../../packages/frontend/architecture.js'

function project(t:TestContext, files:Map<string,string>) {
  const root = mkdtempSync(join(tmpdir(),'finding-budget-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for (const [path,source] of files) {
    mkdirSync(dirname(join(root,path)),{recursive:true})
    writeFileSync(join(root,path),source)
  }
  return root
}

test('a noisy control in one feature cannot starve five later areas', t=>{
  const button = '<button className="rounded-md px-5 bg-purple-500">Apply</button>'
  const file = (name:string) => 'src/features/'+name+'/Page.tsx'
  const page = (n:number)=>'export const Panel = () => <div>'+button.repeat(n)+'</div>'
  const files = new Map([['src/ui/Button.tsx','export const Button = props => <button {...props}/>'],
    [file('alpha'),page(300)]])
  const late = ['details','editor','library','orders','search'].map(file)
  for (const path of late) files.set(path,page(1))
  const graph = analyze(project(t,files))
  const result = analyzeComponents(files,graph)
  assert.equal(result.stats.reuseCandidates,305)
  assert.equal(result.findings.length,250)
  assert.ok(result.limits.includes('Component findings limited to 250 groups'))
  for (const path of late) assert.ok(result.findings.some(f=>f.file===path && f.rule==='shared-control-bypass'))
})

test('stylesheet and design budgets retain later findings after repeated compaction', t=>{
  const noisy = 'src/features/alpha/list.css'
  const quiet = 'src/features/zeta/list.css'
  const contents = (n:number)=>Array.from({length:n},(_,i)=>'.row'+i+':focus{outline:none}.row'+i+'{padding:2px!important;margin:4px!important;border-radius:8px!important}').join('\n')
  const files = new Map([[noisy,contents(3200)],[quiet,contents(1)]])
  const styles = analyzeStyles(files,{nodes:[],edges:[]})
  const design = auditDesign(project(t,files))
  assert.equal(styles.stats.importantDeclarations,3201*3)
  assert.equal(styles.findings.length,1000)
  assert.equal(design.findings.length,1000)
  assert.ok(styles.limits.includes('Style finding budget reached'))
  assert.ok(design.limits.includes('Finding budget reached (1000)'))
  assert.ok(styles.findings.some(f=>f.file===quiet && f.rule==='style.important'))
  assert.ok(design.findings.some(f=>f.file===quiet && f.rule==='design.focus'))
})

test('late architecture warnings survive a busy area',()=>{
  const card = (i:number)=>'export function Card'+i+'(){ fetch("/local"); return <article/> }'
  const result = analyzeArchitecture(new Map([['src/shared/List.tsx',Array.from({length:550},(_,i)=>card(i)).join('\n')],
    ['src/ui/Panel.tsx',card(1)]]),{nodes:[],edges:[]})
  assert.equal(result.stats.sharedWithIO,551)
  assert.equal(result.findings.length,500)
  assert.ok(result.limits.includes('Architecture findings limited to 500'))
  assert.ok(result.findings.some(f=>f.file==='src/ui/Panel.tsx'))
})

test('discovery budget retains a late unsupported file after unresolved imports', t=>{
  const root = project(t,new Map([['src/features/alpha/List.tsx','import "./unknown"\n'.repeat(1220)],
    ['src/features/zeta/Card.tsx','export const bad = <']]))
  const graph = analyze(root)
  assert.equal(graph.findings.length,1000)
  assert.ok(graph.limits.includes('Finding budget reached'))
  assert.ok(graph.findings.some(f=>f.file==='src/features/zeta/Card.tsx' && f.rule==='unsupported-script'))
})

test('preserves under-budget order and protects production errors, areas, files and rules at the cap',()=>{
  type Signal = {file:string, rule:string, severity:'error'|'warning'|'info'}
  const limits = new Set<string>()
  const rows = boundedFindings<Signal>(6,limits,'truncated')
  const primary:Signal = {file:'src/features/alpha/Main.tsx',rule:'focus',severity:'warning'}
  const extra = [
    {...primary,file:'src/features/alpha/Other.tsx'},
    {...primary,file:'src/features/zeta/Panel.tsx'},
    {...primary,rule:'contrast'},
    {...primary,rule:'cycle',severity:'error' as const}
  ]
  for (const item of extra) rows.add(item)
  assert.deepEqual(rows.finish(),extra)
  assert.equal(limits.size,0)
  for (let i=0;i<100;i++) rows.add(primary)
  rows.add({...primary,file:'sample.test.tsx',severity:'error'})
  const retained = rows.finish()
  assert.equal(retained.length,6)
  assert.ok(limits.has('truncated'))
  for (const row of extra) assert.ok(retained.includes(row))
  assert.ok(retained.every(row=>!row.file.includes('.test.')))
})
