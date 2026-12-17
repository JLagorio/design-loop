import { lstatSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { measuredBatch } from './experiment.ts'
import { Records } from '../../skills/design-loop/scripts/records.mjs'
import { assess, batches, rank, type Candidate, type Trial } from './evaluate.ts'
import { ensure, hash, normalized, rows, text, unique } from './validation.ts'

export { blind } from './blind.ts'
export { evaluate, type Candidate } from './evaluate.ts'

const base = '.design-loop'
const sources = new Set(['audit', 'verify', 'init', 'refresh', 'prototype'])
type Group = ReturnType<typeof batches>[number]
type Check = { case: string, evidence: string, reviewer?: string }

export interface LearningReport {
  measurement: 'reviewer-judgment'|'paired-events'|'none'
  input: string
  candidates: Candidate[]
  written: string[]
  skipped: string[]
}

function verify(db: Records, { notes, experiment: trial }: Group, input: string) {
  if (!trial) throw Error('Missing trial')
  const authors = [trial.author, ...notes.map(n => n.author)].map(normalized)
  function source(id: string, author: string) {
    const r = db.gate(id)
    ensure(sources.has(r.kind), 'Expected a verified source for ' + id)
    const reviewers = r.reviewers === undefined ? [r.reviewer] :
      rows(r.reviewers, 'reviewers').map(x => text(x.reviewer, 'reviewer'))
    unique(reviewers, 'reviewer')
    ensure(normalized(reviewers.join(', ')) === normalized(r.reviewer) && normalized(r.author) === normalized(author) &&
      reviewers.every(person => !authors.includes(normalized(person))),
      'Check source author and independent reviewer for ' + id)
    return { record: r, reviewers: reviewers.map(normalized) }
  }
  for (const note of notes) {
    const { record } = source(note.review, note.author)
    ensure(record.task === note.task && record.checks.some((c: Check) => c.evidence === note.evidence),
      'Missing task or checked evidence for ' + note.id)
  }
  const { record, reviewers } = source(trial.review, trial.author)
  const reviewer = normalized(trial.reviewer)
  ensure(record.subject.files.includes(input) && reviewers.includes(reviewer),
    'The trial review must bind this batch and identify its reviewer.')
  for (const c of trial.cases) {
    const verified = record.checks.some((check: Check) => check.case === c.id && check.evidence === c.evidence &&
      (check.reviewer === undefined ? reviewers.length === 1 : normalized(text(check.reviewer, 'reviewer')) === reviewer))
    ensure(verified, 'Missing independent replay for ' + c.id)
  }
  return record.task as string
}

function draft(db: Records, { notes, experiment: trial }: Group, input: string, digest: string, paired:boolean) {
  if (!trial) throw Error('Missing trial')
  const { scope, trigger, steps, exception, test, revisit, tags, supersedes } = trial
  const rule = { scope, trigger, steps, exception, test, revisit, tags, supersedes }
  const reviews = [...new Set([...notes.map(n => n.review), trial.review])].sort()
  const reviewDigest = db.snapshot(reviews.map(id => base + '/reviews/' + id + '.json')).digest
  const experiment=paired ? {
    measurement:'paired-events' as const, metric:trial.metric,
    artifacts:[trial.control!,trial.variant!,...trial.cases.map(c=>c.fixture)],
    cases:trial.cases.map(({id,kind,before,after,gain,guardrailBefore,guardrailAfter})=>
      ({id,kind,before,after,gain,guardrailBefore,guardrailAfter}))
  } : undefined
  const provenance = {
    ...(experiment?{experiment}:{}),
    topic: notes[0].topic, correction: notes[0].correction, observations: notes.map(n => n.id),
    reviews, reviewDigest, trial: trial.review, caseIds: trial.cases.map(c => c.id), input, digest
  }
  const stem = normalized(trial.topic).replace(/[^a-z0-9]+/g, '-').slice(0, 36).replace(/^-|-$/g, '') || 'procedure'
  const id = 'lesson-' + stem + '-' + hash([rule, provenance]).slice(0, 16)
  return { id, ...rule, provenance }
}

type Proposal = ReturnType<typeof draft>

function lessonReview(proposal: Proposal, trial: Trial, task: string): Candidate['reviewPlan'] {
  const { id, provenance } = proposal
  return {
    version: 1, id, task, kind: 'lesson', author: trial.author,
    goal: 'Independently reproduce the procedure, scope and exception for ' + proposal.trigger,
    files: [base + '/knowledge/' + id + '.json', provenance.input,...(provenance.experiment?.artifacts ?? [])],
    cases: trial.cases.map(c => ({
      id: c.id,
      expected: 'Replay ' + c.fixture + '. Check ' + trial.metric + ' (' + trial.direction +
        ' is better) against the same baseline. Confirm ' + trial.guardrail + '.'
    })),
    roles: ['product'], reviewers: {}, attempt: 0, dependsOn: provenance.reviews
  }
}

function reconcile(db: Records, candidate: Candidate, proposal: Proposal) {
  const retired = new Set(db.ids('retired'))
  const unresolved = new Set(proposal.supersedes)
  ensure(!retired.has(proposal.id), 'This revision was retired. Re-evaluate in a new batch.')
  const ids = db.ids('knowledge')
  if (ids.includes(proposal.id)) {
    const path = base + '/knowledge/' + proposal.id + '.json'
    ensure(db.read(path).equals(Buffer.from(JSON.stringify(proposal, null, 2) + '\n')),
      'The existing draft differs. Preserve it and use a fresh batch.')
  }
  for (const id of ids) {
    if (retired.has(id)) continue
    let prior
    try { prior = db.lessonFields(db.gate(id)) }
    catch { continue } // Never treat a stale, rejected or unreviewed file as guidance.
    const sameScope = normalized(prior.scope) === normalized(proposal.scope)
    const sameTopic = typeof prior.provenance?.topic === 'string' &&
      normalized(prior.provenance.topic) === normalized(proposal.provenance.topic)
    const sameTrigger = normalized(prior.trigger) === normalized(proposal.trigger)
    if (!sameScope || !(sameTopic || sameTrigger)) continue
    const fields = ['trigger', 'steps', 'exception', 'test', 'revisit', 'tags'] as const
    if (fields.every(field => hash(prior[field]) === hash(proposal[field]))) {
      candidate.status = 'unchanged'
      candidate.reasons.push('This procedure is already active as ' + id + '.')
      return
    }
    if (!unresolved.delete(id)) {
      candidate.status = 'resolve'
      candidate.reasons.push('Compare with active lesson ' + id + ' and explicitly name any replacement in supersedes.')
      return
    }
  }
  ensure(!unresolved.size, 'Only replace current lessons with a matching scope and topic or trigger.')
  candidate.status = 'eligible'
  candidate.confidence = 'reproduced'
  candidate.proposal = proposal
}

// Separate topics can still issue competing instructions for the same situation.
function resolveConflicts(candidates: Candidate[]) {
  const groups = new Map<string, Candidate[]>()
  for (const candidate of candidates) {
    if (candidate.status !== 'eligible' || !candidate.proposal) continue
    const key = JSON.stringify([normalized(candidate.proposal.scope), normalized(candidate.proposal.trigger)])
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(candidate)
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue
    for (const candidate of group) {
      candidate.status = 'resolve'
      candidate.confidence = 'contested'
      candidate.reasons.push('Reconcile competing procedures for this scope and trigger before review.')
      delete candidate.proposal
      delete candidate.reviewPlan
    }
  }
}

function writeDraft(db: Records, proposal: Proposal, report: LearningReport) {
  const dir = base + '/knowledge'
  const path = dir + '/' + proposal.id + '.json'
  try {
    // Verified sources already require .design-loop. Do not create parent chains.
    try { mkdirSync(join(db.path(base), 'knowledge')) }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error }
    writeFileSync(join(db.path(dir), proposal.id + '.json'), JSON.stringify(proposal, null, 2) + '\n',
      { flag: 'wx', mode: 0o600 })
    report.written.push(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    report.skipped.push(path)
  }
}

/** Read only unless explicitly asked for new, unadopted proposals. */
export function learn(root: string, options: { input?: string, write?: boolean, measuredOnly?:boolean } = {}): LearningReport {
  ensure(lstatSync(root).isDirectory(), 'Choose a project directory without symlinks')
  const db = new Records(root)
  const input = options.input ?? base + '/learning/observations.json'
  const report: LearningReport = { measurement:'none', input, candidates: [], written: [], skipped: [] }
  let snapshot
  try { snapshot = db.snapshot([input]) }
  catch (error) {
    if (options.input !== undefined || (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    report.skipped.push(input)
    return report
  }
  const data = db.json(input)
  if (options.measuredOnly && options.write)
    ensure(data.version===2,'Use a version 2 measured batch to write through reconcile')
  const groups = batches(data.version===2 ? measuredBatch(db,input,data) : data)
  if (groups.some(group=>group.experiment)) report.measurement = data.version===2 ? 'paired-events' : 'reviewer-judgment'
  db.match(snapshot,'Learning batch')
  if (groups.length) db.ids('knowledge') // Reject linked stores before processing individual candidates.
  for (const group of groups) {
    const candidate = assess(group)
    report.candidates.push(candidate)
    const paired = report.measurement==='paired-events' && !!group.experiment
    if (!paired && candidate.status !== 'review') continue
    let verified = false
    try {
      // A negative or inconclusive trial needs independent evidence too.
      const task = verify(db, group, input)
      verified = true
      if (candidate.status !== 'review') continue
      reconcile(db, candidate, draft(db, group, input, snapshot.digest, paired))
      if (candidate.proposal && group.experiment)
        candidate.reviewPlan = lessonReview(candidate.proposal, group.experiment, task)
    } catch (error) {
      candidate.status = 'blocked'
      if (paired && !verified) {
        delete candidate.measures
        candidate.reasons = []
      }
      candidate.reasons.push((error as NodeJS.ErrnoException).code
        ? 'Missing or unreadable review, decision or evidence.' : (error as Error).message)
    }
  }
  resolveConflicts(report.candidates)
  rank(report.candidates)
  if (options.write === true) {
    db.match(snapshot, 'Learning batch')
    for (const candidate of report.candidates)
      if (candidate.proposal) writeDraft(db, candidate.proposal, report)
  }
  return report
}
