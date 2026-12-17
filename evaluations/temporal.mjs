// Retrospective replay at two revisions. The older evidence is an evaluation input only.
// Never import these inferred preferences into a user's live project journal.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {recommend} from '../packages/partner/learning.ts'

const load=name=>JSON.parse(readFileSync(new URL('./temporal/'+name+'.json',import.meta.url),'utf8'))
for (const [prefix,trainingName,revision] of [
  ['','training','e067ce06076929b5e2826422e97a26a4db004549'],
  ['fresh-','training','e067ce06076929b5e2826422e97a26a4db004549'],
  ['aug-','july-training','84f86e2f204308b40bcb795c3feca6333119f59b']
]) {
  const entries=load(trainingName).map((event,i)=>({event,id:'earlier-'+i,current:true,revision}))
  console.log(prefix==='aug-'?'Final held-out period':'Calibration sample '+(prefix||'initial'))
  const tasks=load(prefix+'candidates')
  const predictions=tasks.map(task=>{
    const result=recommend(task,entries)
    assert.equal(result.baseline,recommend(task,[]).recommended)
    assert.equal(result.recommended,recommend({...task,options:[...task.options].reverse()},entries).recommended)
    return {id:task.id,cold:result.baseline,withHistory:result.recommended,signals:result.learning.applied.map(x=>x.trait).join(', ')}
  })
  const grades=load(prefix+'grades')
  for(const set of [grades,load(prefix+'questions'),load(prefix+'labels')])
    assert.deepEqual(set.map(row=>row.id),tasks.map(row=>row.id))
  const results=predictions.map((p,i)=>({...p,closest:grades[i].choice,confidence:grades[i].confidence}))
  console.table(results)
  const hits=field=>results.filter(r=>r[field]===r.closest).length
  const regressions=results.filter(r=>r.cold===r.closest&&r.withHistory!==r.closest)
  console.log('Closest to later shipped design out of '+results.length, {cold:hits('cold'),withHistory:hits('withHistory'),regressions:regressions.length})
  // Only enforce known fixes on the two calibration sets. Report the independent
  // period without optimizing on its labels, including ties and regressions.
  if (prefix!=='aug-') assert.equal(regressions.length,0)
}
