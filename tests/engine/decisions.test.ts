import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { query } from '../../packages/core/index.ts'
import { decisionsCommand, evaluateDecisions, listDecisions, recordDecision } from '../../packages/partner/decisions.ts'
import { Records } from '../../skills/design-loop/scripts/records.mjs'

function setupFixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'dl-decisions-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const put = (rel: string, content: string) => {
    const full = join(root, rel)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, content, 'utf8')
  }
  put(
    'src/AssessmentReview.tsx',
    [
      "export function AssessmentReview({ assessmentId }: { assessmentId: string }) {",
      "  const filterState = 'Needs sign-off';",
      "  const privateLiteral = 'PRIVATE_COPY_NEVER_LEAK';",
      "  return <section data-id={assessmentId}>{filterState}</section>;",
      "}"
    ].join('\n')
  )
  return { root, put }
}

test('single rationale decision transfers immediately as Reuse, switches to Challenge when assumptions shift, and Revisit on line drift', async t => {
  const { root, put } = setupFixture(t)
  const preview = recordDecision(root, {
    id: 'split-assessment-review',
    workflow: 'Assessment Review',
    choice: 'List beside evidence with keyboard triage',
    why: 'High-frequency reviewer needs queue orientation and evidence side-by-side without losing filter state.',
    actors: ['Assessment Lead'],
    assumptions: ['Single reviewer handles item at a time'],
    applies_when: ['assessment', 'queue', 'review'],
    challenge_when: ['Multiple collaborators sign off concurrently'],
    revisit_when: ['Filter or queue state structure changes'],
    graduation: 'doc',
    evidence: [{ file: 'src/AssessmentReview.tsx', line: 2 }]
  }, false)
  assert.equal(preview.preview, true)
  assert.equal(preview.written, false)
  assert.deepEqual(listDecisions(root).active, [])

  const saved = recordDecision(root, {
    id: 'split-assessment-review',
    workflow: 'Assessment Review',
    choice: 'List beside evidence with keyboard triage',
    why: 'High-frequency reviewer needs queue orientation and evidence side-by-side without losing filter state.',
    actors: ['Assessment Lead'],
    assumptions: ['Single reviewer handles item at a time'],
    applies_when: ['assessment', 'queue', 'review'],
    challenge_when: ['Multiple collaborators sign off concurrently'],
    revisit_when: ['Filter or queue state structure changes'],
    graduation: 'doc',
    evidence: [{ file: 'src/AssessmentReview.tsx', line: 2 }]
  }, true)
  assert.equal(saved.written, true)
  const markdown = readFileSync(join(root, saved.path), 'utf8')
  assert.match(markdown, /^---[\s\S]+status: active/)
  assert.doesNotMatch(markdown, /PRIVATE_COPY_NEVER_LEAK/)

  // 1 decision suffices for immediate Reuse
  const reuse = evaluateDecisions(root, { terms: ['assessment'], targetFile: 'src/AssessmentReview.tsx' })
  assert.equal(reuse.length, 1)
  assert.equal(reuse[0].stance, 'reuse')

  // Shifted actor / concurrent assumption flips stance to Challenge
  const challenge = decisionsCommand(root, {
    query: 'assessment',
    target: 'src/AssessmentReview.tsx',
    context: 'collaborator,concurrent'
  })
  assert.ok('mode' in challenge && challenge.mode === 'evaluate' && 'decisions' in challenge && Array.isArray(challenge.decisions))
  assert.equal(challenge.counts.challenge, 1)
  assert.equal(challenge.decisions[0].stance, 'challenge')

  // Recall via Records and MCP query both surface the rationale decision cleanly
  const recalled = new Records(root).recall(['assessment'])
  assert.equal(recalled.decisions.length, 1)
  assert.equal(recalled.decisions[0].id, 'split-assessment-review')
  const mcpRecalled = (await query(root, 'recall', { terms: ['assessment'] })) as { decisions: { id: string; stance: string }[] }
  assert.equal(mcpRecalled.decisions.length, 1)
  assert.equal(mcpRecalled.decisions[0].id, 'split-assessment-review')

  // Mutating the cited line turns decision stale (Revisit) without leaking private source strings
  put(
    'src/AssessmentReview.tsx',
    [
      "export function AssessmentReview({ assessmentId }: { assessmentId: string }) {",
      "  const filterState = 'CHANGED_PRIVATE_LINE';",
      "  return <section data-id={assessmentId}>{filterState}</section>;",
      "}"
    ].join('\n')
  )
  const revisit = evaluateDecisions(root, { terms: ['assessment'], targetFile: 'src/AssessmentReview.tsx' })
  assert.equal(revisit[0].stance, 'revisit')
  assert.doesNotMatch(JSON.stringify(revisit), /CHANGED_PRIVATE_LINE|PRIVATE_COPY_NEVER_LEAK/)
})

test('recording a superseding decision automatically retires the older rationale decision', t => {
  const { root } = setupFixture(t)
  recordDecision(root, {
    id: 'old-grid-choice',
    workflow: 'Assessment Review',
    choice: 'Comparison grid',
    why: 'Initial table experiment',
    applies_when: ['assessment'],
    evidence: [{ file: 'src/AssessmentReview.tsx', line: 1 }]
  }, true)

  const replacement = recordDecision(root, {
    id: 'new-split-choice',
    workflow: 'Assessment Review',
    choice: 'Split list beside evidence',
    why: 'Preserves filter across interruptions',
    applies_when: ['assessment'],
    supersedes: ['old-grid-choice'],
    evidence: [{ file: 'src/AssessmentReview.tsx', line: 1 }]
  }, true)

  assert.deepEqual(replacement.retired, ['old-grid-choice'])
  const listed = listDecisions(root)
  assert.deepEqual(listed.active.map((d: { id: string }) => d.id), ['new-split-choice'])
  assert.deepEqual(listed.retired.map((d: { id: string }) => d.id), ['old-grid-choice'])
})
