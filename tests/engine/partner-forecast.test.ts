import assert from 'node:assert/strict'
import { test } from 'node:test'
import { scoreForecasts } from '../../packages/partner/forecast.ts'
import type { Entry, Event } from '../../packages/partner/types.ts'

const evidence = [{ file: 'notes.md', line: 1 }]
function entry(id: string, event: Event): Entry {
  return { id, event, current: true, revision: 'r1' }
}
function decision(id: string, workflow: string) {
  return entry(id, {
    kind: 'decision', workflow, trait: 'context', direction: 'prefer', when: ['clarity'],
    reason: 'Keep related details visible.', evidence
  })
}
const training = [decision('a', 'Approve changes'), decision('b', 'Read proposals')]
function forecast(id: string, workflow: string, support = ['a', 'b']) {
  return entry(id, {
    kind: 'forecast', opportunity: 'item-' + id, subject: 'review-' + id, workflow,
    choices: ['page', 'drawer', 'inline'], baseline: 'page', recommended: support.length ? 'drawer' : 'page', support
  })
}
function select(target: string, choice: string) {
  return entry('selected-' + target, { kind: 'selection', target, choice, reason: 'Owner feedback', evidence })
}
const stale = (e: Entry) => ({ ...e, current: false })

test('neither an unanswered forecast nor a decision is a measured choice', () => {
  const result = scoreForecasts([...training, forecast('f', 'Open inbox')])
  assert.equal(result.pending, 1)
  assert.equal(result.overall.paired, 0)
  assert.equal(result.overall.coldAccuracy, null)
  assert.equal(result.overall.learnedAccuracy, null)
  assert.deepEqual(result.unseen, result.overall)
  assert.deepEqual(result.records, [])
  assert.match(result.limits.join(' '), /bias/i)
})

test('scores both frozen picks against each later choice, including both right and both wrong', () => {
  const entries = [
    ...training,
    forecast('first', '  ＡPPROVE    changes '), select('first', 'page'),
    forecast('next', 'File notes'), decision('later', 'File notes'), select('next', 'drawer'),
    forecast('third', 'Open inbox', []), select('third', 'page'),
    forecast('fourth', 'Review edits'), select('fourth', 'inline'),
    forecast('fifth', 'Send draft'), select('fifth', 'drawer')
  ]
  const result = scoreForecasts(entries)
  assert.deepEqual(result.overall, {
    paired: 5, coldHits: 2, learnedHits: 3, coldAccuracy: 2 / 5, learnedAccuracy: 3 / 5,
    improvements: 2, regressions: 1, ties: 2
  })
  assert.deepEqual(result.unseen, {
    paired: 4, coldHits: 1, learnedHits: 3, coldAccuracy: 1 / 4, learnedAccuracy: 3 / 4,
    improvements: 2, regressions: 0, ties: 2
  })
  assert.deepEqual(result.records.map(r => r.forecast), ['first', 'next', 'third', 'fourth', 'fifth'])
  assert.equal(result.pending, 0)
  assert.deepEqual(scoreForecasts([...entries, decision('extra', 'Send draft')]), result)
})

test('a repeat workflow cannot replace a prior miss or inflate the denominator', () => {
  const result = scoreForecasts([
    ...training, forecast('one', 'File notes'), select('one', 'page'),
    forecast('two', ' FILE  Notes '), select('two', 'drawer')
  ])
  assert.equal(result.overall.paired, 1)
  assert.equal(result.overall.regressions, 1)
  assert.equal(result.overall.improvements, 0)
  assert.equal(result.unseen.paired, 1)
  assert.equal(result.excluded.repeatedWorkflow, 1)
})

test('stale answers cannot score or make the same workflow unseen again', () => {
  const result = scoreForecasts([
    ...training, forecast('one', 'File notes'), stale(select('one', 'page')),
    forecast('two', 'File notes'), select('two', 'drawer'),
    stale(forecast('old', 'Open inbox')), select('old', 'drawer')
  ])
  assert.equal(result.overall.paired, 1)
  assert.equal(result.unseen.paired, 0)
  assert.equal(result.pending, 0)
  assert.equal(result.excluded.invalid, 2)
})

test('support must be current and present before the forecast, and the choice must follow it', () => {
  for (const entries of [
    [stale(training[0]), training[1], forecast('f', 'Inbox'), select('f', 'drawer')],
    [training[1], forecast('f', 'Inbox'), select('f', 'drawer')],
    [forecast('f', 'Inbox'), ...training, select('f', 'drawer')],
    [...training, forecast('f', 'Inbox'), select('f', 'blocked')]
  ]) {
    const result = scoreForecasts(entries)
    assert.equal(result.overall.paired, 0)
    assert.equal(result.excluded.invalid, 1)
    assert.equal(result.pending, 0)
  }
  const early = scoreForecasts([...training, select('f', 'drawer'), forecast('f', 'Inbox')])
  assert.equal(early.overall.paired, 0)
  assert.equal(early.pending, 1)
})

test('later revisions close unanswered forecasts but preserve past pairs and their timing', () => {
  const forecastAt = '2026-04-01T13:00:00Z', selectedAt = '2026-04-03T13:00:00Z'
  const result = scoreForecasts([
    ...training, { ...forecast('past', 'Open inbox'), at: forecastAt },
    { ...select('past', 'drawer'), at: selectedAt },
    forecast('unanswered', 'File notes'), forecast('live', 'Send draft')
  ], 'review-live')
  assert.equal(result.pending, 1)
  assert.equal(result.excluded.expired, 1)
  assert.equal(result.overall.paired, 1)
  assert.equal(result.records[0].forecastAt, forecastAt)
  assert.equal(result.records[0].selectedAt, selectedAt)
})
