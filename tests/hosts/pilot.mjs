// Optional, aggregate-only checks of the engine selected by a native host.
// Inputs are an explicitly approved source export and a fresh profile directory.
// Neither the export nor the target app is ever used as an engine working tree.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {closeSync,copyFileSync,lstatSync,mkdirSync,openSync,readFileSync,readdirSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {isAbsolute,join,relative,sep} from 'node:path'
import {performance} from 'node:perf_hooks'
import manifest from '../../plugin.json' with {type:'json'}

const [host,installed,source,directory,baseline]=process.argv.slice(2)
if (!host || ![source,directory,installed].every(p=>p && isAbsolute(p)) || baseline && !isAbsolute(baseline))
  throw Error('Use absolute paths for the project export, disposable sandbox and trusted engines')
const root=realpathSync(source)
const temp=realpathSync(directory)
const app=join(temp,'pilot-'+host)
const inside=(parent,child)=>{
  const path=relative(parent,child)
  return !isAbsolute(path) && path!=='..' && !path.startsWith('..'+sep)
}
if (inside(root,temp) || inside(temp,root)) throw Error('Keep the project export and sandbox separate')
const tree=(folder,copy=false)=>{
  const hashes=createHash('sha256')
  let files=0
  const dirs=['']
  for (const dir of dirs) for (const name of readdirSync(join(folder,dir)).sort()) {
    if (!dir && name==='.design-loop' && !copy) continue
    if (copy && /^(?:\.git|\.design-loop|node_modules|\.ssh|\.gnupg|\.env(?:\..*)?)$/i.test(name)) continue
    const path=join(dir,name)
    const file=join(folder,path)
    const stat=lstatSync(file)
    if (stat.isDirectory()) {
      if (copy) mkdirSync(join(app,path),{mode:0o700})
      dirs.push(path)
    } else {
      assert.ok(stat.isFile() && stat.nlink===1,'Use a source export with only regular unlinked files')
      const bytes=readFileSync(file)
      hashes.update(JSON.stringify([path,bytes.length])).update(bytes)
      if (copy) copyFileSync(file,join(app,path))
      files++
    }
  }
  return {files,digest:hashes.digest('hex')}
}
const run=(engine,...args)=>{
  // Stream command JSON to a private file instead of truncating a large inventory
  // at a child-process buffer limit. Never print the product or report contents.
  const file=join(app,'.design-loop','qualification.json')
  const fd=openSync(file,'wx',0o600)
  try {
    const output=spawnSync(process.execPath,[engine,...args,'--root',app,'--json'],{cwd:app,stdio:['ignore',fd,'ignore']})
    if (output.error || output.status!==(args.includes('--require-complete')?1:0)) throw Error('Installed engine did not complete '+args[0])
  } finally {closeSync(fd)}
  try {return JSON.parse(readFileSync(file,'utf8'))} finally {rmSync(file)}
}
mkdirSync(app,{mode:0o700})
try {
  const exported=tree(root,true)
  assert.deepEqual(tree(app),exported)
  const notes=join(app,'.design-loop')
  mkdirSync(notes,{mode:0o700})
  const owner='# Preserved owner account\n'
  writeFileSync(join(notes,'PRODUCT.md'),owner,{flag:'wx',mode:0o600})
  const old=baseline?run(realpathSync(baseline),'init'):undefined
  const start=performance.now()
  const current=run(installed,'init')
  const firstMs=Math.round(performance.now()-start)
  assert.equal(current.engine,manifest.version)
  assert.ok(current.coverageDetail.scannedFiles>0,'Select a supported product export')
  assert.equal(current.coverageDetail.scannedFiles+current.coverageDetail.skippedFiles,current.coverageDetail.eligibleFiles)
  assert.equal(current.coverageDetail.batches.reduce((n,b)=>n+b.files,0),current.coverageDetail.scannedFiles)
  assert.ok(current.areas.length>0,'Choose a product with production areas')
  const gallery=run(installed,'storybook','--setup','--require-complete')
  assert.equal(gallery.setup.complete,false)
  assert.equal(gallery.setup.dispatch.length,3)
  assert.equal(gallery.setup.counts.targets,gallery.plan.length)
  assert.deepEqual(gallery.setup.batches.flatMap(b=>b.targets).sort(),gallery.plan.map(p=>p.target).sort())
  console.log('PASS · Installed Storybook survey '+JSON.stringify(gallery.setup.counts)+' in '+gallery.setup.batches.length+' batches')
  const status=run(installed,'status')
  assert.equal(status.baseline.state,'current')
  assert.equal(status.baseline.digest,current.digest)
  assert.equal(status.survey.state,'current')
  assert.equal(status.survey.counts.pending,current.areas.length)
  assert.equal(status.survey.counts['source-checked'],0)
  const queue=run(installed,'survey','--next','3')
  assert.equal(queue.areas.length,Math.min(3,current.areas.length))
  assert.equal(queue.more+queue.areas.length,current.areas.length)
  assert.equal(queue.digest,current.digest)
  assert.equal(readFileSync(join(notes,'PRODUCT.md'),'utf8'),owner)
  assert.ok(readFileSync(join(notes,'reports/current/PRODUCT.md'),'utf8').length>owner.length)
  assert.ok(readFileSync(join(notes,'reports/current/NAVIGATION.md'),'utf8').trim())
  const routes=JSON.parse(readFileSync(join(notes,'intelligence/route-registry.json'),'utf8'))
  assert.equal(routes.digest,current.digest)
  assert.ok(Array.isArray(routes.stateTransitions))
  assert.ok(Array.isArray(routes.routes))
  const recommendations=JSON.parse(readFileSync(join(notes,'learning/recommendations.json'),'utf8'))
  assert.equal(recommendations.digest,current.digest)
  const live=run(installed,'reconcile')
  assert.equal(live.digest,current.digest)
  assert.equal(live.patterns.length,recommendations.patterns.length)
  assert.deepEqual(live.written,[])
  assert.equal(live.knowledge.length,0)
  assert.equal(live.stats.active,0)
  assert.equal(live.stats.corrections,0)
  if (old) {
    assert.notEqual(old.engine,current.engine,'BASELINE_ENGINE must be an earlier release')
    assert.notEqual(old.digest,current.digest)
    assert.ok(current.saved.run>old.saved.run)
    assert.ok(lstatSync(join(app,old.saved.archive.report)).isFile())
  }
  const finish=run(installed,'finish','--write','--require-complete')
  assert.equal(finish.ok,false)
  assert.equal(finish.digest,current.digest)
  assert.equal(finish.investigation,'partial')
  assert.equal(finish.review.state,'pending')
  assert.equal(finish.runtime,'not-assessed')
  assert.equal(finish.survey['source-checked'],0)
  assert.equal(finish.survey.pending,current.areas.length)
  assert.ok(lstatSync(join(app,finish.report)).isFile())
  assert.equal(finish.written,true)
  const again=performance.now()
  const repeat=run(installed,'init')
  const warmMs=Math.round(performance.now()-again)
  assert.equal(repeat.digest,current.digest)
  assert.equal(repeat.saved.reused,true)
  assert.equal(repeat.saved.run,current.saved.run)
  assert.deepEqual(repeat.saved.updated,[])
  assert.equal(repeat.indexing.reused+repeat.indexing.uncacheable,repeat.indexing.examined)
  assert.deepEqual(tree(app),exported)
  const appSummary={host,from:old?.engine,version:current.engine,sourceFiles:exported.files,
    scanned:current.coverageDetail.scannedFiles,omitted:current.coverageDetail.skippedFiles,batches:current.coverageDetail.batches.length,
    areas:current.areas.length,pending:status.survey.counts.pending,states:routes.stateTransitions.length,urls:routes.routes.length,
    investigation:finish.investigation,review:finish.review.state,gate:1,patterns:live.patterns.length,active:live.stats.active,traces:current.workflow.traces.length,reused:repeat.indexing.reused,firstMs,warmMs,unchanged:true,digest:current.digest}
  console.log('PILOT '+JSON.stringify(appSummary))
} finally {
  rmSync(app,{recursive:true,force:true})
}
