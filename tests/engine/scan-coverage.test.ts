import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { residentBatch, scan, sourceArea, type SourceBatch } from '../../packages/discovery/source.js'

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

test('all areas are scanned past 64 MiB and smaller batches produce identical coverage and hashes',t=>{
  const {root,put} = fixture(t)
  const text = '//'+'.'.repeat(1024*1024-2)
  for (let i=0;i<65;i++) put('archive/module-'+i+'.ts',text)
  for (let i=0;i<1501;i++) put('src/features/alpha/module-'+i+'.ts','export const value = 2')
  const critical = ['src/main.tsx','src/ui/components/Button.tsx','src/pages/Orders.jsx',
    'src/ui/features/last/views/Start.tsx','src/features/alpha/View.tsx']
  for (const file of critical) put(file,'export const View = () => <div/>')
  const {files,limits,coverage,sourceDigest} = scan(root)
  assert.equal(coverage.maxFiles,256)
  assert.equal(coverage.maxBytes,8*1024*1024)
  assert.equal(coverage.eligibleFiles,1571)
  assert.ok(coverage.scannedBytes > 64*1024*1024)
  assert.ok(coverage.batches!.every(b=>b.files<=256 && b.bytes<=8*1024*1024 && !b.oversized))
  assert.equal(coverage.scannedFiles,coverage.eligibleFiles)
  assert.equal(coverage.scannedBytes,coverage.eligibleBytes)
  assert.equal(coverage.enumerationComplete,true)
  assert.deepEqual(limits,[])
  for (const file of critical) assert.ok(files.has(file),file)
  const small = scan(root,{maxBytes:4096,maxFiles:5})
  assert.deepEqual(new Set(small.included.filter(i=>i.batch===1).map(i=>i.file)),new Set(critical))
  assert.equal(small.sourceDigest,sourceDigest)
  assert.deepEqual([...small.files.keys()],[...files.keys()])
  assert.deepEqual(small.coverage.areas,coverage.areas)
  assert.equal(small.coverage.skippedFiles,0)
  assert.equal(small.coverage.scannedBytes,coverage.eligibleBytes)
  assert.deepEqual(small.omitted,[])
  assert.deepEqual(small.limits,[])
  assert.equal(small.coverage.batches!.filter(b=>b.oversized).length,65)
  assert.ok(small.coverage.batches!.every(b=>b.oversized ? b.files===1 : b.bytes<=4096 && b.files<=5))
  assert.equal(small.coverage.areas.find(a=>a.area==='src/features/alpha')?.scannedFiles,1502)
})

test('small batches spread across applications and routes before repeat files and test examples',t=>{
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
  assert.deepEqual(sample.included.filter(i=>i.batch===1).map(i=>i.file),['apps/a/src/ui/Button.tsx','apps/z/src/routes/Inbox.mts'])
  const spread = scan(root,{maxFiles:5})
  assert.deepEqual(spread,scan(other.root,{maxFiles:5}))
  assert.equal(new Set(spread.included.filter(i=>i.batch===1).map(i=>sourceArea(i.file))).size,5)
  assert.equal(spread.included.find(i=>i.file==='apps/b/src/Foo.stories.tsx')?.batch,2)
  assert.equal(sample.files.size,a.length)
  assert.equal(spread.sourceDigest,sample.sourceDigest)
  assert.deepEqual(sample.coverage.batches!.map(b=>b.files),[2,2,2,2])
})

test('oversized sources get their own batches and only binary content is skipped',t=>{
  const {root,put} = fixture(t)
  put('src/App.tsx','x'.repeat(120))
  put('src/ui/Button.tsx','011')
  put('src/pages/Orders.tsx','333')
  put('src/big.ts','x'.repeat(512*1024+1))
  put('src/ui/banner.css','hello world')
  put('src/z.ts','é')
  put('src/binary.ts','a\x00b')
  const {files,limits,coverage,omitted} = scan(root,{maxBytes:8})
  assert.equal(files.size,6)
  assert.equal(coverage.scannedBytes,8+120+512*1024+1+11)
  assert.equal(coverage.skippedFiles,1)
  assert.equal(coverage.skippedBytes,3)
  assert.equal(coverage.eligibleFiles,7)
  assert.equal(coverage.batches!.filter(b=>b.oversized).length,3)
  assert.deepEqual(limits,['Incomplete or binary files skipped'])
  assert.deepEqual(omitted,[{file:'src/binary.ts',reason:limits[0]}])
  assert.deepEqual(coverage.skippedSamples,omitted)
  assert.equal(scan(root,{maxBytes:256*1024*1024+1}).files.size,6)
  for (const maxBytes of [0,-1,0.2,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]) assert.throws(()=>scan(root,{maxBytes}),/maxBytes/)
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

test('enumeration continues past the former depth, directory width and total file cutoffs',t=>{
  const {root,put} = fixture(t)
  const deep='s/'.repeat(60)+'Card.tsx'
  put(deep,'<button/>')
  for (let i=0;i<8200;i++) put('src/section/unit'+i+'.js','')
  put('src/section/zz-last.ts','export const last = true')
  const {coverage,files,limits} = scan(root)
  assert.equal(coverage.scannedFiles,8202)
  assert.equal(coverage.enumerationComplete,true)
  assert.equal(coverage.batches!.length,Math.ceil(8202/256))
  assert.equal(files.get(deep),'<button/>')
  assert.equal(files.get('src/section/zz-last.ts'),'export const last = true')
  assert.deepEqual(limits,[])
})

test('progress events cover the final batch and all source readers evict prior batches',t=>{
  const {root,put} = fixture(t)
  const entries=[['a.js','abc'],['b.js','é'],['c.js',''],['d.js','efg'],['e.js','123456']]
  for (const [file,text] of entries) put(file,text)
  const progress:SourceBatch[]=[]
  const counts:number[]=[]
  const {files,coverage,included} = scan(root,{maxFiles:2,maxBytes:5,onBatch:(batch,total)=>{
    progress.push(batch)
    counts.push(total)
  }})
  assert.deepEqual(progress,coverage.batches)
  assert.deepEqual(progress.map(b=>[b.index,b.files,b.bytes,b.oversized]),[[1,2,5,false],[2,2,3,false],[3,1,6,true]])
  assert.deepEqual(counts,[2,4,5])
  assert.deepEqual(included.map(i=>i.batch),[1,1,2,2,3])
  assert.deepEqual(residentBatch(files),{batch:3,files:1})
  assert.equal(files.get('a.js'),'abc')
  assert.deepEqual(residentBatch(files),{batch:1,files:1})
  assert.equal(files.get('b.js'),'é')
  assert.deepEqual(residentBatch(files),{batch:1,files:2})
  assert.equal(files.get('c.js'),'')
  assert.deepEqual(residentBatch(files),{batch:2,files:1})
  assert.deepEqual([...files.entries()],entries)
  assert.deepEqual([...files.values()],entries.map(e=>e[1]))
  const visited:string[][]=[]
  files.forEach((text,file)=>visited.push([file,text]))
  assert.deepEqual(visited,entries)
  assert.deepEqual(residentBatch(files),{batch:3,files:1})
  assert.throws(()=>files.set('a.js','changed'),/Read-only/)
  assert.throws(()=>files.delete('a.js'),/Read-only/)
  assert.throws(()=>files.clear(),/Read-only/)
})

test('same-size edits and removals between batches fail closed on reread',t=>{
  const {root,put}=fixture(t)
  put('a.ts','export const a=1')
  put('b.ts','export const b=2')
  put('c.ts','export const c=3')
  const {files}=scan(root,{maxFiles:1})
  put('a.ts','export const a=4')
  rmSync(join(root,'b.ts'))
  assert.throws(()=>files.get('a.ts'),/stable revision/)
  assert.throws(()=>files.get('b.ts'),/stable revision/)
})

test('BOM-encoded UTF-16 and NUL separator literals are readable while arbitrary binary stays out',t=>{
  const {root,put}=fixture(t)
  const source='export const title = "Café"'
  writeFileSync(join(root,'le.ts'),Buffer.from('\ufeff'+source,'utf16le'))
  writeFileSync(join(root,'be.ts'),Buffer.from('\ufeff'+source,'utf16le').swap16())
  put('separator.ts','export const key=(parts:string[])=>parts.join("\u0000")')
  put('invalid.js','let x=0\x00')
  put('bad.css','a{padding:\x00}')
  writeFileSync(join(root,'corrupt.ts'),Buffer.from([0xf7,0xff,0x80]))
  const result = scan(root,{maxBytes:1})
  assert.equal(result.files.get('le.ts'),source)
  assert.equal(result.files.get('be.ts'),source)
  assert.ok(result.files.get('separator.ts')!.includes('\u0000'))
  assert.equal(result.coverage.scannedFiles,3)
  assert.deepEqual(result.omitted.map(o=>o.file).sort(),['bad.css','corrupt.ts','invalid.js'])
})
