// End-to-end deterministic vision evaluation covering Pages 1–5 of Design Loop Platform Vision.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const engine = join(repoRoot, 'skills/design-loop/scripts/engine.mjs')
const hook = join(repoRoot, 'skills/design-loop/scripts/hook.mjs')
const guide = join(repoRoot, 'skills/design-loop/scripts/guide.mjs')

const root = mkdtempSync(join(tmpdir(), 'dl-vision-eval-'))
try {
  const put = (rel, content) => {
    const full = join(root, rel)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, content, 'utf8')
  }

  put('package.json', JSON.stringify({ name: 'vision-compliance-app', version: '1.0.0' }))
  put('src/tokens.css', ':root {\n  --dl-accent: #1d4ed8;\n  --dl-border: #cbd5e1;\n}\n')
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
      <select aria-label="PRIVATE_PICKER_COPY" onChange={e => onAssign(e.target.value)}>
        <option value="a">Assignee</option>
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
  return <div role="combobox" aria-label="Reviewer">{reviewer}</div>
}`
  )
  put(
    'src/Assessments/RetentionSection.tsx',
    `export function RetentionSection({ teammate, assignTo }: { teammate?: string; assignTo?: (id: string) => void }) {
  return <div role="radiogroup"><input type="radio" name="teammate" value={teammate} onChange={e => assignTo?.(e.target.value)} /></div>
}`
  )
  put(
    'src/Assessments/AssessmentRetentionMatrix.tsx',
    `export function AssessmentRetentionMatrix({ assessments, owner, selectMember }: { assessments: { id: string }[]; owner: string[]; selectMember: (id: string) => void }) {
  return (
    <section>
      <dialog open>
        {owner.map(id => <button key={id} onClick={() => selectMember(id)}>{id}</button>)}
      </dialog>
      <table><tbody>{assessments.map(a => <tr key={a.id}><td>{a.id}</td></tr>)}</tbody></table>
    </section>
  )
}`
  )

  // Page 1 & 2: Progressive phase loading + team playbook availability
  const teamPhase = execFileSync(process.execPath, [guide, '--phase', 'team'], { encoding: 'utf8' })
  assert.match(teamPhase, /Product Strategist|product-strategist\.md/)
  assert.match(teamPhase, /independent-challenger\.md/)
  assert.match(teamPhase, /One Decision for the Builder/)

  // Page 3: Init + Partner detects Column vs. Row orthogonal work shapes
  execFileSync(process.execPath, [engine, 'init', '--root', root, '--json'], { encoding: 'utf8' })
  const partnerOut = JSON.parse(
    execFileSync(process.execPath, [engine, 'partner', '--root', root, '--json'], { encoding: 'utf8' })
  )
  assert.ok(partnerOut.workShapes.length >= 1, 'Expected partner to surface Column-vs-Row work shape')

  // Page 5 (Proactive): peers catches teammate-picker-drift, filter-reset-on-close, and work-shape-matrix without leaks
  const peerOut = JSON.parse(
    execFileSync(process.execPath, [engine, 'peers', '--target', 'src/Assessments/AssessmentDetail.tsx', '--root', root, '--json'], { encoding: 'utf8' })
  )
  const peerRules = new Set(peerOut.findings.map(f => f.rule))
  assert.ok(peerRules.has('teammate-picker-drift'))
  assert.ok(peerRules.has('filter-reset-on-close'))
  assert.ok(peerRules.has('work-shape-matrix'))
  assert.doesNotMatch(JSON.stringify(peerOut), /PRIVATE_PICKER_COPY/)

  // Page 4: Shared-state messy-data 4-layout trial + Storybook playground + layout switch persistence
  const trialOut = JSON.parse(
    execFileSync(process.execPath, [engine, 'trial', '--root', root, '--storybook', 'src/stories', '--write', '--json'], { encoding: 'utf8' })
  )
  assert.equal(trialOut.written, true)
  assert.equal(trialOut.storybookWritten, true)
  const html = readFileSync(join(root, trialOut.report), 'utf8')
  const scriptBody = html.match(/<script>([\s\S]*?)<\/script>/)?.[1]
  assert.ok(scriptBody)
  const win = {}
  const els = new Map(['dl-tabs', 'dl-filter', 'view-shift', 'dl-alerts', 'dl-canvas'].map(id => [id, { innerHTML: '', textContent: '', className: '', value: '' }]))
  vm.runInNewContext(scriptBody, {
    window: win,
    document: { getElementById: id => els.get(id) ?? { innerHTML: '', textContent: '', className: '', value: '' }, addEventListener: () => {} }
  })
  win.__DL_TRIAL__.setDraft('rev-19', 'Call interrupted during #19')
  win.__DL_TRIAL__.setLayout('focus')
  assert.equal(win.__DL_TRIAL__.getState().activeId, 'rev-19')
  assert.equal(win.__DL_TRIAL__.getState().drafts['rev-19'], 'Call interrupted during #19')

  // Page 5 (Decision Memory): Single-decision Reuse -> Challenge -> Revisit + SessionStart hook
  put(
    'decision-input.json',
    JSON.stringify({
      id: 'assessment-split-workspace',
      workflow: 'Assessment Review',
      choice: 'List beside evidence with persistent filter',
      why: '20th review needs queue context and filter continuity across phone interruptions.',
      actors: ['Assessment Lead'],
      assumptions: ['Single reviewer signs off items sequentially'],
      applies_when: ['assessment', 'queue', 'review'],
      challenge_when: ['Multiple collaborators update assessments concurrently'],
      revisit_when: ['AssessmentDetail filter or close handler changes'],
      graduation: 'doc',
      evidence: [{ file: 'src/Assessments/AssessmentDetail.tsx', line: 7 }]
    })
  )
  execFileSync(process.execPath, [engine, 'decisions', '--input', 'decision-input.json', '--write', '--root', root, '--json'], { encoding: 'utf8' })

  const reuseOut = JSON.parse(
    execFileSync(process.execPath, [engine, 'decisions', '--query', 'assessment', '--root', root, '--json'], { encoding: 'utf8' })
  )
  assert.equal(reuseOut.counts.reuse, 1)

  const challengeOut = JSON.parse(
    execFileSync(process.execPath, [engine, 'decisions', '--query', 'assessment', '--context', 'concurrent', '--root', root, '--json'], { encoding: 'utf8' })
  )
  assert.equal(challengeOut.counts.challenge, 1)

  // Modify cited line to force Revisit + SessionStart hook notice
  const original = readFileSync(join(root, 'src/Assessments/AssessmentDetail.tsx'), 'utf8')
  put('src/Assessments/AssessmentDetail.tsx', original.replace("setFilter('')", "preserveFilterOnClose()"))
  const revisitOut = JSON.parse(
    execFileSync(process.execPath, [engine, 'decisions', '--query', 'assessment', '--root', root, '--json'], { encoding: 'utf8' })
  )
  assert.equal(revisitOut.counts.revisit, 1)

  const sessionOut = execFileSync(process.execPath, [hook, 'session-start', '--root', root], { encoding: 'utf8' })
  assert.match(sessionOut, /REVISIT assessment-split-workspace/)

  console.log('Design Loop Vision 3.0 evaluation passed: team playbook, Column vs. Row work shapes, peer detectors, 4-layout shared-state trial, and single-decision Reuse/Challenge/Revisit memory verified.')
} finally {
  rmSync(root, { recursive: true, force: true })
}

