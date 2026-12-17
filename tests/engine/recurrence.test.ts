import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compareFindings, type RecurrenceHistory } from '../../packages/init/recurrence.js'
import type { Baseline, Finding } from '../../packages/init/types.js'

const files = new Map([
  ['src/Checkout.tsx','PRIVATE_SOURCE_MARKER'],
  ['src/ui/Button.tsx','PRIVATE_COMPONENT_MARKER'],
  ['src/theme.css','PRIVATE_CSS_MARKER']
])
const issue = (line:number, fields:Partial<Finding>={}):Finding => ({
  category:'components',rule:'shared-control-bypass',file:'src/Checkout.tsx',line,
  confidence:'medium',severity:'warning',action:'PRIVATE_ACTION_MARKER',message:'PRIVATE_MESSAGE_MARKER',
  related:[{file:'src/ui/Button.tsx',line:12}],...fields
})
function scan(digest:string,findings:Finding[]):Baseline {
  const counts = {eligibleFiles:3,eligibleBytes:200,scannedFiles:3,scannedBytes:200,skippedFiles:0,skippedBytes:0}
  return {
    version:1,engine:'0.5.0',digest,sourceDigest:digest,findings,limits:[],next:'',
    counts:{files:3,components:2,stories:0,tokens:0,nodes:3,edges:0,findings:findings.length},
    stats:{components:{},architecture:{},styles:{},profile:{}},stack:[],appRoots:[],backend:{},
    storybook:{state:'not-detected',configFiles:[],storyFiles:[],unlinkedComponents:[],
      sourceWithoutIndex:[],freshness:'unknown',verification:'not-run'},
    coverageDetail:{...counts,maxFiles:1,maxBytes:100,enumerationComplete:true,areas:[],skippedSamples:[],
      excluded:{ignored:0,nested:0,generated:0,hidden:0,sensitive:0,links:0,unsupported:0},exclusionSamples:[]},
    stages:['Application scope','Styling','Architecture','Component reuse','Design signals']
      .map(name=>({name,state:'complete',detail:''}))
  }
}

test('identity follows a rule through a line move, disappearance and exact source rollback',()=>{
  const first = scan('a',[issue(10)])
  const a = compareFindings(first,files)
  assert.equal(a.report.mode,'initial')
  assert.equal(a.report.counts.new,1)
  assert.doesNotMatch(JSON.stringify(a),/PRIVATE_/)
  const stored = JSON.parse(JSON.stringify(a.history)) as RecurrenceHistory
  assert.deepEqual(compareFindings(first,files,stored),a)
  const b = compareFindings(scan('b',[issue(30,{severity:'error',message:'Changed copy'})]),files,stored)
  assert.equal(b.report.mode,'compared')
  assert.deepEqual(b.report.items.map(x=>[x.state,x.previousLine,x.line]),[['persisting',10,30]])
  const c = compareFindings(scan('c',[]),files,b.history)
  assert.equal(c.report.counts.noLongerObserved,1)
  const d = compareFindings(scan('d',[]),files,c.history)
  assert.equal(d.report.items.length,0)
  const e = compareFindings(first,files,d.history)
  assert.deepEqual(e.report.items.map(x=>[x.state,x.previousLine,x.line]),[['reappeared',30,10]])
  assert.equal(e.report.previousDigest,'d')
  assert.deepEqual(compareFindings(first,files,e.history),e)
  assert.deepEqual(a.history,stored)
})

test('repeated same-line issues use one prior occurrence each and preserve exact positions first',()=>{
  const a = compareFindings(scan('a',[issue(2),issue(5),issue(5),issue(8)]),files)
  const b = compareFindings(scan('b',[issue(5),issue(14)]),files,a.history)
  assert.equal(b.report.counts.persisting,2)
  assert.equal(b.report.counts.noLongerObserved,2)
  assert.ok(b.report.items.some(x=>x.line===5 && x.previousLine===5 && x.state==='persisting'))
  const findings = [issue(5),issue(5),issue(5),issue(14),issue(18)]
  const c = compareFindings(scan('c',findings),files,b.history)
  assert.deepEqual(c.report.counts,{new:1,persisting:2,noLongerObserved:0,reappeared:2,unknown:0})
  assert.deepEqual(compareFindings(scan('c',[...findings].reverse()),files,b.history),c)
  assert.equal(c.history.series.length,1)
  assert.equal(c.history.series[0].active.length,5)
  assert.equal(c.history.series[0].absent.length,0)
})

test('unavailable sources, missing analyzers and incomplete coverage cannot imply a fix or return',()=>{
  const a = compareFindings(scan('a',[issue(2)]),files)
  const c = compareFindings(scan('c',[]),files,a.history)
  for (const gap of ['partial','no check','no coverage','unsupported','skipped','source','related','missing findings','aliases']) {
    const visible = new Map(files)
    const incomplete = scan('b',[])
    switch (gap) {
      case 'partial': incomplete.coverageDetail!.enumerationComplete=false; break
      case 'no check': incomplete.stages=incomplete.stages.filter(s=>s.name!=='Component reuse'); break
      case 'no coverage': delete incomplete.coverageDetail; break
      case 'unsupported': incomplete.stages.find(s=>s.name==='Component reuse')!.state='skipped'; break
      case 'skipped': incomplete.coverageDetail!.skippedFiles=1; break
      case 'source': visible.delete('src/Checkout.tsx');visible.set('src/Other.tsx',''); break
      case 'related': visible.delete('src/ui/Button.tsx');visible.set('src/ui/Input.tsx',''); break
      case 'missing findings': incomplete.counts.findings=1; break
      case 'aliases': incomplete.limits.push('Path aliases not resolved'); break
    }
    const b = compareFindings(incomplete,visible,a.history)
    assert.equal(b.report.counts.unknown,1,gap)
    assert.equal(b.report.counts.noLongerObserved,0,gap)
    assert.ok(b.report.items[0].reason)
    const present = scan('again',[issue(4)])
    assert.equal(compareFindings(present,files,b.history).report.counts.persisting,1,gap)
    incomplete.findings=[issue(3)]
    incomplete.counts.findings++
    const partialReturn = compareFindings(incomplete,visible,c.history)
    assert.equal(partialReturn.report.counts.reappeared,0,gap)
    assert.equal(compareFindings(present,files,partialReturn.history).report.counts.reappeared,1,gap)
  }
})

test('an unsupported source parse cannot clear an existing issue while unrelated review and backend gaps do not block it',()=>{
  const a = compareFindings(scan('a',[issue(2)]),files)
  const gap = scan('b',[issue(1,{category:'discovery',rule:'unsupported-script'})])
  const b = compareFindings(gap,files,a.history)
  assert.equal(b.report.counts.noLongerObserved,0)
  assert.equal(b.report.counts.unknown,2)
  const c = scan('c',[])
  c.limits=['Backend files fingerprinted only.','Current review sample misses one area.']
  c.stages.push({name:'Independent review',state:'pending',detail:''})
  assert.equal(compareFindings(c,files,b.history).report.counts.noLongerObserved,1)
})

test('different files and categories never share a match and an engine upgrade establishes a new reference',()=>{
  const a = compareFindings(scan('a',[issue(8)]),files)
  const b = compareFindings(scan('b',[issue(8,{file:'src/ui/Button.tsx'}),issue(8,{category:'architecture'})]),files,a.history)
  assert.deepEqual(b.report.counts,{new:2,persisting:0,noLongerObserved:1,reappeared:0,unknown:0})
  const changed = scan('a',[issue(8)])
  changed.engine='0.6.0'
  const c = compareFindings(changed,files,b.history)
  assert.equal(c.report.mode,'engine-changed')
  assert.equal(c.report.counts.new,1)
  assert.equal(c.report.counts.reappeared,0)
  assert.equal(c.report.counts.noLongerObserved,0)
  assert.throws(()=>compareFindings(changed,files,{...c.history,digest:'incorrect'}),/Incompatible/)
})

test('all findings contribute even when the display and former collection limits are exceeded',()=>{
  const rows = Array.from({length:4000},(_,i)=>issue(i+1))
  const a = compareFindings(scan('a',rows),files)
  const b = compareFindings(scan('b',rows.slice(1000)),files,a.history)
  const c = compareFindings(scan('c',rows),files,b.history)
  assert.equal(c.report.counts.persisting,3000)
  assert.equal(c.report.counts.reappeared,1000)
  assert.equal(c.report.items.length,4000)
})

test('an unresolved UI import obscures the dependent signal without silencing other areas',()=>{
  const css = issue(7,{file:'src/theme.css',category:'design',rule:'design.focus',related:[]})
  const a = compareFindings(scan('a',[issue(2),css]),files)
  const b = scan('b',[issue(5,{rule:'unresolved-import',category:'discovery',related:[]})])
  b.limits.push('Some local imports or path aliases could not be resolved')
  const result = compareFindings(b,files,a.history)
  assert.deepEqual(result.report.counts,{new:1,unknown:1,persisting:0,noLongerObserved:1,reappeared:0})
  assert.equal(result.report.items.find(x=>x.state==='unknown')!.category,'components')
  assert.equal(result.report.items.find(x=>x.state==='noLongerObserved')!.file,'src/theme.css')
})
