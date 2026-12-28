import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { recordDecision } from '../packages/partner/decisions.ts'
import sample from '../packages/reviews/fixtures/retry.json' with { type: 'json' }

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const skillsRoot = join(repoRoot, 'skills')

function runNode(scriptRel, args = []) {
  const res = spawnSync(process.execPath, [join(repoRoot, scriptRel), ...args], { encoding: 'utf8', timeout: 20000 })
  assert.equal(res.status, 0, `${scriptRel} failed: ${res.stderr || res.stdout}`)
  return res.stdout
}

test('zero stub playbooks remain and every subagent prompt forbids recursive dispatch', () => {
  const coreRefs = ['investigate.md', 'brainstorm.md', 'compare.md', 'strategy.md', 'diagnose.md', 'plan.md']
  for (const name of coreRefs) {
    const text = readFileSync(join(skillsRoot, 'design-loop/references', name), 'utf8').trimEnd()
    const lineCount = text.split('\n').length
    assert.ok(lineCount >= 45, `design-loop/references/${name} has only ${lineCount} lines (expected >= 45)`)
  }

  for (const entry of readdirSync(skillsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('dl-')) continue
    const refsDir = join(skillsRoot, entry.name, 'references')
    if (existsSync(refsDir)) {
      for (const file of readdirSync(refsDir)) {
        if (!file.endsWith('.md')) continue
        const text = readFileSync(join(refsDir, file), 'utf8').trimEnd()
        const lineCount = text.split('\n').length
        assert.ok(lineCount >= 45, `${entry.name}/references/${file} has only ${lineCount} lines (expected >= 45)`)
      }
    }
    const templatesDir = join(skillsRoot, entry.name, 'templates')
    if (existsSync(templatesDir)) {
      for (const file of readdirSync(templatesDir)) {
        if (!file.includes('prompt')) continue
        const text = readFileSync(join(templatesDir, file), 'utf8')
        assert.match(text, /## You Do Not Dispatch Subagents/, `${entry.name}/templates/${file} must forbid subagents`)
      }
    }
  }
})

function setupProject(t) {
  const root = mkdtempSync(join(tmpdir(), 'dl-skills-suite-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const put = (rel, body) => {
    const full = join(root, rel)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, body, 'utf8')
  }
  put('package.json', JSON.stringify({ name: 'skill-suite-app', version: '1.0.0' }))
  put('src/tokens.css', ':root {\n  --dl-accent: #1d4ed8;\n}\n.btn:focus { outline: none; }\n')
  put(
    'src/Assessments/AssessmentDetail.tsx',
    `import { useState } from 'react'
export function AssessmentDetail({ onAssign }: { onAssign: (id: string) => void }) {
  const [filter, setFilter] = useState('Needs sign-off')
  const handleClose = () => { setFilter('') }
  const secretLabel = 'PRIVATE_LITERAL_MUST_NOT_LEAK'
  return <section><select aria-label={secretLabel} onChange={e => onAssign(e.target.value)}><option value="1">A</option></select><button onClick={handleClose}>{filter}</button></section>
}`
  )
  recordDecision(root, {
    id: 'split-assessment-choice',
    workflow: 'Assessment Review',
    choice: 'Split queue beside evidence',
    why: 'Preserves filter across interruptions',
    applies_when: ['assessment', 'review'],
    challenge_when: ['Concurrent collaborator updates occur'],
    evidence: [{ file: 'src/Assessments/AssessmentDetail.tsx', line: 2 }]
  }, true)
  return { root, put }
}

test('all six modular skill helper scripts run cleanly with structured JSON and zero private leaks', t => {
  const { root, put } = setupProject(t)

  // 1. dl-explore/scripts/explore-context.mjs
  const exploreJson = JSON.parse(
    runNode('skills/dl-explore/scripts/explore-context.mjs', ['--root', root, '--target', 'src/Assessments/AssessmentDetail.tsx', '--query', 'assessment'])
  )
  assert.equal(exploreJson.ok, true)
  assert.ok(exploreJson.decisions.some(d => d.id === 'split-assessment-choice'))
  assert.ok(exploreJson.peerFindings.some(f => f.rule === 'filter-reset-on-close'))
  assert.doesNotMatch(JSON.stringify(exploreJson), /PRIVATE_LITERAL_MUST_NOT_LEAK/)

  // 2. dl-trial/scripts/make-trial-spec.mjs
  const trialJson = JSON.parse(
    runNode('skills/dl-trial/scripts/make-trial-spec.mjs', ['--root', root, '--slug', 'suite-trial', '--storybook', 'src/stories', '--build'])
  )
  assert.equal(trialJson.ok, true)
  assert.equal(trialJson.specWritten, true)
  assert.equal(trialJson.trial.written, true)
  assert.equal(trialJson.trial.storybookWritten, true)
  assert.ok(trialJson.projectTokensDetected >= 1)

  // 3. dl-craft/scripts/craft-audit.mjs
  const craftJson = JSON.parse(
    runNode('skills/dl-craft/scripts/craft-audit.mjs', ['--root', root, '--target', 'src/Assessments/AssessmentDetail.tsx'])
  )
  assert.equal(craftJson.ok, false) // design.focus + filter-reset-on-close detected!
  assert.ok(craftJson.counts.focusIssues >= 1)
  assert.ok(craftJson.counts.workflowPeerDrift >= 1)

  // 4. dl-build/scripts/dl-workspace.mjs
  runNode('skills/dl-build/scripts/dl-workspace.mjs', ['init', '--root', root, '--task', 'suite-slice', '--note', 'Test slice'])
  runNode('skills/dl-build/scripts/dl-workspace.mjs', ['ruling', '--root', root, '--task', 'suite-slice', '--note', 'Reused shared picker'])
  const wsStatus = JSON.parse(
    runNode('skills/dl-build/scripts/dl-workspace.mjs', ['experiment', '--root', root, '--task', 'suite-slice', '--metric', '0 focus warnings', '--status', 'keep', '--note', 'Added focus ring'])
  )
  assert.equal(wsStatus.ok, true)
  assert.match(readFileSync(join(root, wsStatus.progressPath), 'utf8'), /Reused shared picker/)

  // 5. dl-verify/scripts/review-packet.mjs
  put(sample.files[0], 'export const retry = true')
  put(sample.files[1], JSON.stringify({ failure: 'once' }))
  put('.design-loop/review-plan.json', JSON.stringify(sample))
  const reviewJson = JSON.parse(
    runNode('skills/dl-verify/scripts/review-packet.mjs', ['--root', root, '--write'])
  )
  assert.equal(reviewJson.state, 'pending')
  assert.equal(reviewJson.packets.length, 2)

  // 6. dl-compound/scripts/compound-health.mjs
  const compoundJson = JSON.parse(
    runNode('skills/dl-compound/scripts/compound-health.mjs', ['--root', root, '--query', 'assessment', '--context', 'concurrent'])
  )
  assert.equal(compoundJson.ok, true)
  assert.deepEqual(compoundJson.activeIds, ['split-assessment-choice'])
  assert.equal(compoundJson.evaluation.counts.challenge, 1)
})

function runNodeJson(script, args) {
  const res = spawnSync(process.execPath, [join(process.cwd(), script), ...args], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024
  })
  return { status: res.status, json: JSON.parse(res.stdout) }
}

test('helper scripts report a check that could not run instead of a clean result', t => {
  const { root, put } = setupProject(t)
  put('.design-loop/config.toml', 'not = = toml\n')
  put('.design-loop/audits/baseline.json', '{}')
  const target = 'src/Assessments/AssessmentDetail.tsx'

  const craft = runNodeJson('skills/dl-craft/scripts/craft-audit.mjs', ['--root', root, '--target', target])
  assert.equal(craft.status, 1)
  assert.equal(craft.json.ok, false)
  assert.ok(craft.json.issues.some(i => /design check did not run: Malformed/.test(i)))
  assert.equal(craft.json.tokensCount, null)
  assert.equal(craft.json.counts.focusIssues, null)

  const explore = runNodeJson('skills/dl-explore/scripts/explore-context.mjs', ['--root', root, '--target', target])
  assert.equal(explore.status, 1)
  assert.equal(explore.json.ok, false)
  assert.ok(explore.json.issues.some(i => i.startsWith('work shapes were not read: ')))
  assert.equal(explore.json.workShapes, null)

  const trial = runNodeJson('skills/dl-trial/scripts/make-trial-spec.mjs', ['--root', root])
  assert.equal(trial.status, 0)
  assert.equal(trial.json.projectTokensDetected, null)
  assert.match(trial.json.issues[0], /^design check did not run: /)
})

test('craft-audit.mjs reports a peer check that could not run', t => {
  const { root, put } = setupProject(t)
  put('src/tokens.css', ':root { --dl-accent: #1d4ed8; }\n')
  const craft = runNodeJson('skills/dl-craft/scripts/craft-audit.mjs', ['--root', root, '--target', 'src/Missing.tsx'])
  assert.equal(craft.status, 1)
  assert.equal(craft.json.ok, false)
  assert.equal(craft.json.counts.focusIssues, 0)
  assert.equal(craft.json.counts.workflowPeerDrift, null)
})

test('craft-audit.mjs reads design output larger than the 1 MiB child process default', t => {
  const { root, put } = setupProject(t)
  const rules = Array.from({ length: 9000 }, (_, i) => `.control-${i}:focus { outline: none; }`)
  put('src/large.css', rules.join('\n') + '\n')
  const raw = spawnSync(
    process.execPath,
    [join(process.cwd(), 'skills/design-loop/scripts/engine.mjs'), 'design', '--root', root, '--json'],
    { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
  )
  assert.ok(raw.stdout.length > 1024 * 1024, `fixture must exceed 1 MiB, got ${raw.stdout.length}`)
  const craft = runNodeJson('skills/dl-craft/scripts/craft-audit.mjs', ['--root', root])
  assert.equal(craft.status, 0)
  assert.deepEqual(craft.json.issues, [])
  assert.ok(craft.json.counts.focusIssues > 0)
})
