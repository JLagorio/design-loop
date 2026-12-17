import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import type { Snapshot } from '../../packages/core/index.js'
import { render } from '../../packages/store/report.js'

function fixture(): Snapshot {
  return {
    version: 1, engine: '0.3.0', sourceDigest: 'a'.repeat(64),
    stats: { files: 4, css: 1, jsx: 2, skipped: 1 },
    counts: { files: 4, components: 1, stories: 1, nodes: 2, edges: 1, tokens: 2, findings: 2, blockers: 1 },
    gate: { ok: false, failOn: 'error', reasons: ['One blocking issue'] },
    limits: ['Skipped a template'],
    findings: [
      { rule: 'design.focus', message: 'Check focus', severity: 'warning', file: 'src/ui.css', line: 7 },
      { rule: 'design.contrast', message: 'Check contrast', severity: 'error', file: 'src/ui.css', line: 2 }
    ],
    tokens: [
      { file: 'src/ui.css', line: 1, name: '--ink', value: '#111', uses: 2 },
      { file: 'src/ui.css', line: 3, name: '--hero', value: null, uses: 0 }
    ],
    nodes: [
      { id: 'Panel', kind: 'component', file: 'src/Panel.tsx', label: 'Panel', line: 1 },
      { id: 'Open', kind: 'story', file: 'src/Panel.stories.tsx', label: 'Open', line: 12 }
    ],
    edges: [{ from: 'Open', to: 'Panel', kind: 'renders' }],
    scales: { color: [], spacing: [], radius: [], fontSize: [] }
  }
}

const date = '2026-02-01T10:30:00.000Z'

test('the offline report preserves scan evidence, works without JavaScript and pins inline resources', () => {
  const data = fixture()
  const html = render(data, 8, date)
  assert.equal(html, render(data, 8, date))
  for (const value of [date, data.sourceDigest, 'One blocking issue', 'Skipped a template',
    'design.focus', 'Panel.stories.tsx', 'renders', '--hero', 'Static evidence only']) {
    assert.ok(html.includes(value), value)
  }
  assert.ok(html.indexOf('Check contrast') < html.indexOf('Check focus'))
  assert.equal(data.findings[0].rule, 'design.focus')
  assert.match(html, /default-src 'none'/)
  assert.doesNotMatch(html, /unsafe-inline|<link|<img|\ssrc=|\shref=/)
  for (const tag of ['script', 'style']) {
    const block = html.split('<' + tag + '>')[1].split('</' + tag + '>')[0]
    const hash = createHash('sha256').update(block).digest('base64')
    assert.ok(html.includes("'" + 'sha256-' + hash + "'"))
  }
})

test('all project fields including metadata and token values are rendered as inert text', () => {
  const payload = `</style></script><img src=x onerror="alert('echo')">&`
  const data = JSON.parse(JSON.stringify(fixture(), (_, v) => typeof v === 'string' ? payload : v))
  const html = render(data, 1, payload)
  assert.doesNotMatch(html, /<img|<\/style><\/script>/)
  assert.match(html, /&lt;img src=x onerror=&quot;alert\(&#39;echo&#39;\)&quot;&gt;&amp;/)
  assert.equal(html.match(/<script>/g)?.length, 1)
  assert.equal(html.match(/<style>/g)?.length, 1)
})

test('row caps, long text and empty states are explicit', () => {
  const data = fixture()
  data.gate = { ok: true, failOn: 'warning', reasons: [] }
  data.limits = []
  data.findings = []
  data.counts.findings = data.counts.blockers = 0
  data.nodes = Array.from({ length: 301 }, (_, n) => ({ ...data.nodes[0], id: 'identifier-' + n }))
  data.counts.nodes = data.nodes.length
  data.tokens[0].value = 'X'.repeat(2000) + 'END'
  const html = render(data, 1, date)
  assert.match(html, /Static gate passed/)
  assert.match(html, /No findings/)
  assert.match(html, /first 300 of 301/)
  assert.match(html, /identifier-299/)
  assert.doesNotMatch(html, /identifier-300|XEND/)
})

const browser = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, process.env.CHROMIUM_PATH, chromium.executablePath()]
  .find(path => path && existsSync(path))

test('offline controls filter findings, graph and tokens on a narrow screen', { skip: !browser }, async t => {
  const instance = await chromium.launch({ executablePath: browser })
  t.after(() => instance.close())
  const page = await instance.newPage({ viewport: { width: 375, height: 740 }, offline: true })
  const errors: string[] = []
  page.on('pageerror', err => errors.push(err.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  page.setDefaultTimeout(3000)
  await page.setContent(render(fixture(), 42, date))
  const rows = page.locator('tbody tr:visible')
  assert.equal(await rows.count(), 2)
  await page.getByRole('combobox').selectOption({ label: 'error' })
  assert.equal(await rows.count(), 1)
  await page.getByRole('searchbox').fill('FOCUS')
  assert.equal(await rows.count(), 0)
  await page.getByRole('button', { name: 'Reset' }).click()
  assert.equal(await rows.count(), 2)
  for (const [name, text] of [['Graph nodes', 'STORIES'], ['Graph edges', 'RENDER'], ['Tokens', 'INK']]) {
    await page.getByRole('button', { name: new RegExp(name) }).click()
    await page.getByRole('searchbox').fill(text)
    assert.equal(await rows.count(), 1)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  assert.deepEqual(errors, [])
})
