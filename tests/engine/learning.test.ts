import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { Records } from '../../skills/design-loop/scripts/records.mjs'
import { coordinate } from '../../packages/reviews/index.ts'
import { blind, evaluate, learn } from '../../packages/learning/index.ts'
import example from '../../packages/learning/fixtures/queue.json' with { type: 'json' }
import comparison from '../../packages/learning/fixtures/blind.json' with { type: 'json' }

const batch = '.design-loop/learning/observations.json'
const review = (id: string) => `.design-loop/reviews/${id}.json`
function project(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'design-loop-learning-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const db = new Records(root)
  function put(path: string, value: unknown) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), JSON.stringify(value))
  }
  // Only the tests make synthetic review and decision records.
  function check(id: string, kind: string, task: string, reviewer: string, files: string[],
                 cases: [string, string][], dependsOn: string[] = []) {
    const data = {
      id, kind, task, author: 'maker', reviewer, method: 'fixture', verdict: 'pass',
      at: '2025-09-12T14:45:00Z', subject: db.snapshot([...files, ...dependsOn.map(review)]),
      evidence: db.snapshot([...new Set(cases.map(c => c[1]))]), dependsOn,
      checks: cases.map(([name, evidence]) => ({
        case: name, evidence, expected: 'fixture runs', observed: 'fixture ran', result: 'pass'
      }))
    }
    put(review(id), data)
    return data
  }
  function seed(data = structuredClone(example)) {
    put(batch, data)
    for (const row of data.observations) {
      put(row.task, row.topic)
      put(row.evidence, row.correction)
      check(row.review, 'audit', row.task, 'observer', [row.task], [[row.id, row.evidence]])
    }
    const trial = data.trials[0]
    for (const row of trial.cases) put(row.evidence, trial.cases)
    check(trial.review, 'audit', 'focus', trial.reviewer, [batch], trial.cases.map(c => [c.id, c.evidence]))
  }
  return { root, db, put, check, seed }
}

test('recurrence is scoped by task and competing corrections block a proposal', () => {
  const data = structuredClone(example)
  const [first, second] = data.observations
  const result = () => evaluate(data).candidates[0]
  assert.equal(result().status, 'review')
  assert.equal(result().measures?.wins, 2)
  assert.equal(result().measures?.ties, 1)
  assert.deepEqual(evaluate({ ...data, observations: [second, first] }), evaluate(data))
  second.task = first.task
  assert.equal(result().status, 'collect')
  second.task = 'another'
  second.correction = '   restore  FOCUS to the originating item '
  assert.equal(result().status, 'review')
  second.correction = 'Return to the top instead'
  assert.equal(result().status, 'resolve')
  second.scope = 'Other surface'
  assert.deepEqual(evaluate(data).candidates.map(c => c.status), ['collect', 'collect'])
})

test('no gain hides a regression and no reviewer can score their own work', () => {
  const data = structuredClone(example)
  const trial = data.trials[0]
  const adverse = trial.cases[2]
  const result = () => evaluate(data).candidates[0]
  adverse.after = 1
  assert.equal(result().status, 'reject')
  assert.equal(result().measures?.losses, 1)
  adverse.after = 0
  adverse.guardrailAfter = false
  assert.equal(result().status, 'reject')
  adverse.guardrailAfter = true
  trial.direction = 'higher'
  assert.equal(result().status, 'reject')
  trial.direction = 'lower'
  trial.reviewer = ' MAKER '
  assert.equal(result().status, 'blocked')
  trial.reviewer = 'someone-else'
  trial.cases.pop()
  assert.equal(result().status, 'blocked')
  trial.cases[0].fixture = trial.cases[1].fixture
  assert.throws(result, /fixture/)
  trial.cases[0].fixture = 'fresh'
  trial.cases[0].after = NaN
  assert.throws(result, /after/)
})

test('only independently reviewed batches produce new files and these require adoption', t => {
  const { root, db, put, check, seed } = project(t)
  put(batch, example)
  assert.equal(learn(root, { write: true }).candidates[0].status, 'blocked')
  assert.ok(!existsSync(join(root, '.design-loop/knowledge')))
  seed()
  const dry = learn(root)
  assert.equal(dry.candidates[0].status, 'eligible')
  assert.deepEqual(dry.written, [])
  assert.ok(!existsSync(join(root, '.design-loop/knowledge')))
  const { written: [path] } = learn(root, { write: true })
  const source = db.json(path)
  const initial = readFileSync(join(root, path), 'utf8')
  assert.deepEqual(learn(root, { write: true }).written, [])
  assert.equal(readFileSync(join(root, path), 'utf8'), initial)
  assert.equal(db.recall().matches.length, 0)
  put('evidence/independent.txt', 'Second replay')
  const reviewed = check(source.id, 'lesson', 'focus', 'independent', [path, batch],
    source.provenance.caseIds.map((id: string) => [id, 'evidence/independent.txt']), source.provenance.reviews)
  assert.equal(db.recall().matches.length, 0)
  put(`.design-loop/decisions/${source.id}.json`, {
    id: source.id, by: 'owner', reason: 'replayed', action: 'adopt', at: reviewed.at,
    subject: reviewed.subject.digest,
    review: createHash('sha256').update(db.read(review(source.id))).digest('hex')
  })
  assert.equal(db.recall().matches[0].id, source.id)
  assert.equal(learn(root).candidates[0].status, 'unchanged')
  put(review(source.id), { ...reviewed, dependsOn: [source.provenance.trial] })
  assert.throws(() => db.review(source.id), /review|source|dependenc/i)
  put(review(source.id), reviewed)

  const update = { ...example, trials: example.trials.map(t => ({ ...structuredClone(t), supersedes: [] as string[] })) }
  update.trials[0].steps.push('Scroll the target into view.')
  update.trials[0].review = 'replay-update'
  const nextBatch = '.design-loop/learning/readjust.json'
  function revise() {
    const trial = update.trials[0]
    put(nextBatch, update)
    check(trial.review, 'audit', 'focus', trial.reviewer, [nextBatch], trial.cases.map(c => [c.id, c.evidence]))
    return learn(root, { input: nextBatch, write: true })
  }
  assert.equal(revise().candidates[0].status, 'resolve')
  update.trials[0].supersedes = [source.id]
  const replacement = revise()
  assert.equal(replacement.written.length, 1)
  assert.notEqual(replacement.written[0], path)
  assert.deepEqual(db.json(replacement.written[0]).supersedes, [source.id])
  assert.equal(readFileSync(join(root, path), 'utf8'), initial)
  assert.equal(db.recall().matches[0].id, source.id)
  assert.deepEqual(db.ids('retired'), [])
  put('evidence/compare.txt', 'changed')
  assert.equal(learn(root).candidates[0].status, 'blocked')
  assert.equal(db.recall().matches.length, 0)
  seed()
  put(`.design-loop/retired/${source.id}.json`, { reason: 'Withdrawn by the owner' })
  assert.equal(learn(root, { write: true }).candidates[0].status, 'blocked')
  assert.equal(db.recall().matches.length, 0)
})

test('current receipts must cover the exact comparison, reviewer, case, task and evidence', t => {
  const { root, db, put, seed } = project(t)
  seed()
  const replay = review(example.trials[0].review)
  const verified = db.json(replay)
  for (const patch of [
    { reviewer: 'different' }, { checks: verified.checks.slice(0, 2) },
    { subject: db.snapshot(['cancel-edit']) }
  ]) {
    put(replay, { ...verified, ...patch })
    assert.equal(learn(root, { write: true }).candidates[0].status, 'blocked')
  }
  seed()
  const path = review(example.observations[0].review)
  put(path, { ...db.json(path), task: 'different' })
  assert.equal(learn(root, { write: true }).candidates[0].status, 'blocked')
  seed()
  put(batch, { ...example, version: 1, other: 'new bytes' })
  assert.equal(learn(root, { write: true }).candidates[0].status, 'blocked')
})

test('proposals cannot escape the selected root or follow a symlink', t => {
  const { root, seed } = project(t)
  const other = project(t)
  seed()
  assert.throws(() => learn(root, { input: '../notes.json' }))
  symlinkSync(other.root, join(root, '.design-loop/knowledge'), 'dir')
  assert.throws(() => learn(root, { write: true }), /Symlink/)
  assert.deepEqual(other.db.ids('knowledge'), [])
})

test('blind ballots bind to the comparison, require independent complete votes and expose tradeoffs', t => {
  const { root, put } = project(t)
  const data = structuredClone(comparison)
  const input = 'private.json'
  put(input, data)
  const packet = blind(root, { input })
  assert.doesNotMatch(JSON.stringify(packet), /baseline|candidate|maker|synthetic-example|ballots/)
  const reveal = () => blind(root, { input, reveal: true })
  const result = reveal()
  assert.equal(result.wins, 1)
  assert.equal(result.losses, 1)
  assert.equal(result.guardrailRegressions.length, 1)
  data.pairs[0].prompt += ' changed'
  put(input, data)
  assert.throws(reveal, /assignment/)
  data.pairs[0].prompt = comparison.pairs[0].prompt
  data.ballots[0].reviewer = ' MAKER '
  put(input, data)
  assert.throws(reveal, /independent/)
  data.ballots[0].reviewer = 'separate'
  data.ballots[0].ratings.pop()
  put(input, data)
  assert.throws(reveal, /every pair/)
})

test('exact duplicates add no votes, conflicting IDs fail and positive metrics work in either direction', () => {
  const data = structuredClone(example)
  data.observations.push(structuredClone(data.observations[0]))
  for (const c of data.trials[0].cases) [c.before, c.after] = [c.after, c.before]
  data.trials[0].direction = 'higher'
  const result = evaluate(data).candidates[0]
  assert.equal(result.status, 'review')
  assert.equal(result.priority, 2)
  assert.equal(result.evidence.length, 2)
  data.observations[2].task = 'other'
  assert.throws(() => evaluate(data), /Conflicting observation/)
})

test('parallel receipts bind individual scores and the resulting plan dispatches without signing', t => {
  const { root, db, put, seed } = project(t)
  seed()
  const path = review(example.trials[0].review)
  const record = db.json(path)
  const parallel = {
    ...record, reviewer: 'replayer, observer',
    reviewers: [{ role: 'product', reviewer: 'replayer' }, { role: 'engineering', reviewer: 'observer' }],
    checks: record.checks.map((c: object) => ({ ...c, role: 'product', reviewer: 'replayer' }))
  }
  put(path, parallel)
  const candidate = learn(root, { write: true }).candidates[0]
  assert.equal(candidate.status, 'eligible')
  const plan = candidate.reviewPlan!
  assert.deepEqual(plan.reviewers, {})
  assert.deepEqual(plan.dependsOn, candidate.proposal!.provenance.reviews)
  put('.design-loop/review-plan.json', { ...plan, reviewers: { product: 'new-judge' } })
  const coordinated = coordinate(root, { write: false })
  assert.equal(coordinated.state, 'pending', coordinated.issues.join(', '))
  assert.equal(coordinated.packets[0].id, candidate.proposal!.id)
  assert.equal(coordinated.packets[0].cases.length, 3)
  assert.equal(db.ids('reviews').includes(plan.id), false)
  assert.deepEqual(db.ids('decisions'), [])
  parallel.checks[0].reviewer = 'observer'
  put(path, parallel)
  assert.equal(learn(root).candidates[0].status, 'blocked')
  parallel.reviewer = 'replayer, maker'
  parallel.reviewers[1].reviewer = 'maker'
  parallel.checks[0].reviewer = 'replayer'
  put(path, parallel)
  assert.equal(learn(root).candidates[0].status, 'blocked')
})

test('a fresh project stays empty and later runs preserve edited drafts', t => {
  const { root, db, put, seed } = project(t)
  const empty = learn(root, { write: true })
  assert.deepEqual(empty.skipped, [batch])
  assert.ok(!existsSync(join(root, '.design-loop')))
  seed()
  const [path] = learn(root, { write: true }).written
  put(path, { manual: 'preserved' })
  const again = learn(root, { write: true })
  assert.equal(again.candidates[0].status, 'blocked')
  assert.deepEqual(again.written, [])
  assert.deepEqual(db.json(path), { manual: 'preserved' })
  const other = project(t)
  other.put(batch, example)
  assert.equal(learn(other.root).candidates[0].status, 'blocked')
})

test('blind comparisons reject mislabeled specimens, duplicate reviewers and out-of-range scores', t => {
  const { root, put } = project(t)
  const input = 'comparison.json'
  const data = structuredClone(comparison)
  const reveal = () => { put(input, data); return blind(root, { input, reveal: true }) }
  data.ballots.push(structuredClone(data.ballots[0]))
  assert.throws(reveal, /Duplicate reviewer/)
  data.ballots.pop()
  data.ballots[0].ratings[0].a.clarity = 6
  assert.throws(reveal, /clarity/)
  data.pairs[0].baseline = 'baseline.png'
  assert.throws(reveal, /specimen codes/)
})

test('draft identity pins the complete receipt set even across valid source replacements', t => {
  const { root, db, put, seed } = project(t)
  seed()
  const first = learn(root, { write: true }).candidates[0]
  const { provenance } = first.proposal!
  assert.equal(provenance.reviewDigest, db.snapshot(provenance.reviews.map(review)).digest)
  assert.deepEqual(provenance.caseIds, example.trials[0].cases.map(c => c.id).sort())
  const plan = { ...first.reviewPlan!, reviewers: { product: 'new-judge' } }
  put('.design-loop/review-plan.json', plan)
  assert.equal(coordinate(root).state, 'pending')
  const path = review(provenance.trial)
  const receipt = db.json(path)
  put(path, { ...receipt, method: 'another valid replay' })
  const stale = coordinate(root, { write: true })
  assert.equal(stale.state, 'blocked')
  assert.match(stale.issues.join(', '), /source reviews changed/i)
  assert.deepEqual(stale.written, [])
  const replacement = learn(root, { write: true }).candidates[0]
  assert.equal(replacement.status, 'eligible')
  assert.notEqual(replacement.proposal!.id, first.proposal!.id)
  assert.notEqual(replacement.proposal!.provenance.reviewDigest, provenance.reviewDigest)
  put(path, { ...receipt, checks: receipt.checks.slice(0, 1) })
  assert.equal(learn(root).candidates[0].status, 'blocked')
  assert.equal(db.json(first.reviewPlan!.files[0]).provenance.reviewDigest, provenance.reviewDigest)
})

test('eligible topics competing for one normalized scope and trigger cannot draft together', t => {
  const { root, seed } = project(t)
  const data = structuredClone(example)
  const topic = 'other', scope = '  FILTERED   QUEUES '
  data.observations.push(...data.observations.map(n => ({
    ...n, id: 'second-' + n.id, topic, scope, correction: 'Focus the queue heading on return'
  })))
  const trial = data.trials[0]
  data.trials.push({
    ...trial, topic, scope, trigger: trial.trigger.toUpperCase().replaceAll(' ', '  '),
    steps: ['Focus the queue heading.']
  })
  seed(data)
  const report = learn(root, { write: true })
  assert.deepEqual(report.written, [])
  assert.deepEqual(report.candidates.map(c => c.status), ['resolve', 'resolve'])
  for (const candidate of report.candidates) {
    assert.equal(candidate.confidence, 'contested')
    assert.equal(candidate.proposal, undefined)
    assert.equal(candidate.reviewPlan, undefined)
  }
  data.trials[1].review = 'missing'
  seed(data)
  const mixed = learn(root, { write: true })
  assert.equal(mixed.written.length, 1)
  assert.deepEqual(mixed.candidates.map(c => c.status).sort(), ['blocked', 'eligible'])
})
