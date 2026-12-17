import {destructiveAction} from './safeguards.js'
import type { Entry, Event, Opportunity, Trait } from './types.js'

type Choice = Extract<Event, { kind: 'decision' }> & { id: string, key: string }
type Signal = {
  trait: Trait
  direction: Choice['direction']
  scope: 'local' | 'transfer'
  workflows: string[]
  conditions: Trait[][]
  decisions: string[]
  outcomes: string[]
  sharedEvidence: boolean
  weight: number
}
type Held = { trait: Trait, decisions: string[], reason: string }

export const workflowKey = (name: string) => name.normalize('NFKC').replace(/[\s.!?]+$/u, '').trim().replace(/\s+/g, ' ').toLowerCase()
const byId = (a: { id: string }, b: { id: string }) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0
const protectedTrait = (item: Opportunity, t: Trait) =>
  t === 'accessibility' || t === 'recovery' || (t === 'confirmation' && (item.traits.includes(t) || destructiveAction(item.workflow)))

// Labels are a proxy for independent workflows. Ask for a check when they cite the same source.
function sharesEvidence(choices: Choice[]) {
  const seen = new Map<string, string>()
  for (const { evidence, key } of choices) {
    for (const { file, line } of evidence) {
      const site = file + ':' + line
      if (seen.has(site) && seen.get(site) !== key) return true
      seen.set(site, key)
    }
  }
  return false
}

function measurements(entries: Entry[], decisions: Set<string>) {
  // Preserve units and never average gains across metrics. A failed guardrail is a loss
  // even if the named metric improved. Counts describe reports, not independent trials.
  const records = entries.flatMap(({ id, event: e, current }) => {
    if (!current || e.kind !== 'outcome' || !decisions.has(e.target)) return []
    const { target, metric, before, after, better, guardrails } = e
    const gain = better === 'lower' ? before - after : after - before
    return [{ id, target, metric, before, after, better, gain, guardrails }]
  }).sort(byId)
  return {
    records,
    wins: records.filter(r => r.guardrails && r.gain > 0).length,
    ties: records.filter(r => r.guardrails && r.gain === 0).length,
    losses: records.filter(r => !r.guardrails || r.gain < 0).length,
    guardrailFailures: records.filter(r => !r.guardrails).length
  }
}

function preferences(item: Opportunity, entries: Entry[]) {
  const local = workflowKey(item.workflow)
  const applied: Signal[] = [], held: Held[] = [], stale: string[] = []
  const groups = new Map<Trait, Choice[]>()
  for (const { id, event, current } of entries) {
    if (event.kind !== 'decision' && event.kind !== 'outcome') continue
    if (!current) { stale.push(id); continue }
    if (event.kind !== 'decision' || !event.when.every(t => item.traits.includes(t))) continue
    const key = workflowKey(event.workflow)
    // Do not infer a new product goal from an incidental benefit of one option.
    // Accessibility and recovery are safeguards. Require an explicit matching
    // condition before generalizing those requirements to another task.
    if (key !== local && (!event.when.length || !item.traits.includes(event.trait) ||
      (protectedTrait(item, event.trait) && !event.when.includes(event.trait)))) continue
    const group = groups.get(event.trait) ?? []
    group.push({ ...event, id, key, when: [...event.when].sort() })
    groups.set(event.trait, group)
  }
  // A current decision for this workflow takes precedence over inferences from other tasks.
  const applicable = [...groups.keys()].sort().map(trait => {
    const all = groups.get(trait)!.sort(byId)
    const here = all.filter(c => c.key === local)
    return here.length ? here : all
  })
  const measured = measurements(entries, new Set(applicable.flat().map(c => c.id)))

  for (const candidates of applicable) {
    const { trait, direction, key } = candidates[0]
    const scope = key === local ? 'local' : 'transfer'
    const decisions = candidates.map(c => c.id)
    const targets = new Set(decisions)
    const reports = measured.records.filter(r => targets.has(r.target))
    let reason = ''
    if (candidates.some(c => c.direction !== direction)) reason = 'Resolve conflicting owner decisions.'
    else if (reports.some(r => !r.guardrails)) reason = 'A guardrail failed. Recheck the decision.'
    else if (reports.some(r => r.gain < 0)) reason = 'A measured outcome worsened. Recheck the decision.'
    else if (direction === 'avoid' && protectedTrait(item, trait)) reason = 'Keep the required safeguard.'
    if (reason) { held.push({ trait, decisions, reason }); continue }

    // Different triggers cannot be combined to reach the two-workflow minimum.
    // Agreement in several applicable groups still adds at most one vote per trait.
    const cohorts = new Map<string, Choice[]>()
    for (const choice of candidates) {
      const trigger = choice.when.join(',')
      const group = cohorts.get(trigger) ?? []
      group.push(choice)
      cohorts.set(trigger, group)
    }
    const supported = [...cohorts.values()].filter(group =>
      scope === 'local' || (new Set(group.map(c => c.key)).size >= 2 &&
        new Set(group.map(c => JSON.stringify(c.evidence.map(s => [s.file,s.line]).sort()))).size >= 2))
    if (!supported.length) {
      held.push({ trait, decisions, reason: 'Find a second workflow with distinct evidence and the same conditions.' })
      continue
    }
    const choices = supported.flat()
    const ids = new Set(choices.map(c => c.id))
    const results = reports.filter(r => ids.has(r.target))
    const workflows = [...new Map(choices.map(c => [c.key, c.workflow])).values()]
    applied.push({
      trait, direction, scope, workflows, conditions: supported.map(group => group[0].when),
      decisions: [...ids], outcomes: results.map(r => r.id), sharedEvidence: sharesEvidence(choices),
      weight: (scope === 'local' ? 4 : 3) + Number(results.some(r => r.gain > 0))
    })
  }
  return { applied, held, stale: stale.sort(), measured }
}

function explain(item: Opportunity, learning: ReturnType<typeof preferences>, recommended: string | null, baseline: string | null) {
  const option = item.options.find(o => o.id === recommended)
  if (!option) return item.options.length ? 'No option clears the safeguards.' : 'Propose options for comparison.'
  const list = new Intl.ListFormat('en')
  const previous = item.options.find(o => o.id === baseline)
  const notes = ['Test “' + option.title + '”.']
  if (previous && recommended !== baseline) notes.push('Without owner feedback, “' + previous.title + '” ranked first.')
  if (option.benefits.length) notes.push('Expected benefits include ' + list.format(option.benefits) + '.')
  if (option.costs.length) notes.push('Check for a loss of ' + list.format(option.costs) + '.')
  for (const signal of learning.applied) {
    const scope = signal.scope === 'local' ? 'on this workflow' : 'across ' + signal.workflows.length + ' matching workflows'
    const count = signal.decisions.length
    notes.push('The owner ' + (signal.direction === 'prefer' ? 'prioritized ' : 'deprioritized ') + signal.trait +
      ' in ' + count + (count === 1 ? ' decision ' : ' decisions ') + scope + '.')
  }
  for (const h of learning.held) notes.push('Feedback on ' + h.trait + ' is on hold. ' + h.reason)
  if (learning.applied.some(s => s.sharedEvidence)) notes.push('Some workflows cite the same evidence. Check their independence.')
  const { wins, ties, losses, records } = learning.measured
  if (records.length) notes.push('Prior reports show ' + wins + ' improved, ' + ties + ' unchanged and ' + losses +
    ' worse or unsafe. Measure the effect here separately.')
  return notes.join(' ')
}

// Use active (non-revoked) journal entries. The same options and safety exclusions
// produce both rankings so the effect of prior feedback can be inspected directly.
export function recommend(item: Opportunity, entries: Entry[]) {
  const learning = preferences(item, entries)
  const priority = (trait: Trait) => item.traits[0] === trait ? 3 : item.traits.includes(trait) ? 2 : 1
  const scores = item.options.map(option => {
    const { id, benefits, costs } = option
    const impact = (t: Trait) => Number(benefits.includes(t)) - Number(costs.includes(t))
    const blocked = costs.filter(t => protectedTrait(item, t))
    let base = 0
    for (const trait of new Set([...benefits, ...costs])) base += priority(trait) * impact(trait)
    return { id, base, blocked, impact }
  })
  const first = scores.filter(row => !row.blocked.length).sort((a,b) => b.base - a.base || byId(a,b))[0]
  const baseline = first?.id ?? null
  // A preference in other tasks is weak evidence. An unmentioned trade-off is
  // unknown, not proof the current option fails that preference. Require either
  // a conflict or an observed benefit before changing the choice for that reason.
  const signals = learning.applied.filter(s => {
    if (s.scope === 'local' || learning.measured.records.some(r => s.outcomes.includes(r.id) && r.gain > 0 && r.guardrails) || !first) return true
    if (first.impact(s.trait) !== 0) return true
    learning.held.push({trait:s.trait,decisions:s.decisions,
      reason:'No explicit trade-off in the leading option. Check the effect here before transferring.'})
    return false
  })
  learning.applied = signals
  const rankings = scores.map(({id,base,blocked,impact}) => {
    let delta = 0
    for (const { trait, weight, direction } of signals) {
      delta += (direction === 'prefer' ? weight : -weight) * impact(trait)
    }
    return { id, base, delta, score: base + delta, blocked }
  }).sort((a, b) => a.blocked.length - b.blocked.length || b.score - a.score || b.base - a.base || byId(a, b))
  const recommended = rankings.find(row => !row.blocked.length)?.id ?? null
  const changed = baseline !== recommended
  const explanation = explain(item, learning, recommended, baseline)
  return { recommended, baseline, explanation, rankings, learning: { ...learning, changed } }
}
