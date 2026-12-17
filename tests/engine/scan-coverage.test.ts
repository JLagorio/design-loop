import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { scan, sourceArea } from '../../packages/discovery/source.js'

function fixture(t:TestContext) {
  const root = mkdtempSync(join(tmpdir(),'source-coverage-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  function put(name:string,content:string) {
    const path = join(root,name)
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,content)
  }
  return {root,put}
}

test('source areas preserve workspace names, route groups and features nested below UI',()=>{
  for (const [file,area] of [
    ['index.ts','.'], ['src/main.tsx','src'], ['src/ui/Button.jsx','src/ui'],
    ['src/ui/profile/Settings.tsx','src/ui/profile'], ['src/ui/components/Button.tsx','src/ui'],
    ['src/ui/features/cart/actions/Save.ts','src/ui/features/cart'],
    ['src/ui/screens/history/List.tsx','src/ui/screens/history'],
    ['src/pages/Orders.tsx','src/pages/Orders'],['src/pages/Orders.stories.tsx','src/pages/Orders'],
    ['src/pages/Orders.module.css','src/pages/Orders'],
    ['src/app/(account)/orders/page.tsx','src/app/(account)/orders'],
    ['apps/admin/src/features/search/index.ts','apps/admin/src/features/search'],
    ['packages/shared/src/components/Title.tsx','packages/shared/src/components']
  ]) assert.equal(sourceArea(file),area)
})

test('a large earlier subtree cannot starve real interfaces or consume the entire scan',t=>{
  const {root,put} = fixture(t)
  const text = '//'+'.'.repeat(500*1024-2)
  for (let i=0;i<35;i++) put('archive/module-'+i+'.ts',text)
  for (let i=0;i<1501;i++) put('src/features/alpha/module-'+i+'.ts','export const value = 2')
  const critical = ['src/main.tsx','src/ui/components/Button.tsx','src/pages/Orders.jsx',
    'src/ui/features/last/views/Start.tsx','src/features/alpha/View.tsx']
  for (const file of critical) put(file,'export const View = () => <div/>')
  const {files,limits,coverage} = scan(root)
  assert.equal(coverage.maxFiles,6000)
  assert.equal(coverage.maxBytes,64*1024*1024)
  assert.equal(coverage.eligibleFiles,1541)
  assert.ok(coverage.scannedBytes > 16*1024*1024)
  assert.equal(coverage.scannedFiles,coverage.eligibleFiles)
  assert.equal(coverage.scannedBytes,coverage.eligibleBytes)
  assert.equal(coverage.enumerationComplete,true)
  assert.deepEqual(limits,[])
  for (const file of critical) assert.ok(files.has(file),file)
  const bounded = scan(root,{maxBytes:4096,maxFiles:5})
  assert.deepEqual(new Set(bounded.files.keys()),new Set(critical))
  assert.equal(bounded.coverage.eligibleFiles,coverage.eligibleFiles)
  assert.equal(bounded.coverage.skippedFiles,1536)
  assert.equal(bounded.coverage.scannedBytes+bounded.coverage.skippedBytes,coverage.eligibleBytes)
  assert.equal(bounded.coverage.skippedSamples.length,16)
  assert.equal(bounded.coverage.areas.find(a=>a.area==='src/ui')?.scannedFiles,1)
  assert.equal(bounded.coverage.areas.find(a=>a.area==='src/features/alpha')?.skippedFiles,1501)
  assert.ok(bounded.limits.includes('File budget reached'))
})

test('small budgets spread across applications and routes before repeat files and test examples',t=>{
  const {root,put} = fixture(t)
  const a = [
    'apps/a/src/features/first/Panel.tsx','apps/a/src/features/first/Settings.tsx',
    'apps/a/src/features/second/Panel.tsx','apps/a/src/ui/Button.tsx',
    'apps/z/src/routes/Inbox.mts','apps/z/src/views/Draft.mjsx',
    'apps/b/src/examples/Sample.tsx','apps/b/src/Foo.stories.tsx'
  ]
  const other = fixture(t)
  for (const file of a) put(file,'x')
  for (const file of a.slice().reverse()) other.put(file,'x')
  const sample = scan(root,{maxFiles:2})
  assert.deepEqual([...sample.files.keys()],['apps/a/src/ui/Button.tsx','apps/z/src/routes/Inbox.mts'])
  const spread = scan(root,{maxFiles:5})
  assert.deepEqual(spread,scan(other.root,{maxFiles:5}))
  assert.equal(new Set([...spread.files.keys()].map(sourceArea)).size,5)
  assert.ok(!spread.files.has('apps/b/src/Foo.stories.tsx'))
  assert.ok(scan(root,{maxFiles:7}).files.has('apps/b/src/Foo.stories.tsx'))
})

test('an oversized or non-text candidate never prevents later sources from fitting the byte limit',t=>{
  const {root,put} = fixture(t)
  put('src/App.tsx','x'.repeat(120))
  put('src/ui/Button.tsx','011')
  put('src/pages/Orders.tsx','333')
  put('src/big.ts','x'.repeat(512*1024+1))
  put('src/ui/banner.css','hello world')
  put('src/z.ts','é')
  const {files,limits,coverage} = scan(root,{maxBytes:8})
  assert.equal(files.size,3)
  assert.equal(coverage.scannedBytes,8)
  assert.equal(coverage.skippedFiles,3)
  assert.equal(coverage.eligibleFiles,6)
  assert.ok(limits.includes('Content byte budget reached'))
  assert.ok(limits.includes('Files over 512 KiB skipped'))
  assert.equal(coverage.skippedSamples.find(s=>s.file==='src/App.tsx')?.reason,'Content byte budget reached')
  for (const maxBytes of [0,-1,0.2,NaN,Infinity,256*1024*1024+1]) assert.throws(()=>scan(root,{maxBytes}),/maxBytes/)
})

test('new plugin state leaves coverage stable and private names never enter exclusion samples',t=>{
  const {root,put} = fixture(t)
  put('src/ui/Button.tsx','eligible')
  put('src/ui/credential-demo.ts','redacted')
  put('src/ui/.hidden.ts','redacted')
  put('src/ui/boxes.min.js','generated')
  put('src/ui/unsupported.rb','another language')
  put('src/ui/old/Button.tsx','ignored')
  put('examples/sample/.git','gitdir: elsewhere')
  put('examples/sample/demo.ts','nested')
  put('.gitignore','src/ui/old/\n')
  put('src/ui/binary.ts','x\x00z')
  if (process.platform !== 'win32') symlinkSync('Button.tsx',join(root,'src/ui/alias.tsx'))
  const first = scan(root)
  assert.equal(first.files.size,1)
  assert.equal(first.coverage.excluded.ignored,1)
  assert.equal(first.coverage.excluded.nested,1)
  assert.equal(first.coverage.excluded.sensitive,1)
  assert.equal(first.coverage.excluded.unsupported,1)
  assert.equal(first.coverage.skippedFiles,1)
  assert.equal(first.coverage.areas.find(a=>a.area==='src/ui')?.excludedEntries,process.platform==='win32'?5:6)
  assert.doesNotMatch(JSON.stringify(first.coverage),/credential-demo|hidden\.ts|redacted/)
  put('.design-loop/WORKFLOWS.md','Notes')
  put('.design-loop/cache/old.ts','Generated')
  assert.deepEqual(scan(root),first)
})

test('enumeration reports unknown scope past the directory traversal limit',t=>{
  const {root,put} = fixture(t)
  put('src/ui/Card.tsx','<aside/>')
  put('section/'.repeat(25)+'Card.tsx','<button/>')
  const scanResult = scan(root)
  assert.equal(scanResult.coverage.scannedFiles,1)
  assert.equal(scanResult.coverage.enumerationComplete,false)
  assert.ok(scanResult.limits.includes('Directory budget reached'))
})
