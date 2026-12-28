import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { recordDecision } from '../packages/partner/decisions.ts'

const guideScript = fileURLToPath(new URL('../skills/design-loop/scripts/guide.mjs', import.meta.url))
const hookScript = fileURLToPath(new URL('../skills/design-loop/scripts/hook.mjs', import.meta.url))

test('guide.mjs --phase loads each progressive phase and rejects invalid phases without echoing input', () => {
  const expected = [
    ['team', ['team']],
    ['prototype', ['compare', 'craft-floor']],
    ['craft', ['craft-floor', 'peers']],
    ['plan', ['plan']],
    ['build', ['craft-floor', 'execution']],
    ['verify', ['verification']],
    ['compound', ['compound']]
  ]
  for (const [phase, refs] of expected) {
    const res = spawnSync(process.execPath, [guideScript, '--phase', phase], { encoding: 'utf8' })
    assert.equal(res.status, 0, res.stderr)
    assert.ok(res.stdout.startsWith(`Phase: ${phase}\n`))
    assert.deepEqual([...res.stdout.matchAll(/^--- references\/(.+)\.md ---$/gm)].map(m => m[1]), refs)
  }

  const bad = spawnSync(process.execPath, [guideScript, '--phase', '../secret-phase'], { encoding: 'utf8' })
  assert.equal(bad.status, 2)
  assert.doesNotMatch(bad.stderr, /secret-phase/)
})

test('hook.mjs session-start stays silent without .design-loop and summarizes active + stale decisions when present', t => {
  const root = mkdtempSync(join(tmpdir(), 'dl-hook-session-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'hook-app', version: '1.0.0' }))
  writeFileSync(join(root, 'App.tsx'), 'export const App = () => <div>line 1\n</div>\n')

  const silent = spawnSync(process.execPath, [hookScript, 'session-start', '--root', root], { encoding: 'utf8' })
  assert.equal(silent.status, 0)
  assert.equal(silent.stdout.trim(), '')

  recordDecision(root, {
    id: 'keep-split-view',
    workflow: 'Assessment Review',
    choice: 'Split view beside evidence',
    why: 'High-frequency workflow keeps queue visible',
    applies_when: ['assessment'],
    challenge_when: ['Multiple concurrent signoffs occur'],
    revisit_when: ['App layout changes'],
    evidence: [{ file: 'App.tsx', line: 1 }]
  }, true)

  const active = spawnSync(process.execPath, [hookScript, 'session-start', '--root', root], { encoding: 'utf8' })
  assert.equal(active.status, 0)
  assert.match(active.stdout, /keep-split-view: Split view beside evidence/)
  assert.match(active.stdout, /challenge when: Multiple concurrent signoffs occur/)

  // Drift cited line to trigger REVISIT notice
  writeFileSync(join(root, 'App.tsx'), 'export const App = () => <main>drifted</main>\n')
  const stale = spawnSync(process.execPath, [hookScript, 'session-start', '--root', root], { encoding: 'utf8' })
  assert.equal(stale.status, 0)
  assert.match(stale.stdout, /REVISIT keep-split-view/)
})

test('hook.mjs post-edit surfaces high-signal warnings via --file and stdin JSON and exits 0 on unrelated files', t => {
  const root = mkdtempSync(join(tmpdir(), 'dl-hook-edit-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'src'), { recursive: true })
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'hook-edit-app', version: '1.0.0' }))
  writeFileSync(
    join(root, 'src/ReviewPanel.tsx'),
    `import { useState } from 'react'
export function ReviewPanel() {
  const [filter, setFilter] = useState('')
  const handleClose = () => { setFilter('') }
  return <button onClick={handleClose}>{filter}</button>
}`
  )
  writeFileSync(join(root, 'src/styles.css'), '.panel:focus { outline: none; }\n')

  const viaFlag = spawnSync(
    process.execPath,
    [hookScript, 'post-edit', '--root', root, '--file', 'src/ReviewPanel.tsx'],
    { encoding: 'utf8' }
  )
  assert.equal(viaFlag.status, 0)
  assert.match(viaFlag.stdout, /filter-reset-on-close/)

  const viaStdin = spawnSync(process.execPath, [hookScript, 'post-edit', '--root', root], {
    encoding: 'utf8',
    input: JSON.stringify({ tool_input: { file_path: join(root, 'src/styles.css') } })
  })
  assert.equal(viaStdin.status, 0)
  assert.match(viaStdin.stdout, /design\.focus/)

  const ignored = spawnSync(process.execPath, [hookScript, 'post-edit', '--root', root, '--file', 'package.json'], {
    encoding: 'utf8'
  })
  assert.equal(ignored.status, 0)
  assert.equal(ignored.stdout.trim(), '')
})


function editPayload(root, file) {
  return JSON.stringify({ hook_event_name: 'PostToolUse', tool_input: { file_path: join(root, file) } })
}

function hookProject(t) {
  const root = mkdtempSync(join(tmpdir(), 'dl-hook-report-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'src'), { recursive: true })
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'hook-report-app', version: '1.0.0' }))
  writeFileSync(join(root, 'src/App.tsx'), 'export const App = () => <p>Hello</p>\n')
  return root
}

test('hook.mjs post-edit answers Claude Code with additionalContext because plain PostToolUse stdout is dropped', t => {
  const root = hookProject(t)
  writeFileSync(join(root, 'src/styles.css'), '.panel:focus { outline: none; }\n')
  const res = spawnSync(process.execPath, [hookScript, 'post-edit', '--root', root], {
    encoding: 'utf8',
    input: editPayload(root, 'src/styles.css')
  })
  assert.equal(res.status, 0)
  const { hookSpecificOutput } = JSON.parse(res.stdout)
  assert.equal(hookSpecificOutput.hookEventName, 'PostToolUse')
  assert.match(hookSpecificOutput.additionalContext, /design\.focus/)
})

test('hook.mjs post-edit is silent only when both checks ran', t => {
  const root = hookProject(t)
  const run = env => spawnSync(process.execPath, [hookScript, 'post-edit', '--root', root], {
    encoding: 'utf8',
    input: editPayload(root, 'src/App.tsx'),
    env: { ...process.env, ...env }
  })

  const clean = run({})
  assert.equal(clean.status, 0)
  assert.equal(clean.stdout, '')

  const slow = run({ DESIGN_LOOP_HOOK_TIMEOUT_MS: '1' })
  assert.equal(slow.status, 0)
  const slowText = JSON.parse(slow.stdout).hookSpecificOutput.additionalContext
  assert.match(slowText, /src\/App\.tsx was not fully checked/)
  assert.match(slowText, /peer check timed out/)
  assert.match(slowText, /design check timed out/)

  mkdirSync(join(root, '.design-loop'))
  writeFileSync(join(root, '.design-loop/config.toml'), 'not = = toml\n')
  const broken = run({})
  assert.equal(broken.status, 0)
  assert.match(
    JSON.parse(broken.stdout).hookSpecificOutput.additionalContext,
    /design check Malformed \.design-loop\/config\.toml/
  )
})
