import { createHmac } from 'node:crypto'
import { lstatSync } from 'node:fs'
import { Records } from '../../skills/design-loop/scripts/records.mjs'
import { compare, ensure, flag, hash, list, normalized, row, rows, slug, text, unique } from './validation.ts'

const rubric = {
  completion: 'Did the participant finish the task? (boolean)',
  recovery: 'Could the participant recover without losing work or context? (boolean)',
  clarity: '1 = next action unclear, 3 = found after searching, 5 = immediately apparent',
  hierarchy: '1 = primary state obscured, 3 = visible, 5 = immediately identifiable'
}

function score(value: unknown) {
  const rating = row(value, 'rating')
  function points(key: string) {
    const n = rating[key]
    ensure(typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 5, 'Expected 1–5 for ' + key)
    return n
  }
  return {
    completion: Number(flag(rating.completion, 'completion')),
    recovery: Number(flag(rating.recovery, 'recovery')),
    clarity: points('clarity'), hierarchy: points('hierarchy')
  }
}

function specimen(value: unknown) {
  ensure(typeof value === 'string' && /^s-[0-9a-f]{6,64}$/.test(value), 'Use anonymous specimen codes')
  return value
}

interface BlindOptions { input: string, reveal?: boolean }

export function blind(root: string, options: BlindOptions & { reveal: true }): ReturnType<typeof unblind>
export function blind(root: string, options: BlindOptions): ReturnType<typeof unblind> | ReturnType<typeof assign>['packet']
export function blind(root: string, options: BlindOptions) {
  ensure(lstatSync(root).isDirectory(), 'Choose a project directory without symlinks')
  const data = row(new Records(root).json(options.input), 'comparison')
  const { packet, candidateA, authors } = assign(data)
  return options.reveal ? unblind(data.ballots, packet.assignment, candidateA, authors) : packet
}

function assign(data: Record<string, unknown>) {
  ensure(data.version === 1, 'Expected blind comparison version 1')
  const seed = text(data.seed, 'seed')
  ensure(seed.length >= 16, 'Use a new private seed of at least 16 characters')
  const authors = unique(list(data.authors, 'authors').map(x => normalized(text(x, 'author'))), 'author').sort()
  const pairs = rows(data.pairs, 'pairs').map(x => ({
    id: slug(x.id), prompt: text(x.prompt, 'prompt'), baseline: specimen(x.baseline), candidate: specimen(x.candidate)
  })).sort((a, b) => compare(a.id, b.id))
  unique(pairs.map(p => p.id), 'pair')
  unique(pairs.flatMap(p => [p.baseline, p.candidate]), 'specimen')
  const keyed = (value: unknown) => createHmac('sha256', seed).update(JSON.stringify(value)).digest('hex')
  // Keyed ranking balances side assignments while leaving packet order independent.
  const ranked = pairs.map(p => ({ id: p.id, rank: keyed(['rank', p.id]) })).sort((a, b) => compare(a.rank, b.rank))
  const offset = parseInt(keyed('offset')[0], 16) % 2
  const candidateA = new Map(ranked.map(({ id }, i) => [id, i % 2 === offset]))
  const tasks = pairs.map(({ id, prompt, baseline, candidate }) =>
    ({ id, prompt, a: candidateA.get(id) ? candidate : baseline, b: candidateA.get(id) ? baseline : candidate }))
  const assignment = hash([data.version, rubric, tasks, keyed([pairs, authors])])
  return { packet: { assignment, rubric, tasks }, candidateA, authors }
}

function unblind(ballots: unknown, assignment: string, candidateA: Map<string, boolean>, authors: string[]) {
  const votes = rows(ballots, 'ballots')
  const reviewers = unique(votes.map(b => normalized(text(b.reviewer, 'reviewer'))), 'reviewer')
  ensure(reviewers.every(r => !authors.includes(r)), 'Require independent reviewers')
  const comparisons = votes.flatMap((vote, i) => {
    ensure(vote.assignment === assignment, 'Ballot must match this assignment')
    const ratings = rows(vote.ratings, 'ratings')
    unique(ratings.map(r => slug(r.id)), 'rating')
    ensure(ratings.length === candidateA.size, 'Rate every pair')
    return ratings.map(r => {
      const id = slug(r.id)
      ensure(candidateA.has(id), 'Unassigned pair')
      const side = candidateA.get(id) ? 'a' : 'b'
      const after = score(r[side])
      const before = score(side === 'a' ? r.b : r.a)
      const delta = {
        completion: after.completion - before.completion, recovery: after.recovery - before.recovery,
        clarity: after.clarity - before.clarity, hierarchy: after.hierarchy - before.hierarchy
      }
      const guardrails = [delta.completion, delta.recovery]
      const regression = guardrails.some(d => d < 0)
      const grade = regression ? -1 : guardrails.some(d => d > 0) ? 1 : Math.sign(delta.clarity + delta.hierarchy)
      return { id, reviewer: reviewers[i], candidate: side, delta, regression, grade,
        observation: text(r.observation, 'observation') }
    })
  })
  const n = comparisons.length
  const mean = (key: keyof typeof rubric) => comparisons.reduce((sum, c) => sum + c.delta[key], 0) / n
  return {
    assignment, reviewers: reviewers.length, comparisons,
    wins: comparisons.filter(c => c.grade > 0).length, ties: comparisons.filter(c => c.grade === 0).length,
    losses: comparisons.filter(c => c.grade < 0).length,
    guardrailRegressions: comparisons.filter(c => c.regression).map(({ id, reviewer }) => ({ id, reviewer })),
    meanDelta: {
      completion: mean('completion'), recovery: mean('recovery'), clarity: mean('clarity'), hierarchy: mean('hierarchy')
    }
  }
}
