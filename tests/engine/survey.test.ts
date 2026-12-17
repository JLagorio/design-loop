import assert from 'node:assert/strict'
import {existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname, join} from 'node:path'
import {test, type TestContext} from 'node:test'
import {initialize, initStatus} from '../../packages/init/index.js'
import {checkSurvey, surveyStatus, type SurveyCoverage} from '../../packages/init/survey.js'
import {scan} from '../../packages/discovery/source.js'

function workspace(t:TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(),'design-survey-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const file = (path:string)=>join(root,path)
  const put = (path:string,text:string)=>{
    mkdirSync(dirname(file(path)),{recursive:true})
    writeFileSync(file(path),text)
  }
  return {root,file,put}
}

async function project(t:TestContext,count=2) {
  const {root,file,put}=workspace(t)
  for (let i=0;i<count;i++)
    put('src/features/orders-'+i+'/Detail.tsx','\r\nexport const Detail=()=> <button/>\r\n')
  put('tests/Detail.spec.tsx','export const check = true')
  const baseline=await initialize(root)
  const ledger:SurveyCoverage = JSON.parse(readFileSync(file('.design-loop/audits/coverage.json'),'utf8'))
  const prepared=scan(root,{maxFiles:1})
  const status=()=>checkSurvey(root,ledger,prepared)
  const initial=status()
  assert.equal(initial.counts.pending,count)
  assert.equal(initial.remaining.length,count)
  assert.equal(initial.digest,baseline.digest)
  const areas=initial.areas.map(a=>({...a,source:ledger.included.find(f=>f.area===a.id)!.file}))
  function account(i:number,options:{unresolved?:boolean,baseline?:string}={}) {
    const {key,source}=areas[i]
    const lines=['## Area '+key,'','- Baseline '+(options.baseline ?? ledger.digest),
      '- State '+(options.unresolved ? 'unresolved' : 'source-checked'),
      '- Source `'+source+':2`','- Task Review the order on screen '+i]
    return lines.concat(options.unresolved ? [
      '- Unknown Cannot identify the owner of the selection after navigating back.',
      '- Next Compare the parent route and its restoration contract.'
    ] : [
      '- Behavior The detail screen renders a button without a local handler.',
      '- Consequence The visitor must rely on a listener outside the screen.',
      '- Risk Verify activation after restoring the selected order.',
      '- Gap The nearby test declares a constant and skips the button.'
    ]).join('\n')+'\n'
  }
  return {root,file,put,status,account,areas,ledger,prepared}
}

test('missing baseline is read-only and produces no invented progress', async t=>{
  const {root,file}=workspace(t)
  const report=await surveyStatus(root)
  assert.equal(report.state,'missing')
  assert.deepEqual(report.areas,[])
  assert.equal(existsSync(file('.design-loop')),false)
})

test('tracks every production area beyond the independent sample, in one shared task account', async t=>{
  const {root,file,put,status,areas,account}=await project(t,40)
  const page='# Restore an order\n\n'+areas.map((_,i)=>account(i,{unresolved:i===38})).join('\n')
  put(areas[0].path,page)
  const result=await surveyStatus(root,await initStatus(root))
  assert.deepEqual(result,status())
  assert.deepEqual(result.counts,{total:40,pending:0,stale:0,invalid:0,unresolved:1,'source-checked':39})
  assert.deepEqual(result.remaining,[areas[38].id])
  assert.equal(result.areas[36].path,areas[0].path)
  assert.equal(result.verification,'not-assessed')
  assert.doesNotMatch(JSON.stringify(result),/visitor|selection|nearby test/)
  assert.equal(readFileSync(file(areas[0].path),'utf8'),page)
  assert.equal(existsSync(file(areas[1].path)),false)
})

test('requires a genuine local line, distinct observations, and test evidence or an explicit gap', async t=>{
  const {areas,put,status,account}=await project(t)
  const good=account(0)
  const ref=areas[0].source+':2'
  for (const text of [
    good.replace(ref,areas[1].source+':2'),
    good.replace(ref,'tests/Detail.spec.tsx:1'),
    good.replace(ref,'../outside.ts:1'),
    good.replace(ref,areas[0].source+':1'),
    good.replace(ref,areas[0].source+':3'),
    good.replace(ref,areas[0].source+':99999999999999999999'),
    good.replace(/^- Risk .+$/m,'- Risk TBD'),
    good.replace(/^- Consequence .+$/m,''),
    good.replace(/^- Gap .+$/m,''),
    good.replace(/^- Gap .+$/m,'- Test `tests/Detail.spec.tsx:22` Activates the button.'),
    good.replace(/^- Gap .+$/m,'- Test `'+ref+'` Activates the button.'),
    good+'- Source `unknown.js:1`',
    good+good, '~~~\n'+good+'~~~', '# Fake status\n\nAll files checked.'
  ]) {
    put(areas[0].path,text)
    assert.equal(status().areas[0].state,'invalid',text)
  }
  put(areas[0].path,good.replace(/^- Gap .+$/m,'- Test `tests/Detail.spec.tsx:1` Declares a constant without testing activation.'))
  assert.equal(status().areas[0].state,'source-checked')
  put(areas[0].path,good+'\n'+account(1).replace('screen 1','screen 0'))
  assert.equal(status().counts.invalid,2)
})

test('surveys preserve history, expose conflicts and invalidate stale observations without reading removed sources', async t=>{
  const {areas,put,status,account,root,ledger}=await project(t)
  const old=account(0,{baseline:'e'.repeat(64)}).replace(areas[0].source,'removed.ts')
  put(areas[0].path,old)
  assert.equal(status().areas[0].state,'stale')
  put(areas[0].path,old+'\n'+account(0)+'\n'+account(1))
  assert.equal(status().counts['source-checked'],2)
  put(areas[1].path,account(1,{unresolved:true}))
  assert.equal(status().areas[1].state,'invalid')
  put(areas[0].source,'export const Detail=()=> null')
  assert.equal((await surveyStatus(root)).state,'stale')
  assert.equal(checkSurvey(root,ledger,scan(root)).state,'stale')
})

test('never follows redirected knowledge pages or trusts a modified coverage ledger', async t=>{
  const {root,areas,file,put,status,account,ledger,prepared}=await project(t)
  const baseline=await initStatus(root)
  put('.design-loop/knowledge/private-note.md',account(0)+'\n'+account(1))
  symlinkSync(file('.design-loop/knowledge/private-note.md'),file(areas[0].path))
  linkSync(file('.design-loop/knowledge/private-note.md'),file(areas[1].path))
  assert.equal(status().counts.invalid,2)
  assert.equal((await surveyStatus(root)).counts.invalid,2)
  const forged=structuredClone(ledger)
  forged.productionAreas[0].page='areas/../../outside.md'
  assert.equal(checkSurvey(root,forged,prepared).state,'damaged')
  put('.design-loop/audits/coverage.json',JSON.stringify(forged))
  assert.equal((await surveyStatus(root,baseline)).state,'damaged')
  rmSync(file('.design-loop/knowledge'),{recursive:true})
  symlinkSync(root,file('.design-loop/knowledge'))
  assert.equal(status().state,'damaged')
})
