import { compare, ensure, flag, hash, list, normalized, rows, slug, text, unique, type Row } from './validation.ts'

const cluster = (x: { topic: string, scope: string }) => JSON.stringify([normalized(x.topic), normalized(x.scope)])
const scopeOf = (x: Row) => ({ topic: text(x.topic, 'topic'), scope: text(x.scope, 'scope') })
const byId = (a: { id: string }, b: { id: string }) => compare(a.id, b.id)

function observation(x: Row) {
  return {
    ...scopeOf(x), id: slug(x.id), task: slug(x.task), author: text(x.author, 'author'),
    correction: text(x.correction, 'correction'), evidence: text(x.evidence, 'evidence'), review: slug(x.review)
  }
}

function measure(value: unknown, label: string) {
  ensure(typeof value === 'number' && Number.isFinite(value) && value >= 0, 'Expected finite nonnegative ' + label)
  return value
}

const kinds = ['original', 'transfer', 'adverse']
function trial(x: Row) {
  const direction = x.direction
  ensure(direction === 'lower' || direction === 'higher', 'Choose lower or higher')
  const cases = rows(x.cases, 'cases', true).map(c => {
    const kind = text(c.kind, 'kind')
    ensure(kinds.includes(kind), 'Expected original, transfer or adverse case')
    const before = measure(c.before, 'before'), after = measure(c.after, 'after')
    return {
      id: slug(c.id), kind, fixture: text(c.fixture, 'fixture'), evidence: text(c.evidence, 'evidence'),
      before, after, gain: direction === 'lower' ? before - after : after - before,
      guardrailBefore: flag(c.guardrailBefore, 'guardrailBefore'), guardrailAfter: flag(c.guardrailAfter, 'guardrailAfter')
    }
  }).sort(byId)
  unique(cases.map(c => c.id), 'case ID')
  unique(cases.map(c => c.fixture), 'fixture')
  return {
    ...scopeOf(x), author: text(x.author, 'author'), reviewer: text(x.reviewer, 'reviewer'), review: slug(x.review),
    control: typeof x.control==='string'?x.control:undefined, variant:typeof x.variant==='string'?x.variant:undefined,
    metric: text(x.metric, 'metric'), direction, guardrail: text(x.guardrail, 'guardrail'), cases,
    trigger: text(x.trigger, 'trigger'), steps: list(x.steps, 'steps').map(v => text(v, 'step')),
    exception: text(x.exception, 'exception'), test: text(x.test, 'test'), revisit: text(x.revisit, 'revisit'),
    tags: unique(list(x.tags, 'tags').map(v => text(v, 'tag')), 'tag').sort(),
    supersedes: unique(list(x.supersedes === undefined ? [] : x.supersedes, 'supersedes', true).map(slug), 'superseded ID').sort()
  }
}

type Observation = ReturnType<typeof observation>
export type Trial = ReturnType<typeof trial>

export function batches(input: unknown) {
  ensure(input && typeof input === 'object' && 'version' in input && input.version === 1, 'Expected batch version 1')
  const data = input as Row
  const groups = new Map<string, { notes: Observation[], experiment?: Trial }>()
  const seen = new Map<string, Observation>()
  for (const note of rows(data.observations, 'observations', true).map(observation).sort(byId)) {
    if (seen.has(note.id)) {
      ensure(hash(seen.get(note.id)) === hash(note), 'Conflicting observation ID')
      continue
    }
    seen.set(note.id, note)
    const key = cluster(note)
    if (!groups.has(key)) groups.set(key, { notes: [] })
    groups.get(key)!.notes.push(note)
  }
  for (const experiment of rows(data.trials === undefined ? [] : data.trials, 'trials', true).map(trial)) {
    const group = groups.get(cluster(experiment))
    ensure(group, 'Trial needs observations in the same topic and scope')
    ensure(!group.experiment, 'Use one trial per topic and scope in each batch')
    group.experiment = experiment
  }
  return [...groups.values()]
}

function measures({ metric, direction, guardrail, cases }: Trial) {
  return {
    metric, direction, guardrail, cases,
    wins: cases.filter(c => c.gain > 0).length,
    ties: cases.filter(c => c.gain === 0).length,
    losses: cases.filter(c => c.gain < 0).length,
    guardrailRegressions: cases.filter(c => c.guardrailBefore && !c.guardrailAfter).map(c => c.id)
  }
}

type Proposal = Pick<Trial, 'scope' | 'trigger' | 'steps' | 'exception' | 'test' | 'revisit' | 'tags' | 'supersedes'> & {
  id: string
  provenance: {
    topic: string, correction: string, observations: string[], reviews: string[],
    trial: string, input: string, digest: string, reviewDigest: string, caseIds: string[]
    experiment?: {measurement:'paired-events',metric:string,artifacts:string[],
      cases:Pick<Trial['cases'][number],'id'|'kind'|'before'|'after'|'gain'|'guardrailBefore'|'guardrailAfter'>[]}
  }
}

export interface Candidate {
  topic: string
  scope: string
  status: 'collect' | 'resolve' | 'blocked' | 'reject' | 'review' | 'eligible' | 'unchanged'
  confidence: 'single' | 'repeated' | 'contested' | 'reproduced'
  priority: number
  tasks: string[]
  corrections: string[]
  evidence: Observation[]
  measures?: ReturnType<typeof measures>
  reasons: string[]
  proposal?: Proposal
  reviewPlan?: {
    version: 1, id: string, kind: 'lesson', task: string, author: string, goal: string, files: string[],
    cases: { id: string, expected: string }[], roles: string[], reviewers: Record<string, string>,
    attempt: number, dependsOn: string[]
  }
}

export function assess({ notes, experiment }: ReturnType<typeof batches>[number]): Candidate {
  const tasks = [...new Set(notes.map(n => n.task))].sort()
  const corrections = [...new Map(notes.map(n => [normalized(n.correction), n.correction])).values()]
  const result: Candidate = {
    topic: notes[0].topic, scope: notes[0].scope, status: 'collect', evidence: notes, tasks, corrections,
    priority: tasks.length, confidence: tasks.length < 2 ? 'single' : 'repeated', reasons: []
  }
  function stop(status: Candidate['status'], ...reasons: string[]) {
    result.status = status
    result.reasons.push(...reasons)
    return result
  }
  if (experiment) result.measures = measures(experiment)
  if (corrections.length > 1) {
    result.confidence = 'contested'
    return stop('resolve', 'Resolve competing corrections within this scope.')
  }
  if (tasks.length < 2) return stop('collect', 'Observe the correction on a second task.')
  if (!experiment) return stop('collect', 'Replay a matched trial.')
  const { cases, reviewer, author } = experiment
  if ([author, ...notes.map(n => n.author)].some(person => normalized(person) === normalized(reviewer)))
    return stop('blocked', 'Use a trial reviewer independent of all authors.')
  const regressions = cases.flatMap(c => [
    ...(c.gain < 0 ? [c.id + ' worsened the primary measure.'] : []),
    ...(!c.guardrailAfter ? [c.id + ' failed the guardrail.'] : [])
  ])
  if (regressions.length) return stop('reject', ...regressions)
  const missing = kinds.filter(kind => !cases.some(c => c.kind === kind))
  if (missing.length) return stop('blocked', 'Missing cases: ' + missing.join(', '))
  if (!cases.some(c => c.kind === 'original' && c.gain > 0))
    return stop('collect', 'No improvement on the original task.')
  return stop('review')
}

export function rank(candidates: Candidate[]) {
  return candidates.sort((a, b) => b.priority - a.priority || compare(cluster(a), cluster(b)))
}

/** Pure calculation. A positive result here still needs independent local records. */
export function evaluate(input: unknown) {
  return { candidates: rank(batches(input).map(assess)) }
}
