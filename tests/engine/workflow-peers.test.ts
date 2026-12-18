import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { peers, describePeers } from '../../packages/frontend/peers.ts'
import { initialize } from '../../packages/init/index.ts'
import { detectWorkShapes } from '../../packages/partner/workflows.ts'

function setupApp(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'dl-wf-peers-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const put = (rel: string, code: string) => {
    const full = join(root, rel)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, code, 'utf8')
  }
  put('package.json', JSON.stringify({ name: 'compliance-app', version: '1.0.0' }))
  return { root, put }
}

test('workflowPeers detects teammate-picker-drift, filter-reset-on-close, and work-shape-matrix without leaking private copy', async t => {
  const { root, put } = setupApp(t)

  // 4 different teammate/assignee picker mechanisms across 4 files + filter reset on panel close
  put(
    'src/Assessments/AssessmentDetail.tsx',
    `import { useState } from 'react'
import { AccessSection } from './AccessSection'
import { RetentionSection } from './RetentionSection'
export function AssessmentDetail({ assessmentId, onAssign }: { assessmentId: string; onAssign: (id: string) => void }) {
  const [filter, setFilter] = useState('Needs sign-off')
  const [open, setOpen] = useState(true)
  const handleClosePanel = () => { setOpen(false); setFilter('') }
  return (
    <main>
      <select aria-label="NEVER_LEAK_PICKER_COPY" onChange={e => onAssign(e.target.value)}>
        <option value="u1">SECRET_ENDPOINT_LABEL</option>
      </select>
      <AccessSection />
      <RetentionSection />
      {open && <button onClick={handleClosePanel}>Close</button>}
    </main>
  )
}`
  )
  put(
    'src/Assessments/AccessSection.tsx',
    `export function AccessSection({ reviewer }: { reviewer?: string }) {
  return <div role="combobox" aria-label="Pick reviewer">{reviewer}</div>
}`
  )
  put(
    'src/Assessments/RetentionSection.tsx',
    `export function RetentionSection({ teammate, assignTo }: { teammate?: string; assignTo?: (id: string) => void }) {
  return <div role="radiogroup"><input type="radio" name="teammate" value={teammate} onChange={e => assignTo?.(e.target.value)} /></div>
}`
  )
  put(
    'src/Assessments/AssessmentRetentionQueue.tsx',
    `export function AssessmentRetentionQueue({ assessments, owner, selectMember }: { assessments: { id: string }[]; owner: string[]; selectMember: (id: string) => void }) {
  return (
    <section>
      <dialog open>
        {owner.map(id => <button key={id} onClick={() => selectMember(id)}>{id}</button>)}
      </dialog>
      <ul>{assessments.map(a => <li key={a.id}>{a.id}</li>)}</ul>
    </section>
  )
}`
  )

  const report = peers(root, 'src/Assessments/AssessmentDetail.tsx')
  const rules = new Set(report.findings.map(f => f.rule))
  assert.ok(rules.has('teammate-picker-drift'), `Expected teammate-picker-drift, got ${[...rules]}`)
  assert.ok(rules.has('filter-reset-on-close'), `Expected filter-reset-on-close, got ${[...rules]}`)
  assert.ok(rules.has('work-shape-matrix'), `Expected work-shape-matrix, got ${[...rules]}`)

  const serialized = JSON.stringify(report) + '\n' + describePeers(report)
  assert.doesNotMatch(serialized, /NEVER_LEAK_PICKER_COPY|SECRET_ENDPOINT_LABEL/)

  // Also verify detectWorkShapes pairs column vs row workflow traces cleanly
  const snap = await initialize(root, true)
  const shapes = detectWorkShapes(snap.workflow?.traces ?? [])
  assert.ok(shapes.length >= 1, 'Expected detectWorkShapes to pair AssessmentDetail with AssessmentRetentionQueue')
  assert.equal(shapes[0].columnSite.file, 'src/Assessments/AssessmentDetail.tsx')
  assert.equal(shapes[0].rowSite.file, 'src/Assessments/AssessmentRetentionQueue.tsx')
})
