import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync} from 'node:fs'
import {join, dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {Records} from '../skills/design-loop/scripts/records.mjs'
import {inspect} from '../skills/design-loop/scripts/legacy.mjs'
const script = fileURLToPath(new URL('../skills/design-loop/scripts/records.mjs',import.meta.url))
const sha = s => createHash('sha256').update(s).digest('hex')
const stamp = '2026-12-16T18:12:00.000Z'
const actions = {options:'choose',design:'approve',lesson:'adopt',transfer:'share'}

function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),'dl-records-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const db=new Records(root)
  function put(path,data) {
    mkdirSync(dirname(join(root,path)),{recursive:true})
    writeFileSync(join(root,path),typeof data==='string'?data:JSON.stringify(data))
  }
  function run(...args) {
    const result=spawnSync(process.execPath,[script,...args,'--root',root],{encoding:'utf8'})
    assert.equal(result.status,0,result.stderr)
    return JSON.parse(result.stdout)
  }
  function review(id,kind,deps=[],task='queue') {
    const doc='docs/'+id+'.md', proof='checks/'+id+'.txt'
    put(doc, 'Task input for '+id)
    put(proof,'Independent test log for '+id)
    const paths=[doc]
    if(kind==='lesson') paths.push('.design-loop/knowledge/'+id+'.json')
    for(const dep of deps){
      paths.push('.design-loop/reviews/'+dep+'.json')
      if(actions[db.json('.design-loop/reviews/'+dep+'.json').kind]) paths.push('.design-loop/decisions/'+dep+'.json')
    }
    const r={id,task,kind,dependsOn:deps,author:'one',reviewer:'two',at:stamp,method:'Independent keyboard check',
      subject:db.snapshot(paths),evidence:db.snapshot([proof]),
      checks:[{case:'cancel',expected:'focus returns',observed:'focus returned',evidence:proof,result:'pass'}],verdict:'pass'}
    put('.design-loop/reviews/'+id+'.json',r)
    return r
  }
  function accept(id) {
    const r=db.review(id)
    const d={id,action:actions[r.kind],by:'Owner',reason:'Retain the active item',at:stamp,subject:r.subject.digest,
      review:sha(db.read('.design-loop/reviews/'+id+'.json'))}
    if(r.kind==='options')d.option='B'
    put('.design-loop/decisions/'+id+'.json',d)
    return d
  }
  function candidate(id='resume',supersedes=[]) {
    put('.design-loop/knowledge/'+id+'.json',{id,scope:'queue',trigger:'cancel review',tags:['focus','selection'],
      steps:['Restore the initiating item'],exception:'Item removed',test:'Dismiss and reopen',revisit:'Route changed',supersedes})
  }
  return {root,db,put,run,review,accept,candidate}
}

test('owner choices bind evidence and the exact review, then dependent work',t=>{
  const {db,put,review,accept,run}=fixture(t)
  review('pick','options')
  assert.throws(()=>db.gate('pick'))
  const pick=accept('pick')
  assert.equal(pick.review,run('check','pick').review)
  review('trial','prototype',['pick'])
  review('contract','design',['trial'])
  assert.throws(()=>db.gate('contract'))
  assert.throws(()=>review('code','build',['contract']))
  accept('contract')
  review('code','build',['contract'])
  review('checks','verify',['code'])
  assert.equal(run('gate','checks').current,true)
  put('.design-loop/decisions/pick.json',{...pick,option:'C'})
  assert.throws(()=>db.gate('checks'),/changed/)
})

test('same-author, unrun, unbound, missing and stale evidence never pass',t=>{
  const {db,put,review}=fixture(t)
  const r=review('audit','audit')
  for(const changed of [{reviewer:' ONE '},{checks:[]},{verdict:'blocked'},{checks:[{...r.checks[0],result:'fail'}]},
    {checks:[{...r.checks[0],evidence:'not-checked'}]},{evidence:r.subject}]){
    put('.design-loop/reviews/audit.json',{...r,...changed})
    assert.throws(()=>db.review('audit'))
  }
  put('.design-loop/reviews/audit.json',r)
  put('checks/audit.txt','replacement')
  assert.throws(()=>db.review('audit'),/changed/)
  assert.equal(db.status().reviews[0].state,'paused')
})

test('review history cannot be reused for a different task or skipped',t=>{
  const {db,review,accept}=fixture(t)
  review('pick','options')
  accept('pick')
  review('trial','prototype',['pick'],'inbox')
  assert.throws(()=>db.review('trial'),/task/)
  for(const kind of ['build','verify','design']){
    review('skip',kind)
    assert.throws(()=>db.review('skip'))
  }
})

test('an edit to an approved review invalidates its decision',t=>{
  const {db,review,accept,put}=fixture(t)
  const r=review('pick','options')
  accept('pick')
  put('.design-loop/reviews/pick.json',{...r,reviewer:'different'})
  assert.throws(()=>db.gate('pick'),/outdated/)
})

test('candidate becomes retrievable only after independent review and adoption',t=>{
  const {put,review,accept,run,candidate}=fixture(t)
  const other=fixture(t)
  candidate()
  assert.deepEqual(run('recall').matches,[])
  review('audit','audit')
  review('resume','lesson',['audit'])
  assert.deepEqual(run('recall').matches,[])
  accept('resume')
  assert.equal(run('recall','cancel','focus').matches[0].id,'resume')
  assert.deepEqual(run('recall','unrelated').matches,[])
  assert.deepEqual(other.run('recall','focus').matches,[])
  put('docs/audit.md','source shifted')
  assert.deepEqual(run('recall','focus').matches,[])
})

test('retired procedures stay retired when a replacement goes stale',t=>{
  const {db,review,put,accept,candidate}=fixture(t)
  review('audit','audit')
  for (const id of ['one','two']) {
    candidate(id,id==='one'?[]:['one'])
    review(id,'lesson',['audit'])
    accept(id)
  }
  assert.deepEqual(db.recall().matches.map(e=>e.id),['one'])
  put('.design-loop/retired/one.json',{reason:'Changed pattern'})
  assert.deepEqual(db.recall().matches.map(e=>e.id),['two'])
  put('docs/two.md','changed')
  assert.deepEqual(db.recall().matches,[])
})

test('snapshot refuses paths outside scope and private files',t=>{
  const {db,root,put}=fixture(t)
  put('.env','sample')
  put('directory/input.txt','fixture')
  for(const p of ['../foo','/etc/example','.env','directory/../.env','directory','C:\\path']){
    assert.throws(()=>db.snapshot([p]))
  }
  if(process.platform!=='win32'){
    symlinkSync('directory',join(root,'alias'))
    assert.throws(()=>db.snapshot(['alias/input.txt']),/Symlink/)
  }
})

test('legacy input changes pause v0.1 tasks, including decision revisions and shared context',t=>{
  const {root,put}=fixture(t)
  const base='.design-loop/features/old/'
  const records=[]
  put('.design-loop/context.md','original')
  for(const step of ['brief','map','options']){
    put(base+step+'.md',step)
    records.push({step,digest:sha(step),files:{},...(step==='brief'?{basis:sha('original')}:{})})
  }
  // Fixed prior-format representation, independent of the reader.
  const prefix='[{"basis": "'+sha('original')+'", "digest": "'+sha('brief')+'", "files": {}, "step": "brief"}, '+
    '{"digest": "'+sha('map')+'", "files": {}, "step": "map"}, {"digest": "'+sha('options')+'", "files": {}, "step": "options"}]'
  records.push({step:'choose',by:'Owner',option:'C',note:'Interrupted',revision:sha(prefix).slice(0,12)})
  put(base+'state.json',{id:'old',schema:1,records})
  assert.equal(inspect(root,'old').next,'prototype')
  records[3].revision='stale'
  put(base+'state.json',{id:'old',schema:1,records})
  assert.equal(inspect(root,'old').revisit,'choose')
  put(base+'options.md','new options')
  assert.equal(inspect(root,'old').revisit,'options')
  put('.design-loop/context.md','revised')
  assert.equal(inspect(root,'old').revisit,'brief')
})

test('a choice dated after its dependent review blocks use',t=>{
  const {db,review,accept,put}=fixture(t)
  review('pick','options')
  const choice=accept('pick')
  put('.design-loop/decisions/pick.json',{...choice,at:'2026-12-16T19:00:00Z'})
  review('trial','prototype',['pick'])
  assert.throws(()=>db.review('trial'),/postdates/)
})

test('malformed candidates cannot suppress current guidance or appear verified',t=>{
  const {db,put,review,accept,candidate}=fixture(t)
  review('audit','audit')
  candidate()
  review('resume','lesson',['audit'])
  accept('resume')
  put('.design-loop/knowledge/wrong_name.json', 'incomplete')
  assert.deepEqual(db.recall().matches.map(item=>item.id),['resume'])
  candidate('empty')
  const path='.design-loop/knowledge/empty.json'
  put(path,{...db.json(path),steps:[]})
  review('empty','lesson',['audit'])
  assert.throws(()=>db.review('empty'),/Invalid lesson/)
  put('.design-loop/retired/resume.json',{})
  assert.throws(()=>db.gate('resume'),/retired/)
  assert.equal(db.status().reviews.find(r=>r.id==='resume').state,'paused')
})

test('dependent checks must include the actual work',t=>{
  const {db,review,put,accept}=fixture(t)
  review('pick','options')
  accept('pick')
  const h=review('trial','prototype',['pick'])
  h.subject=db.snapshot(h.subject.files.filter(f=>f.endsWith('.json')))
  put('.design-loop/reviews/trial.json',h)
  assert.throws(()=>db.review('trial'),/work itself/)
})

test('two adopted procedures with the same scope and trigger are withheld until resolved',t=>{
  const {db,put,review,accept,candidate}=fixture(t)
  review('audit','audit')
  for (const id of ['first','second']) {
    candidate(id)
    review(id,'lesson',['audit'])
    accept(id)
  }
  assert.deepEqual(db.recall().matches,[])
  assert.equal(db.recall().excluded.length,2)
  put('.design-loop/retired/first.json',{})
  assert.equal(db.recall().matches[0].id,'second')
})

test('legacy verification binds exact IDs and outcomes across all linked implementations',t=>{
  const {db,put,review,run}=fixture(t)
  const fix=review('repair','fix')
  const gallery=review('gallery','storybook')
  const additional={...gallery.checks[0],case:'reopen',expected:'draft survives'}
  put('.design-loop/reviews/gallery.json',{...gallery,checks:[additional]})
  const verification=review('verification','verify',[fix.id,gallery.id])
  const check={...verification.checks[0],case:'reopen',expected:'draft survives'}
  const path='.design-loop/reviews/verification.json'
  for(const changed of [[],[{...check,case:'another'}],[{...check,expected:'button visible'}],
    [check,{...check,expected:'weakened'}]]){
    put(path,{...verification,checks:[...verification.checks,...changed]})
    assert.throws(()=>db.gate('verification'),/original case|Conflicting/)
    assert.equal(db.status().reviews.find(row=>row.id==='verification').state,'paused')
  }
  put(path,{...verification,checks:[check,...verification.checks]})
  assert.equal(run('gate','verification').current,true)
})
