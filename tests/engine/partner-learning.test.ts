import assert from 'node:assert/strict'
import { test } from 'node:test'
import { recommend } from '../../packages/partner/learning.ts'
import type { Entry, Event, Opportunity, Trait } from '../../packages/partner/types.ts'

type Decision = Extract<Event, { kind: 'decision' }>
type Outcome = Extract<Event, { kind: 'outcome' }>
const evidence = [{ file: 'src/review.tsx', line: 12 }]
const item: Opportunity = {
  id: 'changes', workflow: 'Approve changes', title: 'Inspect changes before applying',
  hypothesis: 'Keep evidence visible during review', metric: 'repeated opens',
  score: 5, reason: 'Frequent switching', evidence, traits: ['confirmation', 'clarity', 'context'],
  options: [
    { id: 'guided', title: 'Step through changes', benefits: ['confirmation', 'clarity', 'accessibility'],
      costs: ['context'], steps: ['Open review'], risk: 'Lose position' },
    { id: 'drawer', title: 'Compare alongside', benefits: ['context', 'clarity'],
      costs: ['speed'], steps: ['Open details'], risk: 'Longer inspection' },
    { id: 'direct', title: 'One click', benefits: ['context', 'speed'],
      costs: ['confirmation'], steps: ['Apply'], risk: 'Wrong target' }
  ]
}

function decision(id: string, workflow: string, patch: Partial<Decision> = {}): Entry {
  return { id, current: true, revision: 'r1', event: {
    kind: 'decision', workflow, trait: 'context', direction: 'prefer', when: ['clarity', 'confirmation'],
    reason: 'Reviewers compare evidence while deciding.', evidence, ...patch
  } }
}

function outcome(id: string, target: string, patch: Partial<Outcome> = {}): Entry {
  return { id, current: true, revision: 'r1', event: {
    kind: 'outcome', target, metric: 'repeated opens', better: 'lower', before: 4, after: 2,
    guardrails: true, evidence, ...patch
  } }
}

const first = decision('a', 'Review proposals')
const second = decision('b', 'Confirm edits', { evidence:[...evidence,{file:'edit.ts',line:2}], when: ['confirmation', 'clarity'] })
const learned = (entries: Entry[]) => recommend(item, entries)

test('two independent approvals change an unseen workflow, repeated votes cannot amplify them', () => {
  const cold = learned([])
  assert.equal(cold.recommended, 'guided')
  assert.equal(cold.baseline, cold.recommended)
  assert.equal(cold.learning.changed, false)
  assert.equal(learned([first]).recommended, cold.baseline)
  const repeat = decision('again', '   REVIEW   proposals  ')
  assert.equal(learned([first, repeat]).recommended, cold.baseline)
  const result = learned([first, second])
  assert.equal(result.baseline, cold.baseline)
  assert.equal(result.recommended, 'drawer')
  assert.equal(result.learning.changed, true)
  assert.equal(result.learning.applied[0].scope, 'transfer')
  assert.equal(result.learning.applied[0].sharedEvidence, true)
  assert.match(result.explanation, /independence/)
  assert.deepEqual(result.learning.applied[0].decisions, ['a', 'b'])
  assert.equal(result.learning.measured.wins, 0)
  assert.match(result.explanation, /context/)
  assert.deepEqual(learned([second, repeat, first]).rankings, result.rankings)
  assert.deepEqual(learned([second, first]), result)
})

test('all conditions are required and different or empty conditions do not pool support', () => {
  const local = decision('here', item.workflow)
  assert.equal(learned([local]).recommended, 'drawer')
  const other: Opportunity = { ...item, traits: ['confirmation', 'context'] }
  assert.deepEqual(recommend(other, [first, second, local]).learning.applied, [])
  const partial = decision('partial', 'Review archives', { when: ['clarity'] })
  assert.deepEqual(learned([first, partial]).learning.applied, [])
  const unscoped = ['Review proposals', 'Confirm edits'].map(w => decision(w, w, { when: [] }))
  assert.deepEqual(learned(unscoped).learning.applied, [])
  assert.equal(learned([decision('same', 'approve changes', { when: [] })]).learning.applied[0].scope, 'local')
})

test('staleness, contrary decisions, withdrawal and an explicit local exception change reuse', () => {
  const exception = decision('except', 'Review invoices', { direction: 'avoid' })
  const held = learned([first, second, exception])
  assert.equal(held.recommended, held.baseline)
  assert.match(held.learning.held[0].reason, /conflict/i)
  const stale = learned([first, { ...second, current: false }, outcome('ignored', 'b')])
  assert.equal(stale.recommended, stale.baseline)
  assert.deepEqual(stale.learning.stale, ['b'])
  assert.equal(stale.learning.measured.wins, 0)
  const local = decision('local', item.workflow, { direction: 'avoid' })
  const revised = learned([first, second, local])
  assert.equal(revised.recommended, 'guided')
  assert.deepEqual(revised.learning.applied[0].decisions, ['local'])
  assert.deepEqual(learned([local, decision('opposite', item.workflow), first, second]).learning.applied, [])
  // The ledger drops revoked records before ranking. Their measurements alone cannot reintroduce them.
  const withdrawn = learned([first, second, outcome('old', 'local')])
  assert.equal(withdrawn.recommended, 'drawer')
  assert.equal(withdrawn.learning.measured.wins, 0)
})

test('measurements retain their units and direction, and one loss or failed guardrail vetoes reuse', () => {
  const history = [
    first, second, outcome('fewer', 'a'),
    outcome('more', 'b', { better: 'higher', metric: 'completions', after: 7 }),
    outcome('tie', 'a', { after: 4 })
  ]
  const prediction = learned([first, second]), supported = learned(history)
  assert.equal(supported.learning.measured.wins, 2)
  assert.equal(supported.learning.measured.ties, 1)
  assert.deepEqual(supported.learning.measured.records.map(r => [r.metric, r.gain]),
    [['repeated opens', 2], ['completions', 3], ['repeated opens', 0]])
  assert.ok(supported.rankings[0].delta > prediction.rankings[0].delta)
  const loss = outcome('loss', 'b', { after: 5 })
  const worse = learned([...history, loss])
  assert.equal(worse.recommended, worse.baseline)
  assert.equal(worse.learning.measured.losses, 1)
  assert.deepEqual(learned([...history, { ...loss, current: false }]).rankings, supported.rankings)
  const unsafe = learned([...history, outcome('unsafe', 'a', { after: 0, guardrails: false })])
  assert.equal(unsafe.recommended, unsafe.baseline)
  assert.equal(unsafe.learning.measured.guardrailFailures, 1)
  assert.equal(unsafe.learning.measured.wins, 2)
  assert.match(unsafe.learning.held[0].reason, /guardrail/i)
})

test('safety exclusions survive changes in preference, including when no option qualifies', () => {
  const speed = decision('fast', item.workflow, { trait: 'speed' })
  const noCheck = decision('skip', item.workflow, { trait: 'confirmation', direction: 'avoid' })
  const choices = learned([speed, noCheck])
  assert.notEqual(choices.recommended, 'direct')
  assert.deepEqual(choices.rankings.find(r => r.id === 'direct')?.blocked, ['confirmation'])
  const options = item.options.map((option, i) => ({ ...option, costs: [(['accessibility', 'recovery', 'confirmation'] as Trait[])[i]] }))
  const blocked = recommend({ ...item, traits: ['recovery', 'confirmation'], options }, [speed])
  assert.equal(blocked.recommended, null)
  assert.equal(blocked.baseline, null)
  assert.equal(recommend({ ...item, options: [] }, []).recommended, null)
})

test('incidental benefits and broad context triggers cannot redefine a different task', () => {
  const source = ['Focus a menu', 'Focus a list'].map(w =>
    decision(w,w,{trait:'accessibility',when:['context']}))
  assert.deepEqual(learned(source).learning.applied, [])
  const target: Opportunity = {...item,traits:['accessibility','context']}
  assert.deepEqual(recommend(target,source).learning.applied, [])
  const specific = source.map(x => decision(x.id,x.id,{trait:'accessibility',when:['accessibility'],evidence:[{file:x.id,line:1}]}))
  assert.equal(recommend(target,specific).learning.applied.length, 1)
})

test('copied evidence, superficial renaming and a missing confirmation tag cannot flip safety',()=>{
  assert.equal(learned([first,decision('copy','Other task')]).learning.changed,false)
  assert.equal(learned([first,decision('copy','Review proposals.',{evidence:[{file:'here',line:1}]})]).learning.changed,false)
  for(const workflow of ['deleteWorkspace','Discard file','remove_row']) {
    const result=recommend({...item,workflow,traits:['context','speed']},[
      decision('fast',workflow,{when:[],trait:'speed'}),decision('shortcut',workflow,{when:[]})])
    assert.deepEqual(result.rankings.find(o=>o.id==='direct')?.blocked,['confirmation'])
  }
})

test('unknown impact in the leading choice needs corroboration before inferred preferences rerank it',()=>{
  const options = item.options.map(o=>o.id==='guided'?{...o,costs:[]}:o)
  const result=recommend({...item,options},[first,second])
  assert.equal(result.recommended,result.baseline)
  assert.match(result.learning.held[0].reason,/trade-off/)
  assert.equal(recommend({...item,options},[first,second,outcome('verified','a')]).learning.applied.length,1)
})
