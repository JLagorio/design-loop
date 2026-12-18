import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vm from 'node:vm'
import { buildTrial } from '../../packages/partner/trial.ts'

function setupProject(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'dl-trial-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'src'), { recursive: true })
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'trial-app', version: '1.0.0' }))
  writeFileSync(
    join(root, 'src/tokens.css'),
    ':root {\n  --dl-accent: #0f766e;\n  --brand-surface: #ffffff;\n}\n'
  )
  return root
}

test('buildTrial builds a 4-layout CSP-protected HTML trial, Storybook playground, and preserves state across layout switches', t => {
  const root = setupProject(t)
  const preview = buildTrial(root, { write: false })
  assert.equal(preview.ok, true)
  assert.equal(preview.written, false)
  assert.deepEqual(preview.layouts, ['grid', 'split', 'focus', 'document'])
  assert.equal(preview.activeId, 'rev-19')
  assert.ok(preview.tokensApplied >= 1)

  const built = buildTrial(root, { write: true, storybook: 'src/stories' })
  assert.equal(built.written, true)
  assert.equal(built.storybookWritten, true)
  assert.ok(built.storybookPath && existsSync(join(root, built.storybookPath)))

  const html = readFileSync(join(root, built.report), 'utf8')
  const story = readFileSync(join(root, built.storybookPath!), 'utf8')
  assert.match(story, /PreservesStateAcrossLayouts/)
  assert.match(story, /play:/)

  // Verify strict offline CSP with exact matching style & script SHA-256 hashes
  const styleMatch = html.match(/<style>([\s\S]*?)<\/style>/)
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/)
  assert.ok(styleMatch && scriptMatch)
  const styleHash = createHash('sha256').update(styleMatch[1], 'utf8').digest('base64')
  const scriptHash = createHash('sha256').update(scriptMatch[1], 'utf8').digest('base64')
  assert.ok(html.includes(`style-src 'sha256-${styleHash}'`))
  assert.ok(html.includes(`script-src 'sha256-${scriptHash}'`))
  assert.ok(html.includes('--dl-accent: #0f766e;'))
  assert.match(html, /Q3-Payroll-Access-Export-v2\.csv/)
  assert.match(html, /Q3-Payroll-Access-Export-v2-final\.csv/)

  // Execute the trial's inline script inside a lightweight DOM VM harness to prove shared state survives mid-review layout switches
  const elements = new Map<string, { innerHTML: string; textContent: string; className: string; value: string }>(
    ['dl-tabs', 'dl-filter', 'view-shift', 'dl-alerts', 'dl-canvas'].map(id => [
      id,
      { innerHTML: '', textContent: '', className: '', value: '' }
    ])
  )
  const windowObj: Record<string, any> = {}
  const documentObj = {
    getElementById: (id: string) => elements.get(id) ?? { innerHTML: '', textContent: '', className: '', value: '' },
    addEventListener: () => {}
  }
  vm.runInNewContext(scriptMatch[1], { window: windowObj, document: documentObj })
  const api = windowObj.__DL_TRIAL__
  assert.ok(api)
  assert.equal(api.getState().layout, 'split')
  assert.equal(api.getState().activeId, 'rev-19')
  assert.equal(api.getState().filter, 'Needs sign-off')

  // Mutate draft + decision on active item #19, then switch split -> focus -> grid -> document
  api.setDraft('rev-19', 'Check export timestamp before signoff')
  api.decide('rev-19', 'flagged')
  api.setLayout('focus')
  assert.equal(api.getState().layout, 'focus')
  assert.equal(api.getState().activeId, 'rev-19')
  assert.equal(api.getState().filter, 'Needs sign-off')
  assert.equal(api.getState().drafts['rev-19'], 'Check export timestamp before signoff')
  assert.equal(api.getState().decisions['rev-19'], 'flagged')
  assert.match(elements.get('view-shift')!.textContent, /One Decision at a Time/)
  assert.match(elements.get('view-shift')!.textContent, /Disappeared:/)
  assert.match(elements.get('dl-canvas')!.innerHTML, /data-layout-view="focus"/)

  api.setLayout('grid')
  assert.equal(api.getState().activeId, 'rev-19')
  assert.equal(api.getState().drafts['rev-19'], 'Check export timestamp before signoff')
  assert.match(elements.get('dl-canvas')!.innerHTML, /data-layout-view="grid"/)

  api.setLayout('document')
  assert.equal(api.getState().activeId, 'rev-19')
  assert.equal(api.getState().decisions['rev-19'], 'flagged')
  assert.match(elements.get('dl-canvas')!.innerHTML, /data-layout-view="document"/)
})

test('buildTrial escapes hostile markup in custom --input specs', t => {
  const root = setupProject(t)
  writeFileSync(
    join(root, 'custom.json'),
    JSON.stringify({
      slug: 'xss-check',
      title: '<script>alert(1)</script>',
      items: [
        { id: 'a', position: 1, title: '<img src=x onerror=alert(1)>', evidenceFile: 'a.csv', evidenceStatus: 'present' },
        { id: 'b', position: 2, title: 'Safe item', evidenceFile: 'b.csv', evidenceStatus: 'missing' }
      ]
    })
  )
  const result = buildTrial(root, { input: 'custom.json', write: true })
  const html = readFileSync(join(root, result.report), 'utf8')
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/)
  assert.doesNotMatch(html, /<img src=x/)
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
})

