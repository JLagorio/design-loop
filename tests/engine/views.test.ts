import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,symlinkSync,truncateSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {test,type TestContext} from 'node:test'
import {prepareViews,checkViews} from '../../packages/init/views.js'

const alpha = 'areas/alpha-0123456789ab.md'
const beta = 'areas/page-2-123456789abc.md'
const gamma = 'areas/'+ 'x'.repeat(52) + '-002233445566.md'
function files(...areas:string[]) {
  const docs=['PRODUCT','DESIGN','ARCHITECTURE','DOMAIN','WORKFLOWS','NAVIGATION'].map(name=>name+'.md')
  const names=[
    ...docs,...docs.map(name=>'reports/current/'+name),
    'intelligence/application-graph.json','intelligence/component-registry.json',
    'intelligence/route-registry.json','intelligence/dependency-map.json','intelligence/workflow-traces.json',
    'design-system/tokens.json','design-system/components.json','design-system/patterns.json',
    'design-system/catalog.json','design-system/inconsistencies.json','storybook/plan.json','storybook/inventory.json','storybook/coverage.json','storybook/gaps.json',
    'audits/coverage.json','audits/baseline.json','audits/profile.json','reports/baseline.html',
    'learning/recommendations.json','backlog/findings.json','backlog/recurrence.json',...areas
  ]
  return Object.fromEntries(names.map(n=>[n,'generated '+n]))
}

function rig(t:TestContext) {
  const root=mkdtempSync(join(tmpdir(),'dl-views-'))
  const path=(name:string)=>join(root,'.design-loop',name)
  mkdirSync(path('cache'),{recursive:true})
  const db=new DatabaseSync(path('state.sqlite'))
  db.exec('PRAGMA application_id=0x444c4f50; PRAGMA user_version=1')
  t.after(()=>{db.close();rmSync(root,{recursive:true,force:true})})
  async function publish(input:Record<string,string>, abort=false) {
    const view=prepareViews(root,input)
    await view.preflight()
    db.exec('BEGIN IMMEDIATE')
    let committed=false
    try {
      view.publish(db)
      if (abort) throw Error('Simulated failure')
      db.exec('COMMIT')
      committed=true
    } finally {
      if (!committed) db.exec('ROLLBACK')
      view.finish(committed)
    }
    return view
  }
  return {db,path,publish,root,read:(name:string)=>readFileSync(path(name),'utf8')}
}

test('area retirement preserves changed and foreign pages while checking live outputs and current notes', async t=>{
  const {root,path,publish,read}=rig(t)
  writeFileSync(path('PRODUCT.md'),'important human notes')
  const first=await publish(files(alpha,beta,gamma))
  assert.equal(first.files.length,Object.keys(files(alpha,beta,gamma)).length)
  assert.equal(read('PRODUCT.md'),'important human notes')
  assert.equal(read('reports/current/PRODUCT.md'),'generated reports/current/PRODUCT.md')
  assert.equal(await checkViews(root),true)
  writeFileSync(path(alpha),'human annotations')
  writeFileSync(path('areas/README.md'),'unmanaged')
  assert.equal(await checkViews(root),false)
  await assert.rejects(publish(files(alpha,beta,gamma)),/differs/)
  const after=await publish(files(gamma))
  assert.ok(after.preserved.includes(alpha))
  assert.equal(existsSync(path(beta)),false)
  assert.equal(read(alpha),'human annotations')
  assert.equal(read('areas/README.md'),'unmanaged')
  assert.equal(await checkViews(root),true)
  assert.deepEqual((await publish(files(gamma))).updated,[])
  rmSync(path(gamma))
  assert.equal(await checkViews(root),false)
  assert.deepEqual((await publish(files(gamma))).updated,[gamma])
  writeFileSync(path('reports/current/PRODUCT.md'),'edited')
  assert.equal(await checkViews(root),false)
  await assert.rejects(publish(files(gamma)),/differs/)
})

test('a commit failure restores updated, removed, and added area pages together',async t=>{
  const {root,path,publish,read}=rig(t)
  await publish(files(alpha,beta))
  const updated=files(alpha,gamma)
  updated[alpha]='changed'
  await assert.rejects(publish(updated,true),/Simulated failure/)
  assert.equal(read(alpha),'generated '+alpha)
  assert.equal(read(beta),'generated '+beta)
  assert.equal(existsSync(path(gamma)),false)
  assert.equal(await checkViews(root),true)
})

test('only generated slugs can become managed paths including records read from disk',async t=>{
  const {root,db,publish}=rig(t)
  for (const bad of ['areas/../outside.md','areas/foo.md','areas/A-123456789abc.md','areas/--abc.md',
    'areas/-abc-123456789abc.md','areas/a--b-123456789abc.md','areas/a--123456789abc.md',
    'areas/'+ 'a'.repeat(53)+'-123456789abc.md','areas/subdir/a-123456789abc.md']) {
    assert.throws(()=>prepareViews(root,files(bad)),/incomplete/)
  }
  const missing=files()
  delete missing['reports/current/DESIGN.md']
  assert.throws(()=>prepareViews(root,missing),/incomplete/)
  await publish(files(alpha))
  db.prepare('INSERT INTO generated_files VALUES(?,?)').run('areas/../../outside.md','0'.repeat(64))
  await assert.rejects(publish(files()),/Unrecognized product map/)
})

test('area links cannot redirect generated files', {skip:process.platform==='win32'},async t=>{
  const {root,path,publish}=rig(t)
  symlinkSync(root,path('areas'),'dir')
  await assert.rejects(publish(files(alpha)),/without links/)
  assert.equal(existsSync(join(root,'alpha-0123456789ab.md')),false)
})

test('checksums cover sparse generated views beyond 128 MiB',async t=>{
  const {root,path,db,publish}=rig(t)
  await publish(files())
  const name='backlog/findings.json'
  const zeros=Buffer.alloc(1024*1024)
  const hash=createHash('sha256')
  for (let i=0;i<129;i++) hash.update(zeros)
  truncateSync(path(name),0)
  truncateSync(path(name),129*zeros.length)
  db.prepare('UPDATE generated_files SET hash=? WHERE path=?').run(hash.digest('hex'),name)
  assert.equal(await checkViews(root),true)
})
