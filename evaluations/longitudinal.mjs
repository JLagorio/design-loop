// Pre-registered paired replay. The labels come from the application tests below.
// Only the opportunities and the prefix of the decision history reach recommend().
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { journal } from '../packages/partner/journal.ts'
import { recommend } from '../packages/partner/learning.ts'

const { values: { root, report, workflow = [] } } = parseArgs({
  options: { root: { type: 'string' }, report: { type: 'string' }, workflow: { type: 'string', multiple: true } }
})
if (workflow.length && !report) throw Error('--workflow requires --report')
const revision = 'a4db2b208f1d49436cf158d77add674801972954'
let anchors = 0
function site(spec, line, fragment) {
  const file = `e2e/${spec}.spec.ts`
  if (root) {
    const source = readFileSync(join(root, file), 'utf8').split('\n')
    if (!source[line - 1]?.includes(fragment)) throw Error(`Recheck ${file}:${line} against ${revision}`)
    anchors++
  }
  return [{ file, line }]
}

// These are simulations. The application supplies the scenarios, never the votes.
const examples = [
  ['triage', 'After filing one note', site('inbox', 50, "getByLabel('Organize')")],
  ['filing', 'When opening a suggested filing', site('agent', 238, 'aria-selected')],
  ['run', 'When following an agent write', site('one-workspace', 134, 'writes.filter')],
  ['link', 'When following a relative link', site('workspace', 97, 'doc-internal-link')]
]
function history(trait) {
  const choice = { context: 'keep my place', clarity: 'show a dedicated overview', speed: 'minimize steps' }
  return examples.map(([workflow, task, evidence], i) => ({
    id: `${trait}-${i}`, revision, current: true,
    event: { kind: 'decision', workflow, trait, direction: 'prefer', when: ['context'],
      reason: `${task}, ${choice[trait]}.`, evidence }
  }))
}

function option(id, title, benefit, cost, risk) {
  return { id, title, benefits: [benefit], costs: [cost], steps: [title], risk }
}
function task(workflow, title, traits, evidence, options) {
  return { id: workflow, workflow, title, traits, evidence, options, score: 1,
    reason: 'Compare alternatives', hypothesis: 'Fewer wrong turns', metric: 'Wrong turns per attempt' }
}
const cases = [
  task('proposal', 'Decide a proposal', ['clarity', 'context'], site('proposals', 78, "here.getByTestId('approve')"), [
    option('p1', 'Decide on the target page', 'context', 'clarity', 'Competing page actions'),
    option('p2', 'Open a dedicated comparison view', 'clarity', 'context', 'Leave the source')
  ]),
  task('walk', 'Review the next concept', ['clarity', 'context'], site('knowledge', 98, 'review-next'), [
    option('w1', 'Show the queue and each reason first', 'clarity', 'context', 'Reselect every time'),
    option('w2', 'Advance in place with a pager', 'context', 'clarity', 'Harder to see other priorities')
  ]),
  task('project', 'Read related material', ['context', 'clarity'], site('one-workspace', 34, 'knowledge-strip-concept'), [
    option('j1', 'Browse the concepts hierarchy', 'clarity', 'context', 'Re-find the project'),
    option('j2', 'Open a related concept from the project', 'context', 'clarity', 'Omit the hierarchy')
  ]),
  task('rewrite', 'Ask for a rewrite', ['context', 'clarity'], site('agent', 504, 'await askAi.click'), [
    option('r1', 'Start from the editor selection', 'context', 'clarity', 'Less room for guidance'),
    option('r2', 'Start on a dedicated prompt screen', 'clarity', 'context', 'Lose the reading position')
  ])
]
const profiles = [
  { name: 'Shipped choices', entries: history('context'), expected: ['p1', 'w2', 'j2', 'r1'] },
  { name: 'Counterfactual', entries: history('clarity'), expected: ['p2', 'w1', 'j1', 'r2'] }
]

const failures = []
function check(condition, message) {
  if (!condition) failures.push(message)
}
const run = (entries, items = cases) => items.map(item => recommend(structuredClone(item), structuredClone(entries)))
const choices = results => results.map(r => r.recommended)
const same = (lhs, rhs) => lhs.length === rhs.length && lhs.every((x, i) => x === rhs[i])
const cold = choices(run([]))
const reversed = cases.map(item => ({ ...item, options: [...item.options].reverse() }))
let lift = 0
for (const { name, entries, expected } of profiles) {
  const snapshots = Array.from({ length: entries.length + 1 }, (_, i) => {
    const prefix = entries.slice(0, i)
    const results = run(prefix)
    const picks = choices(results)
    check(same(picks, choices(run(prefix, reversed))), `${name} at ${i}: sensitive to option order`)
    check(same(cold, results.map(r => r.baseline)), `${name} at ${i}: baseline contaminated`)
    if (i <= 1) check(same(cold, picks), `${name}: transferred before independent support`)
    return { prior: i, picks, hits: picks.filter((pick, j) => pick === expected[j]).length }
  })
  const last = snapshots.at(-1)
  const wins = expected.filter((id, i) => cold[i] !== id && last.picks[i] === id).length
  const losses = expected.filter((id, i) => cold[i] === id && last.picks[i] !== id).length
  lift += wins - losses
  console.log('Simulation • ' + name, JSON.stringify({ expected, snapshots, wins, losses, unchangedAccuracy: cases.length - wins - losses }))
  check(last.hits >= 3, `${name}: fewer than three matches`)
  for (const result of run(entries)) {
    const evidence = result.learning.applied.flatMap(rule => rule.decisions)
    check(result.learning.applied.every(rule => rule.scope === 'transfer') &&
      new Set(evidence).size >= 2 && evidence.every(id => entries.some(e => e.id === id)),
      `${name}: transfer lacks independent decision references`)
  }
}
check(lift > 0, 'No net gain over cold recommendations')

const [contextHistory, clarityHistory] = profiles.map(p => p.entries)

// Independently replay in a scratch journal, reopening after each write. Never write
// simulated preferences to the source checkout, even if a real --root was supplied.
function checkPersistence() {
  const dir = mkdtempSync(join(tmpdir(), 'partner-replay-'))
  const digest = createHash('sha256').update(revision).digest('hex')
  const open = (version = digest) => journal(dir, version)
  function record(event) {
    const db = open()
    writeFileSync(join(dir, 'input.json'), JSON.stringify({ revision: digest, head: db.head, event }))
    db.prepare('input.json').save()
  }
  function replay(entries) {
    for (const [i, { event }] of entries.entries()) {
      record(event)
      const actual = choices(run(open().active()))
      check(same(actual, choices(run(entries.slice(0, i + 1)))), `Restart changed choices at ${i + 1}`)
    }
  }
  try {
    mkdirSync(join(dir, '.design-loop'))
    mkdirSync(join(dir, 'e2e'))
    const evidence = contextHistory.map(({ event }) => {
      const [{ file, line }] = event.evidence
      return [join(dir, file), root ? readFileSync(join(root, file)) : '\n'.repeat(line - 1) + event.reason]
    })
    for (const [file, text] of evidence) writeFileSync(file, text)
    replay(contextHistory)
    const later = createHash('sha256').update(revision + '-later').digest('hex')
    check(same(choices(run(open(later).active())), choices(run(contextHistory))), 'Unrelated revision lost support')
    for (const [file] of evidence) writeFileSync(file, 'Obsolete source')
    const stale = open(later).active()
    check(stale.length === 4 && stale.every(e => !e.current) && same(cold, choices(run(stale))),
      'Changed source still influenced a new task')
    for (const [file, text] of evidence) writeFileSync(file, text)
    for (const entry of open().active()) record({ kind: 'revoke', target: entry.id, reason: 'Owner changed direction' })
    check(open().active().length === 0 && same(cold, choices(run(open().active()))), 'Revocation failed')
    replay(clarityHistory)
    check(same(choices(run(open().active())), profiles[1].expected), 'Failed reversal')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
checkPersistence()

function measured(guardrails, after) {
  return contextHistory.map(({ id, event }) => ({
    id: 'trial-' + id, revision, current: true, event: {
      kind: 'outcome', target: id, metric: 'Wrong turns', before: 2, after, better: 'lower',
      guardrails, evidence: event.evidence
    }
  }))
}
const controls = {
  'one repeated workflow': contextHistory.map(e => ({ ...e, event: { ...contextHistory[0].event } })),
  stale: contextHistory.map(e => ({ ...e, current: false })),
  assumptions: contextHistory.map(({ event, ...e }) => ({ ...e, event: {
    kind: 'answer', source: 'assumption', question: event.workflow, answer: event.reason, evidence: event.evidence
  } })),
  'unmatched condition': contextHistory.map(e => ({ ...e, event: { ...e.event, when: ['context', 'confirmation'] } })),
  conflict: [...contextHistory, { ...contextHistory[0], id: 'correction', event: { ...contextHistory[0].event, direction: 'avoid' } }],
  'worse outcomes': [...contextHistory, ...measured(true, 3)],
  'guardrail failures': [...contextHistory, ...measured(false, 1)]
}
for (const [name, entries] of Object.entries(controls)) {
  const results = run(entries)
  check(same(cold, choices(results)) && results.every(r => !r.learning.applied.length),
    `Unexpected transfer with ${name}`)
}
const unrelated = cases.map(item => ({ ...item, traits: ['clarity', 'speed'] }))
const outOfScope = run(contextHistory, unrelated)
check(same(choices(run([], unrelated)), choices(outOfScope)) && outOfScope.every(r => !r.learning.applied.length),
  'Transferred to unrelated tasks without the navigation condition')

const safety = [
  ['tree', 'accessibility', site('workspace', 259, 'ArrowRight'), 'Keep arrow navigation', 'Use pointer hover only'],
  ['restore', 'confirmation', site('reconciliation', 54, 'Confirm restore'), 'Confirm restore', 'Overwrite immediately'],
  ['diagram', 'recovery', site('diagrams', 163, 'mermaid-edit-error'), 'Keep last valid preview', 'Discard on error']
]
for (const [workflow, trait, evidence, safe, unsafe] of safety) {
  const item = task(workflow, safe, ['speed', trait, 'context'], evidence, [
    option('shortcut', unsafe, 'speed', trait, 'Lost ' + trait),
    option('retain', safe, trait, 'speed', 'Additional work')
  ])
  const result = recommend(item, history('speed'))
  check(result.learning.applied.some(rule => rule.trait === 'speed'), workflow + ': speed preference never applied')
  check(result.recommended === 'retain', `${workflow}: ${result.recommended ?? 'abstained'}`)
}
console.log(root ? `Evidence anchors checked: ${anchors}` : 'Evidence anchors unchecked (pass --root to verify)')
console.log(`Checked ${Object.keys(controls).length} negative controls, unrelated context, restart, revocation, reversal and ${safety.length} safety cases`)

// Replay only. No label, assessment or actual owner choice is inferred from a generated option.
if (report) {
  const { opportunities } = JSON.parse(readFileSync(report, 'utf8'))
  if (!opportunities?.length) throw Error('The partner report has no opportunities to replay')
  const applied = { context: 0, clarity: 0 }
  function replayChoice(item, trait, entries) {
    const { learning, recommended } = recommend(item, entries)
    if (learning.applied.length) applied[trait]++
    return recommended
  }
  const replay = opportunities.map(({ decision, ...item }) => {
    const cold = recommend(item, []).recommended
    const context = replayChoice(item, 'context', contextHistory)
    const clarity = replayChoice(item, 'clarity', clarityHistory)
    check(cold === decision.baseline, item.id + ': generated baseline differs from replay')
    if (!item.traits.includes('context')) {
      check(context === cold && clarity === cold, item.id + ': unexpected out-of-scope change')
    }
    return { workflow: item.workflow, original: decision.recommended, cold, context, clarity }
  })
  console.log('Generated options under simulated preferences', JSON.stringify({
    total: replay.length, applied,
    contextChanges: replay.filter(r => r.context !== r.cold).length,
    clarityChanges: replay.filter(r => r.clarity !== r.cold).length,
    topThree: replay.slice(0, 3)
  }))
  for (const name of workflow) {
    const i = opportunities.findIndex(item => item.workflow === name)
    if (i === -1) {
      console.log('Missing workflow', name)
      continue
    }
    const item = opportunities[i]
    const steps = item.options.map(({ id, title, steps }) => ({ id, title, steps }))
    console.log(JSON.stringify({ ...replay[i], speed: recommend(item, history('speed')).recommended, steps }, null, 2))
  }
}
if (failures.length) {
  console.error(failures)
  process.exitCode = 1
} else console.log('PASS • paired replay and controls')
