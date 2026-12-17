import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Records } from '../../skills/design-loop/scripts/records.mjs'
import { coordinate, type Packet } from '../../packages/reviews/index.ts'
import sample from '../../packages/reviews/fixtures/retry.json' with { type: 'json' }

const input = '.design-loop/review-plan.json'
const receipt = '.design-loop/reviews/' + sample.id + '.json'
const dispatch = '.design-loop/dispatch/' + sample.id
const at = '2026-12-16T19:00:00Z'

function fixture(t: TestContext, changes = {}) {
  const root = mkdtempSync(join(tmpdir(), 'design-loop-review-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const db = new Records(root)
  const put = (path: string, value: unknown) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), typeof value === 'string' ? value : JSON.stringify(value))
  }
  const run = (write = false) => coordinate(root, { write })
  put(input, { ...sample, ...changes })
  put(sample.files[0], 'export const retry = true')
  put(sample.files[1], { failure: 'once' })
  function submit(p: Packet, verdict: 'pass' | 'blocked' | 'fail' = 'pass', changes = {}) {
    const file = p.evidenceDir + '/walkthrough.txt'
    put(file, 'Observed by ' + p.reviewer)
    const checks = p.cases.map(c => ({
      case: c.id, result: verdict, observed: c.id + ' observed in fixture', evidence: file
    }))
    const result = {
      id: p.id, reviewer: p.reviewer, revision: p.revision, subjectDigest: p.subject.digest, role: p.role, at,
      method: 'Fresh run in fixture', checks, evidence: db.snapshot([file]), verdict, ...changes
    }
    put(p.resultPath, result)
    return result
  }
  return { root, db, run, put, submit }
}

test('blind role packets are deterministic, local, read-only by default and suitable for delegation', t => {
  const { root, db, run, put } = fixture(t, { rationale: 'do not leak', verdict: 'pass' })
  const report = run()
  assert.equal(report.state, 'pending')
  assert.equal(report.ok, false)
  assert.deepEqual(report, run())
  assert.equal(existsSync(join(root, dispatch)), false)
  assert.equal(report.packets.length, 2)
  const product = report.packets.find(p => p.role === 'product')!
  assert.doesNotMatch(JSON.stringify(product), /do not leak|author-a|observer-c|"verdict"/)
  assert.equal(product.reviewer, 'observer-b')
  assert.deepEqual(product.subject, db.snapshot(sample.files))
  assert.equal(run(true).written.length, 3)
  assert.deepEqual(run(true).written, [])
  assert.deepEqual(db.json(product.packetPath), product)
  put('alternate.json', sample)
  assert.equal(coordinate(root, { input: 'alternate.json' }).revision, report.revision)
  assert.equal(existsSync(join(root, receipt)), false)
})

test('a missing or reused participant or invalid scope blocks dispatch', t => {
  const { run, put } = fixture(t)
  for (const invalid of [
    { reviewers: { product: 'observer-b' } }, { reviewers: { product: 'Author-A', engineering: 'observer-c' } },
    { reviewers: { product: 'observer-b', engineering: 'OBSERVER-B' } },
    { reviewers: { product: 'Casey Lee', engineering: 'Casey  Lee' } },
    { roles: [] }, { roles: ['pilot'] }, { roles: ['product', 'product'] },
    { cases: [] }, { cases: [sample.cases[0], sample.cases[0]] },
    { files: ['../src'] }, { files: ['.env'] }, { files: ['absent'] },
    { id: '../invalid' }, { kind: 'verify' }, { kind: 'build' }, { dependsOn: ['missing'] }
  ]) {
    put(input, { ...sample, ...invalid })
    const report = run(true)
    assert.equal(report.state, 'blocked', JSON.stringify(invalid))
    assert.ok(report.issues.length)
    assert.deepEqual(report.written, [])
  }
})

test('a complete review emits a v0.2 receipt on request and binds every response and artifact', t => {
  const { run, submit, db, root, put } = fixture(t)
  const [first, second] = run(true).packets
  const result = submit(first)
  assert.equal(run().state, 'pending')
  submit(second)
  assert.equal(run().state, 'verified')
  assert.equal(existsSync(join(root, receipt)), false)
  const final = run(true)
  assert.equal(final.ok, true)
  assert.deepEqual(final.written, [receipt])
  const record = db.gate(sample.id)
  assert.equal(record.checks.length, 4)
  assert.ok(record.evidence.files.includes(first.resultPath))
  assert.ok(record.evidence.files.includes(second.resultPath))
  assert.deepEqual(run(true).written, [])
  put(receipt, { ...record, checks: record.checks.slice(1) })
  assert.throws(() => db.review(sample.id), /disagree/)
  put(receipt, record)
  put(first.resultPath, { ...result, method: 'Retroactively changed' })
  assert.equal(run(true).state, 'blocked')
  assert.throws(() => db.review(sample.id), /evidence/)
  put(first.resultPath, result)
  put(result.checks[0].evidence, 'changed bytes')
  assert.equal(run().state, 'blocked')
  assert.throws(() => db.review(sample.id), /evidence/)
})

test('stale packets and results cannot transfer across a changed revision or altered assignment', t => {
  const { run, submit, put, root } = fixture(t)
  const { packets } = run(true)
  for (const p of packets) submit(p)
  put(sample.files[0], 'new uncommitted work')
  assert.equal(run(true).state, 'blocked')
  put(sample.files[0], 'export const retry = true')
  assert.equal(run().state, 'verified')
  put(input, { ...sample, goal: 'Different goal' })
  assert.equal(run(true).state, 'blocked')
  put(input, { ...sample, roles: ['design'], reviewers: { design: 'observer-d' } })
  assert.equal(run(true).state, 'blocked')
  assert.equal(existsSync(join(root, receipt)), false)
})

test('no vote without complete checks, fresh evidence, expected reviewer and explicit verdict', t => {
  const { run, submit, root } = fixture(t)
  const [p, q] = run(true).packets
  const other = submit(q)
  const ok = submit(p)
  for (const invalid of [
    { verdict: undefined }, { verdict: 'fail' }, { at: 'yesterday' }, { method: 'TBD' },
    { reviewer: sample.author }, { reviewer: q.reviewer }, { role: q.role }, { revision: 'other' },
    { subjectDigest: 'wrong digest' }, { subjectDigest: undefined },
    { evidence: other.evidence, checks: other.checks }, { checks: ok.checks.slice(1) },
    { checks: [ok.checks[0], ok.checks[0]] }, { checks: ok.checks.map(c => ({ ...c, result: 'fail' })) },
    { checks: ok.checks.map(c => ({ ...c, observed: '' })) }
  ]) {
    submit(p, 'pass', invalid)
    assert.equal(run(true).state, 'blocked', JSON.stringify(invalid))
  }
  assert.equal(existsSync(join(root, receipt)), false)
})

test('stop after two unsuccessful repairs and preserve blocked checks', t => {
  for (const attempt of [0, 1, 2]) {
    const { run, submit, root } = fixture(t, { attempt })
    const [p, q] = run(true).packets
    submit(p, 'fail')
    submit(q)
    assert.equal(run(true).state, attempt < 2 ? 'rework' : 'escalated')
    submit(q, 'blocked')
    assert.equal(run(true).state, 'blocked')
    assert.equal(existsSync(join(root, receipt)), false)
  }
  assert.equal(fixture(t, { attempt: 3 }).run(true).state, 'escalated')
})

test('an owner choice is separate and both it and its review bind the next revision', t => {
  const { put, run, submit, db } = fixture(t, { kind: 'options' })
  for (const p of run(true).packets) submit(p)
  assert.equal(run(true).ok, true)
  const prior = db.review(sample.id)
  assert.throws(() => db.gate(sample.id))
  put(input, { ...sample, id: 'prototype-r1', kind: 'prototype', dependsOn: [sample.id] })
  assert.equal(run().state, 'blocked')
  const decision = '.design-loop/decisions/' + sample.id + '.json'
  put(decision, {
    id: sample.id, at, action: 'choose', option: 'A', by: 'owner', reason: 'Fixture',
    subject: prior.subject.digest, review: createHash('sha256').update(db.read(receipt)).digest('hex')
  })
  const next = run(true)
  assert.equal(next.state, 'pending')
  for (const p of next.packets) {
    assert.doesNotMatch(JSON.stringify(p), /decisions|reviews/)
    submit(p)
  }
  assert.equal(run(true).ok, true)
  const current = db.gate('prototype-r1')
  assert.ok(current.subject.files.includes(decision))
  assert.ok(current.subject.files.includes(receipt))
})

test('role-specific instructions cover gallery, design and accessibility', t => {
  const { run } = fixture(t, {
    kind: 'storybook', roles: ['accessibility', 'storybook', 'design'],
    reviewers: { accessibility: 'a', storybook: 'b', design: 'c' }
  })
  const { packets } = run()
  assert.equal(packets.length, 3)
  assert.match(packets.find(p => p.role === 'storybook')!.instructions, /rebuild/i)
  assert.match(packets.find(p => p.role === 'accessibility')!.instructions, /keyboard/i)
  assert.match(packets.find(p => p.role === 'design')!.instructions, /layout/i)
})

test('learned proposals bind their original batch, replay and sources until explicit adoption', t => {
  const { db, put, run, submit } = fixture(t)
  const batch = '.design-loop/learning/observations.json'
  put(batch, { experiment: 'retry' })
  for (const p of run(true).packets) submit(p)
  assert.equal(run(true).ok, true)
  const replay = 'retry-replay'
  put(input, { ...sample, id: replay, files: [batch] })
  for (const p of run(true).packets) submit(p)
  assert.equal(run(true).ok, true)
  assert.ok(db.review(replay).checks.some((c: { case: string, reviewer: string }) =>
    c.case === 'S1' && c.reviewer === 'observer-b'))
  const id = 'lesson-retry'
  const path = '.design-loop/knowledge/' + id + '.json'
  const reviews = [sample.id, replay]
  put(path, {
    id, trigger: 'save failure', steps: ['keep draft'], scope: 'editing', exception: 'cancel',
    test: 'retry', revisit: 'policy change', tags: ['draft'],
    provenance: { input: batch, caseIds: sample.cases.map(c=>c.id), reviewDigest: db.snapshot(reviews.map(r => '.design-loop/reviews/' + r + '.json')).digest, digest: db.snapshot([batch]).digest, reviews, trial: replay }
  })
  const lesson = { ...sample, id, kind: 'lesson', files: [path, batch], dependsOn: reviews }
  put(input, { ...lesson, cases: sample.cases.slice(0,1) })
  assert.equal(run().state, 'blocked')
  put(input, { ...lesson, files: [path] })
  assert.equal(run().state, 'blocked')
  put(input, { ...lesson, dependsOn: [sample.id] })
  assert.equal(run().state, 'blocked')
  put(input, lesson)
  for (const p of run(true).packets) submit(p)
  assert.equal(run(true).ok, true)
  assert.equal(db.review(id).kind, 'lesson')
  assert.throws(() => db.gate(id))
  assert.deepEqual(db.recall().matches, [])
  put(batch, { experiment: 'different' })
  assert.equal(run().state, 'blocked')
})

test('linked dispatch roots and aliased evidence are rejected', { skip: process.platform === 'win32' }, t => {
  const { root, run, submit } = fixture(t)
  symlinkSync(root, join(root, '.design-loop/dispatch'), 'dir')
  assert.equal(run(true).state, 'blocked')
  assert.equal(existsSync(join(root, sample.id)), false)
  rmSync(join(root, '.design-loop/dispatch'))
  const [p, q] = run(true).packets
  const { checks } = submit(p)
  const second = submit(q)
  const file = join(root, second.checks[0].evidence)
  rmSync(file)
  linkSync(join(root, checks[0].evidence), file)
  assert.equal(run(true).state, 'blocked')
})

test('verify retains every original implementation case and exact outcome before dispatch', t => {
  const { put, run, submit, db, root } = fixture(t, { kind: 'fix' })
  for (const packet of run(true).packets) submit(packet)
  assert.equal(run(true).ok, true)
  const verify = { ...sample, id: 'check-retry', kind: 'verify', dependsOn: [sample.id] }
  const [a, b] = sample.cases
  for (const cases of [[a], [a, { ...b, id: 'replacement' }], [a, { ...b, expected: 'Button appears' }]]) {
    put(input, { ...verify, cases })
    const result = run(true)
    assert.equal(result.state, 'blocked')
    assert.match(result.issues.join(' '), /original case/)
    assert.deepEqual(result.packets, [])
    assert.equal(existsSync(join(root, '.design-loop/dispatch/check-retry')), false)
  }
  const extra = { id: 'S3', expected: 'Cancel preserves the draft' }
  put(input, { ...verify, cases: [b, extra, a] })
  for (const packet of run(true).packets) submit(packet)
  assert.equal(run(true).ok, true)
  assert.equal(db.gate(verify.id).checks.length, 6)
  const original = db.review(sample.id)
  original.checks[0].expected = 'Button appears'
  put(receipt, original)
  assert.throws(() => db.gate(sample.id), /packet cases/)
})

test('status survives new sessions and the repair limit follows the task across fresh IDs', t => {
  const { root, run, put, submit } = fixture(t)
  const status = () => new Records(root).status()
  assert.deepEqual(status().dispatch, [])
  for (const attempt of [0, 1, 2]) {
    const id = 'retry-audit-' + attempt
    put(input, { ...sample, id, attempt })
    const [first, second] = run(true).packets
    const row = () => status().dispatch.find(entry => entry.id === id)!
    assert.equal(row().state, 'pending')
    submit(first, 'blocked')
    assert.equal(row().state, 'blocked')
    submit(first, 'fail')
    submit(second)
    const state = attempt < 2 ? 'rework' : 'escalated'
    assert.equal(run().state, state)
    const marker = '.design-loop/dispatch/' + id + '/failure.json'
    assert.equal(existsSync(join(root, marker)), false)
    assert.deepEqual(run(true).written, [marker])
    assert.deepEqual(run(true).written, [])
    assert.equal(row().state, state)
    assert.equal(row().attempt, attempt)
    assert.equal(row().task, sample.task)
    assert.equal(row().kind, sample.kind)
    assert.deepEqual(status().reviews, [])
    submit(first)
    assert.equal(run(true).state, 'blocked')
    assert.equal(row().state, state)
    put(sample.files[0], 'working revision ' + attempt)
    put(input, { ...sample, id: 'try-to-reset', cases: [{ id: 'different', expected: 'Easier' }] })
    const retry = run(true)
    assert.equal(retry.state, attempt < 2 ? 'blocked' : 'escalated')
    assert.deepEqual(retry.written, [])
  }
  put(input, { ...sample, id: 'another-audit', task: 'different' })
  assert.equal(run().state, 'pending')
  put(input, { ...sample, id: 'another-kind', kind: 'fix' })
  assert.equal(run().state, 'pending')
})

test('status distinguishes uncollected results, a stale packet and a current receipt', t => {
  const { run, put, submit, db } = fixture(t)
  const packets = run(true).packets
  put(sample.files[0], 'different revision')
  assert.equal(db.status().dispatch[0].state, 'blocked')
  put(sample.files[0], 'export const retry = true')
  for (const packet of packets) submit(packet)
  assert.equal(db.status().dispatch[0].state, 'pending')
  assert.equal(run(true).state, 'verified')
  assert.deepEqual(db.status().dispatch, [])
  assert.equal(db.status().reviews[0].state, 'current')
})

test('a v0.3 dispatch remains readable and its receipt can be collected idempotently', t => {
  const { run, put, db, submit } = fixture(t)
  const { packets, revision } = run(true)
  const manifest = { id: sample.id, revision, roles: packets.map(packet => packet.role) }
  put(dispatch + '/manifest.json', JSON.stringify(manifest, null, 2) + '\n')
  assert.equal(db.status().dispatch[0].state, 'pending')
  for (const packet of packets) submit(packet)
  assert.equal(run(true).state, 'verified')
  assert.deepEqual(run(true).written, [])
  assert.equal(db.gate(sample.id).id, sample.id)
})

test('results returned from a read-only preview bind the exact packets when collected', t => {
  const { root, run, submit, db } = fixture(t)
  const { packets } = run()
  for (const packet of packets) submit(packet)
  assert.equal(run().state, 'verified')
  assert.equal(existsSync(join(root, packets[0].packetPath)), false)
  assert.equal(run(true).state, 'verified')
  assert.ok(db.gate(sample.id).evidence.files.includes(packets[0].packetPath))
})
