import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { scanProduct } from '../../packages/core/index.js'
import { scan } from '../../packages/discovery/source.js'
import { analyzeComponents } from '../../packages/frontend/components.js'
import { analyzeStyles } from '../../packages/frontend/styles.js'
import { registries } from '../../packages/init/registries.js'
import type { Baseline } from '../../packages/init/types.js'
import { profile } from '../../packages/profile/index.js'

function inspect(t:TestContext, sources:Record<string,string>) {
  const root = mkdtempSync(join(tmpdir(),'dl-registries-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for (const [file,source] of Object.entries(sources)) {
    mkdirSync(dirname(join(root,file)),{recursive:true})
    writeFileSync(join(root,file),source)
  }
  const snapshot = scanProduct(root)
  const {files} = scan(root)
  const project = profile(root,snapshot)
  const components = analyzeComponents(files,snapshot)
  const styles = analyzeStyles(files,snapshot)
  const data:Baseline = {
    ...snapshot,version:1,digest:'b'.repeat(64),stack:project.stack,backend:project.backend,appRoots:project.appRoots,
    storybook:project.storybook,stats:{components:components.stats,styles:styles.stats,architecture:{},profile:project.stats},
    findings:[...components.findings.map(f=>({...f,category:'components' as const})),
      ...styles.findings.map(f=>({...f,category:'styles' as const}))],
    stages:[],next:'Inspect the first finding'
  }
  const result = registries(data,snapshot,project,files)
  assert.equal(JSON.stringify(result),JSON.stringify(registries(data,snapshot,project,new Map([...files].reverse()))))
  assert.throws(()=>registries({...data,sourceDigest:'a'.repeat(64)},snapshot,project,files),/revision/)
  return JSON.parse(JSON.stringify(result))
}

const row = `import {Button as Action, Badge} from './ui'
  export const Toolbar = () => <section><Action/><Badge/></section>`

test('all 11 documents share a revision and trace direct imports, real renders and reuse independently',t=>{
  const result = inspect(t,{
    'ui/Controls.tsx':`export const Button=()=> <button>never-store-copy</button>
      export const Badge=()=> <span/>`,
    'ui/index.ts':`export {Button,Badge} from './Controls'`,
    'Toolbar.tsx':row,'Header.tsx':row,
    'OnlyImports.ts':`import {Button} from './ui'; import './missing'`,
    'tests/Mock.tsx':row.replace('./ui','../ui'),
    'Page.tsx':`export const Page=()=> <section><button className="bg-green-500 px-4">Submit</button></section>`,
    'theme.css':':root{--accent:#336699;--caption:"never-store-copy"} .test{color:var(--accent) !important; padding:1px !important; font-size:11px !important}',
    'package.json':JSON.stringify({scripts:{start:'never-store-copy'}})
  })
  assert.deepEqual(Object.keys(result).sort(),[
    'design-system/components.json','design-system/inconsistencies.json','design-system/patterns.json','design-system/tokens.json',
    'intelligence/application-graph.json','intelligence/component-registry.json','intelligence/dependency-map.json',
    'intelligence/route-registry.json','storybook/coverage.json','storybook/gaps.json','storybook/inventory.json'
  ])
  assert.doesNotMatch(JSON.stringify(result),/never-store-copy|bg-green-500/)
  const graph = result['intelligence/application-graph.json']
  for (const doc of Object.values(result) as Baseline[]) {
    assert.equal(doc.version,1)
    assert.equal(doc.sourceDigest,graph.sourceDigest)
    assert.equal(doc.digest,graph.digest)
    assert.ok(Array.isArray(doc.limits))
  }
  const registry = result['intelligence/component-registry.json']
  const button = registry.components.find((c:{name:string})=>c.name==='Button')
  assert.deepEqual(button.consumers,['Header.tsx','Toolbar.tsx'])
  assert.deepEqual(button.exampleConsumers,['tests/Mock.tsx'])
  assert.ok(button.importedBy.includes('OnlyImports.ts'))
  assert.ok(!registry.components.some((c:{file:string})=>c.file==='tests/Mock.tsx'))
  const map = result['intelligence/dependency-map.json']
  const barrel = map.modules.find((m:{file:string})=>m.file==='ui/index.ts')
  assert.deepEqual(barrel.reexports,['ui/Controls.tsx'])
  assert.ok(barrel.dependents.includes('OnlyImports.ts'))
  assert.deepEqual(map.unresolved.map((f:{file:string})=>f.file),['OnlyImports.ts'])
  assert.deepEqual(result['design-system/patterns.json'].compositions[0].files,['Header.tsx','Toolbar.tsx'])
  assert.equal(result['design-system/components.json'].reuseCandidates[0].file,'Page.tsx')
  assert.ok(result['design-system/inconsistencies.json'].findings.some((f:{rule:string})=>f.rule==='style.important'))
  const tokens = result['design-system/tokens.json']
  assert.deepEqual(tokens.references,[{tokenId:'theme.css#token:--accent',consumers:['theme.css']}])
  assert.equal(tokens.tokens[1].value,null)
})

test('routing combines observed script paths and template conventions without guessing per-path handlers',t=>{
  const result = inspect(t,{
    'src/app/(signed-in)/orders/[id]/page.tsx':'export function Order(){return <div/>}',
    'apps/help/pages/index.vue':'<template><main/></template>',
    'apps/help/pages/article/[slug].vue':'<template><main/></template>',
    'apps/beta/src/routes/(group)/info/+page.svelte':'<main/>',
    'Router.tsx':`const One=()=> <p/>; const Two=()=> <h1/>
      export const Router=()=> <><Route path="/one" element={<One/>}/><Route path="/two" element={<Two/>}/></>`,
    'Router.stories.tsx':'export const Example = ()=> <Route path="/mock"/>',
    'tests/pages/index.vue':'<main/>'
  })
  const routes = result['intelligence/route-registry.json']
  assert.deepEqual(routes.routes.map((r:{path:string})=>r.path).sort(),['/','/article/[slug]','/info','/one','/orders/[id]','/two'])
  assert.equal(routes.verification,'not-run')
  const router = routes.modules.find((r:{file:string})=>r.file==='Router.tsx')
  assert.deepEqual(router.renderedComponentIds,['Router.tsx#component:One','Router.tsx#component:Two'])
  assert.equal(routes.modules.length,5)
})

const story = {
  'ui/Controls.tsx':'export const Button=()=> <button/>; export const Other=()=> <div/>',
  'ui/Button.stories.tsx':`import {Button} from './Controls'; export default {component:Button}; export const Ready={}`,
  'ui/Loose.stories.tsx':`export default {}; export const Loose={}`
}

test('story coverage distinguishes production source links, source files and independently indexed IDs', t=>{
  const result = inspect(t,{...story,
    'storybook-static/index.json':JSON.stringify({v:5,entries:{
      'button--ready':{type:'story',id:'button--ready',importPath:'./ui/Button.stories.tsx'},
      'old--entry':{type:'story',id:'old--entry',importPath:'./no-such-file.stories.tsx'}
    }})
  })
  const inventory = result['storybook/inventory.json']
  assert.deepEqual(inventory.indexes[0].ids,['button--ready','old--entry'])
  assert.equal(inventory.freshness,'unknown')
  const report = result['storybook/coverage.json']
  assert.equal(report.sourceStoryCount,2)
  assert.equal(report.linkedComponentCount,1)
  assert.equal(report.componentCount,2)
  assert.equal(report.storyFilesMatched,1)
  assert.equal(report.renderedCoverage,'unknown')
  assert.equal(report.verification,'not-run')
  const gaps = result['storybook/gaps.json']
  assert.deepEqual(gaps.unlinkedStories,['ui/Loose.stories.tsx#story:Loose'])
  assert.deepEqual(gaps.unlinkedComponents,['ui/Controls.tsx#component:Other'])
  assert.deepEqual(gaps.sourceWithoutIndex,['ui/Loose.stories.tsx'])
  assert.equal(gaps.unmatchedIndexEntries[0].count,1)
})

test('an unavailable index cannot establish zero build coverage',t=>{
  const extras:Record<string,string>[] = [{},{'storybook-static/index.json':'broken'}]
  for (const extra of extras) {
    const result = inspect(t,{...story,...extra})
    assert.equal(result['storybook/coverage.json'].storyFilesMatched,null)
    assert.equal(result['storybook/gaps.json'].sourceWithoutIndex,null)
    assert.equal(result['storybook/coverage.json'].indexComparison,'unavailable')
  }
})
