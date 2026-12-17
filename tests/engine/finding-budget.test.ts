import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { analyze } from '../../packages/discovery/index.js'
import { scan } from '../../packages/discovery/source.js'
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
  assert.equal(result.findings.length,305)
  assert.deepEqual(result.limits,[])
  for (const path of late) assert.ok(result.findings.some(f=>f.file===path && f.rule==='shared-control-bypass'))
})

test('stylesheet and design inventories retain all findings, including later features', t=>{
  const noisy = 'src/features/alpha/list.css'
  const quiet = 'src/features/zeta/list.css'
  const contents = (n:number)=>Array.from({length:n},(_,i)=>'.row'+i+':focus{outline:none}.row'+i+'{padding:2px!important;margin:4px!important;border-radius:8px!important}').join('\n')
  const files = new Map([[noisy,contents(3200)],[quiet,contents(1)]])
  const styles = analyzeStyles(files,{nodes:[],edges:[]})
  const design = auditDesign(project(t,files))
  assert.equal(styles.stats.importantDeclarations,3201*3)
  assert.equal(styles.findings.length,3201)
  assert.equal(design.findings.length,3201)
  assert.deepEqual(styles.limits,[])
  assert.deepEqual(design.limits,[])
  assert.ok(styles.findings.some(f=>f.file===quiet && f.rule==='style.important'))
  assert.ok(design.findings.some(f=>f.file===quiet && f.rule==='design.focus'))
})

test('late architecture warnings survive a busy area',()=>{
  const card = (i:number)=>'export function Card'+i+'(){ fetch("/local"); return <article/> }'
  const result = analyzeArchitecture(new Map([['src/shared/List.tsx',Array.from({length:550},(_,i)=>card(i)).join('\n')],
    ['src/ui/Panel.tsx',card(1)]]),{nodes:[],edges:[]})
  assert.equal(result.stats.sharedWithIO,551)
  assert.equal(result.findings.length,551)
  assert.deepEqual(result.limits,[])
  assert.ok(result.findings.some(f=>f.file==='src/ui/Panel.tsx'))
})

test('discovery retains each unresolved import and a later unsupported file', t=>{
  const root = project(t,new Map([['src/features/alpha/List.tsx','import "./unknown"\n'.repeat(1220)],
    ['src/features/zeta/Card.tsx','export const bad = <']]))
  const graph = analyze(root)
  assert.equal(graph.findings.length,1221)
  assert.doesNotMatch(graph.limits.join(' '),/budget|truncat/i)
  assert.ok(graph.findings.some(f=>f.file==='src/features/zeta/Card.tsx' && f.rule==='unsupported-script'))
})

test('a control after 50,000 JSX elements is still checked against the shared provider',()=>{
  const files = new Map<string,string>()
  for (let i=0;i<50;i++) files.set('src/a'+i+'.tsx', 'const List = <>'+ '<i/>'.repeat(1000) +'</>')
  const provider = 'src/ui/Button.tsx'
  files.set(provider,'export const Button = () => <button/>')
  files.set('src/z.tsx','const Screen = () => <button className="rounded bg-green-500"/>')
  const result = analyzeComponents(files, { nodes:[
    {file:provider, line:1, id:provider+'#component:Button', kind:'component', label:'Button'}
  ],edges:[] })
  assert.equal(result.stats.nativeControls, 2)
  assert.equal(result.stats.reuseCandidates, 1)
  assert.equal(result.findings[0].file,'src/z.tsx')
  assert.deepEqual(result.limits,[])
})

test('CSS analysis reaches later files after 25,000 blocks and 100,000 declarations', t=>{
  const files = new Map<string,string>()
  const rules = '.x{color:red;margin:0;border:0;padding:0}'.repeat(1000)
  for (let i=0;i<25;i++) files.set('src/a'+i+'.css', rules)
  files.set('src/z.css','.z:focus{outline:none;margin:1px!important;padding:2px!important;color:blue!important}')
  const styles = analyzeStyles(files,{nodes:[],edges:[]})
  const design = auditDesign(project(t,files), { maxFiles: 2 })
  assert.deepEqual(styles.findings.map(f=>[f.file,f.rule]), [['src/z.css','style.important']])
  assert.deepEqual(design.findings.map(f=>[f.file,f.rule]), [['src/z.css','design.focus']])
  assert.deepEqual(styles.limits,[])
  assert.deepEqual(design.limits,[])
})

test('repeated groups cite every matching site across batches, including large JSX patterns', t => {
  const pattern = '<article className="card"><h1/>' + '<p/>'.repeat(12) + '</article>'
  const inline = '<div className="mt-[9px]" style={{color:"red",padding:2,margin:3}} />'
  const files = new Map<string,string>()
  for (let i=0;i<10;i++) files.set('src/screen'+i+'.tsx', 'export const Page = () => <>'+pattern+inline+'</>')
  const root = project(t,files)
  const prepared = scan(root,{maxFiles:1})
  const graph = analyze(root,{},prepared)
  const components = analyzeComponents(prepared.files,graph)
  const styles = analyzeStyles(prepared.files,graph)
  assert.deepEqual(components.findings.map(f=>[f.rule,f.related?.length]), [['repeated-jsx',9]])
  assert.deepEqual(styles.findings.map(f=>[f.rule,f.related?.length]), [['style.arbitrary',9],['style.inline-repeat',9]])
  assert.deepEqual(styles,analyzeStyles(files,graph))
  assert.deepEqual(components,analyzeComponents(files,graph))
})

test('resolved paths identify UI overrides and exclude misleading alias names', t => {
  const pathMap = {'@kit':'libs/design/ui/Action.tsx', '@app/ui':'libs/domain/Record.tsx'}
  const props = 'sx={{color:"red",fontSize:18,padding:2,borderRadius:4}}'
  const root = project(t,new Map([
    ['tsconfig.json',JSON.stringify({compilerOptions:{paths:Object.fromEntries(Object.entries(pathMap).map(([k,v])=>[k,[v]]))}})],
    [pathMap['@kit'],'export const Action = () => <div/>'],
    [pathMap['@app/ui'],'export const Record = () => <div/>'],
    ['src/Page.tsx','import {Action} from "@kit"; import {Record} from "@app/ui";\nconst Page=()=> <>\n<Action '+props+'/>\n<Record '+props+'/>\n</>']
  ]))
  const prepared = scan(root,{maxFiles:1})
  const styles = analyzeStyles(prepared.files,analyze(root,{},prepared))
  assert.deepEqual(styles.findings.filter(f=>f.rule==='style.component-override').map(f=>f.line),[3])
})
