import assert from 'node:assert/strict'
import {existsSync,mkdirSync,mkdtempSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {test,type TestContext} from 'node:test'
import {analyze,impact,resolveFile} from '../../packages/discovery/index.js'
import {resolutionDigest} from '../../packages/discovery/resolution.js'
import {scan} from '../../packages/discovery/source.js'

function fixture(t:TestContext,entries:Record<string,string>) {
  const root=mkdtempSync(join(tmpdir(),'dl-resolution-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  function put(name:string,body:string) {
    const path=join(root,name)
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,body)
  }
  for (const [file,text] of Object.entries(entries)) put(file,text)
  return {root,put}
}

test('JSONC paths, baseUrl, wildcard specificity and inherited alias bases connect real consumers, tests and stories',t=>{
  const {root,put}=fixture(t,{
    'tsconfig.base.json':`{
      // Preserve comment markers inside string literals.
      "description": "https://docs.invalid/*/check", /* multi
      line */
      "compilerOptions": { "paths": {
        "@app/*": ["missing/*", "apps/web/src/*"],
        "@app/shared/*": ["packages/ui/src/*"],
        "@save": ["api/save.js"],
      }, },
    }`,
    'apps/web/tsconfig.json':'{"extends":"../../tsconfig.base.json","compilerOptions":{"baseUrl":"./src"}}',
    'apps/web/src/Checkout.tsx':`import {Submit} from '@app/shared'
      import {save} from '@save'
      import {state} from 'model'
      export const Checkout = ()=> <Submit onClick={save} disabled={!state}/>`,
    'apps/web/src/model.ts':'export const state=true',
    'apps/web/src/shared.ts':"export {Button as Submit} from '@app/shared/Button'",
    'apps/web/src/Checkout.test.tsx':"import {Checkout} from '@app/Checkout'; export const Visit=()=> <Checkout/>",
    'packages/ui/src/Button.tsx':'export const Button=()=> <button/>',
    'apps/web/src/Foo.stories.tsx':"import {Button} from '@app/shared/Button'; export default {component:Button}; export const Example={}",
    'api/save.ts':'export function save(){}',
  })
  const data=scan(root,{maxFiles:1,maxBytes:32})
  const g=analyze(root,{},data)
  const id='packages/ui/src/Button.tsx#component:Button'
  assert.deepEqual(g.limits,[])
  assert.deepEqual(g.findings,[])
  assert.ok(g.edges.some(e=>e.from==='apps/web/src/Checkout.tsx' && e.to===id && e.kind==='renders'))
  assert.ok(g.edges.some(e=>e.to===id && e.kind==='covers'))
  assert.ok(impact(g,'api/save.ts').includes('apps/web/src/Checkout.test.tsx'))
  assert.equal(g.resolution!.aliases,5)
  assert.equal(g.resolution!.baseUrl,1)
  assert.equal(g.resolution!.digest,resolutionDigest(root))
  assert.equal(resolveFile(data.files,'apps/web/src/Checkout.tsx','@save',g.resolution),'api/save.ts')
  assert.doesNotMatch(JSON.stringify(g),/docs\.invalid|@app|@save/)
  put('apps/web/tsconfig.json','{"compilerOptions":{}}')
  const changed=analyze(root)
  assert.notEqual(changed.resolution!.digest,g.resolution!.digest)
  assert.equal(changed.sourceDigest,g.sourceDigest)
  assert.ok(!impact(changed,'api/save.ts').includes('apps/web/src/Checkout.tsx'))
})

test('workspace package entrypoints, scoped conditional subpaths, same-stem dist sources and JS config resolve against scanned files',t=>{
  const {root}=fixture(t,{
    'package.json':'{"workspaces":["apps/*","packages/*"]}',
    'apps/site/jsconfig.json':'{"compilerOptions":{"paths":{"~/*":["./src/*"]}}}',
    'apps/site/src/Page.jsx':`import {Button} from '@suite/ui'
      import {Tag} from '@suite/ui/items/Tag'
      import {Helper} from 'helper'
      import {Tool} from 'tool'
      import {ToolTray} from '~/ToolTray'
      export const Page=()=> <><Button/><Tag/><Helper/><Tool/><ToolTray/></>`,
    'apps/site/src/ToolTray.jsx':'export const ToolTray=()=> <aside/>',
    'packages/ui/package.json':JSON.stringify({name:'@suite/ui',exports:{
      '.':{types:'./types/index.d.ts',import:'./dist/index.js'},
      './items/*':{browser:'./src/items/*.tsx'}
    }}),
    'packages/ui/src/index.ts':"export {Button} from './Button'",
    'packages/ui/src/Button.tsx':'export const Button=()=> <button/>',
    'packages/ui/src/items/Tag.tsx':'export const Tag=()=> <small/>',
    'packages/helper/package.json':'{"name":"helper","source":"./src/Helper.jsx"}',
    'packages/helper/src/Helper.jsx':'export const Helper=()=> <span/>',
    'packages/tool/package.json':'{"name":"tool"}',
    'packages/tool/src/index.jsx':'export const Tool=()=> <em/>'
  })
  const g=analyze(root)
  assert.equal(g.resolution!.workspace,4)
  assert.equal(g.resolution!.aliases,1)
  assert.deepEqual(g.limits,[])
  assert.deepEqual(g.findings,[])
  assert.equal(g.edges.filter(e=>e.kind==='renders' && e.from==='apps/site/src/Page.jsx').length,5)
})

test('ambiguous, blocked, ignored and unsafe targets stay unresolved, without exposing values',t=>{
  const {root}=fixture(t,{
    '.gitignore':'reference/',
    'reference/package.json':'{"name":"reference"}',
    'reference/index.js':'throw Error()',
    'tsconfig.json':'{"compilerOptions":{"paths":{"@unsafe/*":["../do-not-echo/*"],"@excluded/*":["reference/*"]}}}',
    'bad/tsconfig.json':'{"compilerOptions":{"baseUrl":"../../outside","paths":{"@/*":["*"]}}}',
    'bad/index.js':"import '@/target'",
    'bad/target.js':'export const value=42',
    'packages/kit/package.json':'{"name":"kit","exports":{".":"./index.ts","./hidden":null}}',
    'packages/kit/hidden.ts':'export const h=0',
    'p/package.json':'{"name":"duplicate"}',
    'q/package.json':'{"name":"duplicate"}',
    'p/index.ts':'export const p=1',
    'q/index.ts':'export const q=1',
    'app.js':`import 'duplicate'; import 'kit/hidden'; import '@unsafe/do-not-echo'; import '@excluded/index'; import 'reference'; import 'node:fs'`
  })
  const g=analyze(root)
  assert.equal(g.resolution!.unresolved,5)
  assert.ok(g.limits.includes('Compiler baseUrl outside selected root skipped'))
  assert.ok(g.limits.includes('Ambiguous local package name'))
  assert.ok(!g.edges.some(e=>e.from==='app.js' || e.from==='bad/index.js'))
  assert.doesNotMatch(JSON.stringify(g),/do-not-echo|reference\//)
})

test('invalid and cyclic configs never execute, linked config cannot affect the graph',t=>{
  const {root}=fixture(t,{
    'src/App.tsx':"import '@/Button'; export const App=()=> <main/>",
    'src/Button.tsx':'export const Button=()=> <button/>',
    'src/tsconfig.json':'{"extends":"../tsconfig.json"}',
    'tsconfig.json':'{"extends":"./src/tsconfig.json"}',
    'invalid/tsconfig.json':'require("fs").writeFileSync("ran","yes")',
    'ignored.json':'{"compilerOptions":{"paths":{"@/*":["src/*"]}}}'
  })
  if (process.platform!=='win32') symlinkSync('ignored.json',join(root,'jsconfig.json'))
  const g=analyze(root)
  assert.equal(existsSync(join(root,'ran')),false)
  assert.ok(g.limits.includes('Invalid resolution metadata skipped'))
  assert.ok(g.limits.includes('Cyclic compiler config inheritance'))
  assert.equal(g.resolution!.unresolved,1)
  assert.ok(!g.edges.some(e=>e.from==='src/App.tsx'))
})

test('deep cyclic barrels still resolve symbols beyond previous traversal limits',t=>{
  const {root,put}=fixture(t,{
    'App.tsx':"import {Card} from './entry0'; export function App(){return <Card/>}",
    'Card.tsx':'export const Card=()=> <article/>',
  })
  for (let i=0;i<180;i++) put('entry'+i+'.ts',"export * from './entry"+(i+1)+"'")
  put('entry180.ts',"export * from './entry0'; export {Card} from './Card'")
  const g=analyze(root)
  assert.ok(g.edges.some(e=>e.from==='App.tsx' && e.kind==='renders' && e.to==='Card.tsx#component:Card'))
  assert.deepEqual(g.limits,[])
})

test('a final consumer links after 30,000 symbols, 60,000 references and 80,000 graph edges',t=>{
  const {root,put}=fixture(t,{})
  const keys=Array.from({length:30005},(_,i)=>'--value'+i)
  put('definitions.css',':root{'+keys.map(k=>k+':0;').join('')+'}')
  const uses=keys.slice(0,10001).map(k=>'var('+k+')').join(' ')
  for (let i=0;i<9;i++) put('use-'+i+'.css','.view { color: '+uses+' }')
  const g=analyze(root,{maxFiles:2,maxBytes:120000})
  assert.deepEqual(g.limits,[])
  assert.equal(g.nodes.length,30015)
  assert.equal(g.edges.length,120014)
  assert.ok(g.edges.some(e=>e.kind==='uses-token' && e.from==='use-8.css' && e.to==='definitions.css#token:--value10000'))
})
