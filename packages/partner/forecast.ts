import { workflowKey } from './learning.js'
import type { Entry, Event } from './types.js'

type Forecast = Extract<Event, { kind: 'forecast' }>
type Pair = {
  forecast: string, selection: string, workflow: string, unseen: boolean,
  forecastAt?: string, selectedAt?: string,
  baseline: string, recommended: string, choice: string, coldHit: boolean, learnedHit: boolean
}

function summary(records: Pair[]) {
  const paired = records.length
  const coldHits = records.filter(r => r.coldHit).length
  const learnedHits = records.filter(r => r.learnedHit).length
  const improvements = records.filter(r => !r.coldHit && r.learnedHit).length
  const regressions = records.filter(r => r.coldHit && !r.learnedHit).length
  return {
    paired, coldHits, learnedHits,
    coldAccuracy: paired ? coldHits / paired : null,
    learnedAccuracy: paired ? learnedHits / paired : null,
    improvements, regressions, ties: paired - improvements - regressions
  }
}

// Replay the active journal in append order. Never recompute either prediction from later feedback.
export function scoreForecasts(entries: Entry[], liveSubject?: string) {
  const seen = new Set<string>(), scored = new Set<string>(), decisions = new Set<string>()
  const waiting = new Map<string, { event: Forecast, at?: string, key: string, unseen: boolean, valid: boolean }>()
  const records: Pair[] = []
  const excluded = { invalid: 0, repeatedWorkflow: 0, expired: 0 }

  for (const { id, event, current, at } of entries) {
    if (event.kind === 'decision') {
      seen.add(workflowKey(event.workflow))
      if (current) decisions.add(id)
    }
    if (event.kind === 'forecast') {
      const key = workflowKey(event.workflow)
      const valid = current && event.support.every(d => decisions.has(d))
      waiting.set(id, { event, at, key, unseen: !seen.has(key), valid })
      if (!valid) excluded.invalid++
    }
    if (event.kind !== 'selection') continue
    const match = waiting.get(event.target)
    if (!match) continue
    waiting.delete(event.target)
    // Even a stale answer means the owner has seen this workflow before.
    const { key, unseen, valid, event: prediction } = match
    seen.add(key)
    if (!valid) continue
    if (!current || !prediction.choices.includes(event.choice)) { excluded.invalid++; continue }
    if (scored.has(key)) { excluded.repeatedWorkflow++; continue }
    scored.add(key)
    const { workflow, baseline, recommended } = prediction
    records.push({
      forecast: event.target, selection: id, workflow, unseen, baseline, recommended,
      forecastAt: match.at, selectedAt: at,
      choice: event.choice, coldHit: event.choice === baseline, learnedHit: event.choice === recommended
    })
  }
  // A changed review closes unanswered forecasts, without erasing historical responses.
  let pending = 0
  for (const { event, valid } of waiting.values()) {
    if (!valid) continue
    if (liveSubject !== undefined && liveSubject !== event.subject) excluded.expired++
    else pending++
  }
  return {
    overall: summary(records), unseen: summary(records.filter(r => r.unseen)),
    pending, excluded, records,
    scope: 'Compare the frozen top choices with and without prior feedback against the first valid owner selection per workflow. Unseen means no earlier decision or selection for that workflow at forecast time in the active journal.',
    limits: [
      'Requested forecasts, unanswered questions, revocations and stale evidence can bias the sample.',
      'Workflow names approximate distinct tasks. Seeing the recommendation may influence the owner.',
      'Agreement measures recorded choices only. It cannot establish learning over time, causation or improved usability.'
    ]
  }
}
