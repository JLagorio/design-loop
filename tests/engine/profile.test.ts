import { strict as assert } from 'node:assert'
import { appendFileSync, truncateSync, linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { createHash } from 'node:crypto'
import { inputs } from '../../packages/profile/files.js'
import { analyze } from '../../packages/discovery/index.js'
import { profile } from '../../packages/profile/index.js'

function project(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'profile-'))
  t.after(() => rmSync(root, { recursive:true, force:true }))
  function put(path: string, body = '') {
    const target = join(root, path)
    mkdirSync(dirname(target), {recursive:true})
    writeFileSync(target, body)
    return target
  }
  const read = () => profile(root, analyze(root))
  return {root, put, read}
}

test('workspace fingerprints include Rust, Storybook configuration, manifests and locks independently', t => {
  const {put, read} = project(t)
  put('package.json', '{"workspaces":["apps/*"],"packageManager":"pnpm@9.0"}')
  put('pnpm-lock.yaml')
  put('apps/ui/package.json', '{"name":"HIDDEN","dependencies":{"react":"19","@radix-ui/react-menu":"*","@storybook/react-vite":"*"}}')
  put('apps/ui/.storybook/main.ts', 'throw Error("HIDDEN")')
  put('apps/ui/src-tauri/Cargo.toml')
  put('apps/ui/src-tauri/src/main.rs', 'fn main() { /* HIDDEN */ }')
  put('apps/ui/src-tauri/target/foo.rs')
  put('apps/ui/DESIGN.md', 'HIDDEN')
  const first = read()
  assert.deepEqual(first, read())
  assert.deepEqual(first.packageManagers, ['cargo','pnpm'])
  assert.ok(first.stack.includes('React') && first.stack.includes('Radix UI') && first.stack.includes('Storybook'))
  assert.ok(first.appRoots.includes('apps/ui'))
  assert.deepEqual(first.docs, ['apps/ui/DESIGN.md'])
  assert.deepEqual(first.backend, {Rust:1})
  assert.equal(first.storybook.state, 'configured')
  assert.doesNotMatch(JSON.stringify(first), /HIDDEN/)
  const digests = new Set([first.digest])
  for (const path of ['apps/ui/src-tauri/src/main.rs', 'apps/ui/.storybook/main.ts','apps/ui/src-tauri/Cargo.toml','pnpm-lock.yaml']) {
    put(path, 'edited')
    digests.add(read().digest)
  }
  assert.equal(digests.size, 5)
})

test('maps source declarations and exact component links separately from build entries', t => {
  const {put, read} = project(t)
  put('ui/Card.tsx','export const Card = () => <article/>; export const Alert = () => <aside/>')
  put('ui/Card.stories.tsx', 'import { Card } from "./Card"; export default {component:Card}; export const Primary = {}')
  put('ui/other/Card.stories.tsx', 'export const Other = {}')
  const first = read()
  assert.equal(first.stats.linkedComponents, 1)
  assert.ok(first.storybook.unlinkedComponents.some(id => id.endsWith('Alert')))
  assert.equal(first.storybook.state,'source-only')
  const entries = Object.fromEntries(['demo','docs','test','orphan'].map(id => [id, {
    type:id === 'docs' ? 'docs' : 'story', id, subtype:id === 'test' ? 'test' : undefined,
    importPath:id === 'orphan' ? '/HIDDEN/Card.stories.tsx' : './Card.stories.tsx',
  }]))
  put('ui/storybook-static/index.json',JSON.stringify({v:5,entries}))
  const {storybook} = read()
  assert.equal(storybook.state,'indexed')
  assert.equal(storybook.freshness,'unknown')
  assert.equal(storybook.verification,'not-run')
  assert.deepEqual(storybook.sourceWithoutIndex,['ui/other/Card.stories.tsx'])
  const [index] = storybook.indexes
  assert.deepEqual(index.ids,['demo','orphan'])
  assert.equal(index.unmatched,1)
  assert.equal(index.docs,1)
  assert.equal(index.tests,1)
  assert.doesNotMatch(JSON.stringify(storybook), /HIDDEN/)
  put('ui/storybook-static/index.json',JSON.stringify({v:4, entries:{...entries, bad:{}}}))
  const invalid = read()
  assert.equal(invalid.storybook.state,'invalid-index')
  assert.equal(invalid.stats.indexedStories,0)
  assert.equal(invalid.storybook.sourceWithoutIndex.length,2)
})

test('excludes private, generated, hardlinked and symlinked inputs', t => {
  const {put, root, read} = project(t)
  const before = read()
  const source = put('credentials/index.json','HIDDEN')
  put('.design-loop/init.json')
  put('node_modules/foo/package.json')
  put('secret.rs')
  put('.storybook/preview.local.ts')
  put('private/demo.stories.tsx')
  symlinkSync(dirname(source), join(root,'storybook-static'),'dir')
  symlinkSync(source,join(root,'link.rs'))
  linkSync(source,join(root,'hard.rs'))
  const after = read()
  assert.deepEqual(after.backend,{})
  assert.equal(after.storybook.state, 'not-detected')
  assert.equal(before.digest,after.digest)
  assert.ok(after.limits.some(s => /links skipped/i.test(s)))
  assert.doesNotMatch(JSON.stringify(after),/HIDDEN|credentials|private|secret/)
})

test('large backend sources stay in the digest while malformed manifests report partial evidence', t => {
  const {put, read} = project(t)
  put('package.json','{"HIDDEN"')
  put('service.py','x'.repeat(1024*1024+1))
  const result = read()
  assert.equal(result.backend.Python,1)
  assert.equal(result.limits.some(s => /size/i.test(s)),false)
  put('service.py','x'.repeat(1024*1024)+'y')
  assert.notEqual(read().digest,result.digest)
  assert.ok(result.limits.some(s => /manifest/i.test(s)))
  assert.doesNotMatch(JSON.stringify(result),/HIDDEN/)
})

test('recognizes v4 inventory even when two packages share a story filename', t => {
  const {put, read} = project(t)
  for (const dir of ['apps/a', 'apps/b']) {
    put(dir + '/Button.stories.tsx', 'export const Ready = {}')
    put(dir + '/storybook-static/index.json', JSON.stringify({v:4, entries:{
      'button--ready': {id:'button--ready', type:'story', importPath: './Button.stories.tsx'},
    }}))
    put(dir + '/storybook-static/unused.rs')
  }
  const result = read()
  assert.equal(result.stats.indexedStories,2)
  assert.equal(result.stats.backendFiles,0)
  assert.deepEqual(result.storybook.sourceWithoutIndex,[])
  const digest = result.digest
  put('apps/a/storybook-static/index.json', JSON.stringify({v:4,entries:{}}))
  const changed = read()
  assert.notEqual(changed.digest,digest)
  assert.deepEqual(changed.storybook.sourceWithoutIndex,['apps/a/Button.stories.tsx'])
})

test('all metadata is visited beyond the previous file, width and depth ceilings', t=>{
  const {root,put}=project(t)
  const read = ()=>profile(root,{nodes:[],edges:[]})
  for (let i=0;i<5001;i++) put('services/worker'+i+'.go')
  const deep = 'src/'.repeat(32)
  put(deep+'package.json','{"dependencies":{"react":"latest"}}')
  put(deep+'jsconfig.web-app.extra.json','{}')
  const before = read()
  assert.deepEqual(before.backend,{Go:5001})
  assert.deepEqual(before.stack,['React'])
  assert.ok(!before.limits.some(s=>/skipped|budget|size/i.test(s)))
  put(deep+'jsconfig.web-app.extra.json','{"compilerOptions":{"baseUrl":"."}}')
  assert.notEqual(read().digest,before.digest)
})

test('config variants and package manager metadata invalidate the profile independently', t=>{
  const {root,put}=project(t)
  const read = ()=>profile(root,{nodes:[],edges:[]})
  let previous = read().digest
  for (const name of ['tsconfig.json','jsconfig.json','tsconfig.test-ui.dev.json','jsconfig.test-ui.dev.json','packages/ui/package.json']) {
    put(name,'{}')
    const current = read().digest
    assert.notEqual(current,previous,name)
    previous = current
  }
})

test('huge lockfiles and source documents stream their entire hash before later manifests', t=>{
  const {root,put}=project(t)
  const lock=put('package-lock.json')
  truncateSync(lock,33*1024*1024)
  const text='a'.repeat(3*65536+17)
  put('README.md',text)
  put('ui/package.json','{"padding":"'+ 'Z'.repeat(2*1024*1024)+'","dependencies":{"vite":"*"}}')
  put('ui/jsconfig.ui.json','{}')
  const read = ()=>profile(root,{nodes:[],edges:[]})
  const first = read()
  assert.deepEqual(first.stack,['Vite'])
  assert.deepEqual(first.lockfiles,['package-lock.json'])
  assert.deepEqual(first.limits,[])
  appendFileSync(lock,'change')
  const second=read()
  assert.notEqual(second.digest,first.digest)
  assert.deepEqual(second.limits,[])
  const hashOnly = [...inputs(root,new Set(),(_file,name)=>name==='README.md')]
  assert.equal(hashOnly.length,1)
  assert.equal(hashOnly[0].data,undefined)
  assert.equal(hashOnly[0].digest,createHash('sha256').update(text).digest('hex'))
  const wanted=(file:string)=>file.endsWith('jsconfig.ui.json')
  const selected=[...inputs(root,new Set(),wanted,wanted)]
  assert.deepEqual(selected.map(s=>[s.file,s.data?.toString()]),[['ui/jsconfig.ui.json','{}']])
})

test('large Storybook inventories count late stories beyond 20,000 and 8 MiB', t=>{
  const {root,put}=project(t)
  const entries = Array.from({length:20001},(_,i)=>
    '"story-'+i+'":{"id":"story-'+i+'","type":"story","importPath":"./Demo.stories.tsx"}')
  put('Demo.stories.tsx','export const Demo={}')
  put('storybook-static/index.json','{"v":5,"entries":{'+entries.join(',')+'}}'+' '.repeat(7*1024*1024))
  const result = profile(root,{nodes:[],edges:[]})
  assert.equal(result.storybook.state,'indexed')
  assert.equal(result.stats.indexedStories,20001)
  assert.equal(result.storybook.indexes[0].unmatched,0)
  assert.deepEqual(result.storybook.sourceWithoutIndex,[])
  assert.deepEqual(result.limits,[])
})
