import assert from 'node:assert/strict'
import { linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { exclusions } from '../../packages/discovery/exclusions.js'
import { scan } from '../../packages/discovery/source.js'
import { profile } from '../../packages/profile/index.js'

function project(t:TestContext) {
  const root = mkdtempSync(join(tmpdir(),'scan-policy-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const put = (file:string, data='') => {
    const path = join(root,file)
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,data)
    return path
  }
  return {root,put,read:()=>profile(root,{nodes:[],edges:[]})}
}

test('common ignore syntax and nested overrides work without a Git repository',t=>{
  const {root,put} = project(t)
  put('.gitignore',[
    '# Rules', '   ', '/root.ts', 'archive/', '*.draft.ts', 'cache-?.tsx', 'src/[ab]/**/notes*.tsx',
    'src/**/drop-[!a].ts', 'src/deep/**', '!src/deep/keep.ts', 'scratch/*', '!scratch/good.ts',
    'generated[1-3].ts', '\\!literal.ts', 'space name.ts  ', 'ignored-forever/', '!ignored-forever/file.ts',
  ].join('\r\n'))
  put('src/ui/.gitignore','!keep.draft.ts\n/delete.ts\n')
  const retained = ['src/root.ts','src/deep/keep.ts','src/ui/keep.draft.ts','src/ui/sub/delete.ts',
    'src/c/notes.tsx','src/a/notes.ts','src/drop-a.ts','generated5.ts','cache-xx.tsx','scratch/good.ts']
  const skipped = ['root.ts','archive/a.ts','src/archive/a.ts','a.draft.ts','src/ui/other.draft.ts',
    'src/ui/delete.ts','cache-a.tsx','src/a/notes.tsx','src/b/nested/notes1.tsx','src/drop-b.ts',
    'src/deep/drop-c.ts','generated2.ts','!literal.ts','space name.ts','scratch/bad.ts','ignored-forever/file.ts']
  for (const file of [...retained,...skipped]) put(file,'export const id = 2')
  const result = scan(root)
  assert.deepEqual([...result.files.keys()].sort(),retained.sort())
  assert.deepEqual(result.limits,[])
})

test('ignored and embedded reference checkouts cannot supply component or Storybook evidence',t=>{
  const {root,put,read} = project(t)
  put('.git/config','unused')
  put('.gitignore','/refs/\n**/snapshots/**\n')
  put('src/Card.tsx','export const Card = () => <aside/>')
  put('checkouts/demo/.git/config','unused')
  put('more/demo/.git','gitdir: /unused')
  const before = read()
  for (const dir of ['refs','checkouts/demo','more/demo','docs/snapshots/one']) {
    put(dir+'/.storybook/main.ts','throw Error("no config execution")')
    put(dir+'/package.json','{"dependencies":{"storybook":"10"}}')
    put(dir+'/storybook-static/index.json','{"v":5,"entries":{}}')
    put(dir+'/src/Example.stories.tsx','export const Archived = () => <span/>')
    put(dir+'/README.md','SKIP')
  }
  assert.deepEqual([...scan(root).files.keys()],['src/Card.tsx'])
  assert.deepEqual(read(),before)
  assert.equal(read().storybook.state,'not-detected')
})

test('only the selected root has an explicit exception for the ignored gallery build index',t=>{
  const {root,put,read} = project(t)
  put('.gitignore','storybook-static/\nexcluded/\n')
  put('.storybook/main.ts','export default {}')
  put('storybook-static/index.json','{"v":5,"entries":{}}')
  put('storybook-static/index.ts','export const leak = 1')
  put('storybook-static/package.json','{}')
  put('nested/storybook-static/index.json','{"v":5,"entries":{}}')
  put('excluded/.storybook/main.ts','SKIP')
  assert.deepEqual([...scan(root).files.keys()],[])
  const first = read()
  assert.deepEqual(first.storybook.configFiles,['.storybook/main.ts'])
  assert.deepEqual(first.storybook.indexes.map(s=>s.file),['storybook-static/index.json'])
  assert.equal(first.stats.packages,0)
  put('storybook-static/.git','gitdir: /unused')
  assert.equal(read().storybook.indexes.length,0)
})

test('unsafe ignore files fail closed in the affected subtree', {skip:process.platform==='win32'},t=>{
  const {root,put,read} = project(t)
  const target = put('.external','!**\n')
  put('src/active.ts','export const n = 2')
  for (const name of ['huge','broken','linked','hard']) {
    put(name+'/src/leak.ts','export const leak = 1')
    put(name+'/src/package.json','{}')
  }
  symlinkSync(target, join(root,'linked/.gitignore'))
  linkSync(target,join(root,'hard/.gitignore'))
  put('huge/.gitignore','*'.repeat(65537))
  put('broken/.gitignore','a\0b')
  const result = scan(root)
  assert.deepEqual([...result.files.keys()],['src/active.ts'])
  assert.ok(result.limits.some(s=>s.includes('.gitignore')))
  assert.ok(read().limits.some(s=>s.includes('.gitignore')))
  assert.deepEqual(read().manifests,[])
})

test('counts pruned paths once, caps samples, and never follows nested checkout markers',t=>{
  const {root,put} = project(t)
  put('.gitignore','tmp-*/\n')
  put('nested/.git','gitdir: /unused')
  const policy = exclusions(root,new Set())
  for (let i=0;i<10;i++) assert.equal(policy.skip('tmp-'+i,true),true)
  assert.equal(policy.skip('nested',true),true)
  assert.equal(policy.skip('tmp-0',false),false)
  assert.deepEqual(policy.summary(),{ignored:10,nested:1,samples:Array.from({length:8},(_,i)=>'tmp-'+i)})
})

test('ignore files in earlier packages do not exhaust the ignore budget for later packages',t=>{
  const {root,put,read}=project(t)
  for (let i=0;i<10;i++) {
    const dir='lib'+i+'/'
    put(dir+'.gitignore', ('# comment\n'.repeat(6300))+'skip/\n')
    put(dir+'src/App.tsx','export const App=()=> <article/>')
    put(dir+'package.json','{}')
    put(dir+'skip/App.tsx','throw Error()')
    put(dir+'skip/package.json','{}')
  }
  const sources=scan(root)
  assert.equal(sources.files.size,10)
  assert.equal(sources.files.has('lib9/src/App.tsx'),true)
  assert.deepEqual(sources.limits,[])
  const result=read()
  assert.equal(result.manifests.length,10)
  assert.deepEqual(result.limits,[])
})
