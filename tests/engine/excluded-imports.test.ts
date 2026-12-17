import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { analyze } from '../../packages/discovery/index.js'

function workspace(t:TestContext) {
  const root=mkdtempSync(join(tmpdir(),'dl-import-policy-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  function put(file:string,text:string) {
    mkdirSync(dirname(join(root,file)),{recursive:true})
    writeFileSync(join(root,file),text)
  }
  return {root,put}
}

test('one policy gap retains every consumer without exposing targets or inferring existence',t=>{
  const {root,put}=workspace(t)
  put('tsconfig.json',JSON.stringify({compilerOptions:{paths:{'@/*':['src/*'],bridge:['secrets/history']}}}))
  for(let i=0;i<180;i++) put('src/area'+i+'/Page.ts',"import '@/privateTools/service'")
  put('src/main.ts',"import '../secrets/top?raw'\nimport './keys'\nimport 'bridge'\nimport './missing'\nimport '@/missing'")
  const graph=analyze(root,{maxFiles:1})
  assert.equal(graph.resolution!.excluded,183)
  assert.equal(graph.resolution!.excludedConsumers.length,183)
  assert.deepEqual(graph.resolution!.excludedConsumers.filter(x=>x.file==='src/main.ts').map(x=>x.line),[1,2,3])
  assert.equal(graph.limits.filter(s=>s.includes('privacy rules')).length,1)
  assert.deepEqual(graph.findings.map(f=>[f.rule,f.line]),[['unresolved-import',4],['unresolved-import',5]])
  assert.equal(graph.resolution!.unresolved,1)
  put('src/privateTools/service.ts','export const DO_NOT_READ = true')
  put('secrets/top.ts','not valid code')
  put('src/keys.ts','not valid code')
  assert.deepEqual(analyze(root),graph)
  assert.doesNotMatch(JSON.stringify(graph),/privateTools|secrets|keys|bridge|DO_NOT_READ/)
})

test('verified alias fallbacks win, external modules stay external and workspace entry gaps preserve privacy',t=>{
  const {root,put}=workspace(t)
  put('tsconfig.json',JSON.stringify({compilerOptions:{baseUrl:'.',paths:{button:['secret/control','ui/Button']}}}))
  put('ui/Button.ts','export const label = 1')
  put('lib/package.json',JSON.stringify({name:'widgets',exports:{'.':'./confidential/entry.ts'}}))
  put('main.ts',"import 'button'\nimport 'private-external'\nimport 'widgets'")
  const graph=analyze(root)
  assert.equal(graph.resolution!.aliases,1)
  assert.deepEqual(graph.resolution!.excludedConsumers,[{file:'main.ts',line:3}])
  assert.equal(graph.resolution!.unresolved,0)
  assert.deepEqual(graph.findings,[])
  assert.doesNotMatch(JSON.stringify(graph),/confidential|private-external|secret\/control/)
})

test('quoted CSS imports respect package declarations, local styles and explicit URLs',t=>{
  const {root,put}=workspace(t)
  put('package.json',JSON.stringify({devDependencies:{'css-preset':'1','@suite/theme':'*','palette':'1'}}))
  put('styles/main.css',`@import 'css-preset' source('..');
@import '@suite/theme/light.css';
@import 'palette';
@import url('css-preset');
@import './css-preset';
@import 'missing.css';`)
  put('styles/palette.css',':root{--accent:blue}')
  put('lib/package.json',JSON.stringify({name:'@suite/theme',exports:{'./light.css':'./light.css'}}))
  put('lib/light.css','')
  put('sub/package.json','{}')
  put('sub/style.css',"@import 'css-preset';")
  const graph=analyze(root)
  assert.deepEqual(graph.edges.filter(e=>e.kind==='imports').map(e=>e.to),['lib/light.css','styles/palette.css'])
  assert.deepEqual(graph.findings.map(f=>[f.file,f.line]),[
    ['styles/main.css',4],['styles/main.css',5],['styles/main.css',6],['sub/style.css',1]
  ])
})
