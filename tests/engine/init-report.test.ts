import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { renderBaseline } from '../../packages/init/report.js'
import type { Baseline } from '../../packages/init/types.js'

function fixture(): Baseline {
  return {
    version: 1, engine: '0.4.0', digest: 'd'.repeat(64), sourceDigest: 'a'.repeat(64),
    counts: { files: 164, components: 31, stories: 22, tokens: 54, findings: 2, nodes: 166, edges: 245 },
    stats: {
      profile: { packages: 4, backendFiles: 8, linkedComponents: 16, unlinkedComponents: 15, sourceStories: 22, indexedStories: 20 },
      components: { sharedControls: 6, styledNativeControls: 12, reuseCandidates: 1, competingControls: 1, repeatedPatterns: 0 },
      styles: { importantDeclarations: 3, overrideCandidates: 0, arbitraryUtilities: 12, oneOffClusters: 0, repeatedInlineGroups: 2 },
      architecture: { cycles: 0, boundaryCrossings: 0, mixedComponents: 0, sharedWithIO: 0, featureFanout: 0 }
    },
    stack: ['React', 'Tailwind CSS', 'Vite'], appRoots: ['app/web'], backend: { Rust: 8 },
    storybook: {
      state: 'configured', configFiles: ['.storybook/main.ts'], storyFiles: ['Tag.stories.tsx'],
      unlinkedComponents: ['src/Bank.tsx#Bank'], sourceWithoutIndex: ['src/Tag.stories.tsx'],
      freshness: 'unknown', verification: 'not-run'
    },
    stages: [
      { name: 'Discovery', state: 'complete', detail: 'Found four packages.' },
      { name: 'Storybook', state: 'partial', detail: 'Two stories missing from the index.' },
      { name: 'Independent review', state: 'pending', detail: 'Review the evidence with a second agent.' }
    ],
    findings: [
      { category: 'components', rule: 'components.competing-control', severity: 'warning', confidence: 'medium',
        file: 'src/Cart.tsx', line: 23, message: 'A local component rebuilds a styled native control alongside a shared Button candidate.',
        action: 'Compare focus and disabled states with the shared Button before switching.',
        related: [{ file: 'src/ui/Button.tsx', line: 12 }] },
      { category: 'styles', rule: 'style.important', severity: 'info', confidence: 'high',
        file: 'src/Checkout.css', line: 7, message: 'A local style forces the padding of the shared button.',
        action: 'Check whether a shared variant already covers this size.' }
    ],
    limits: ['Dynamic imports were skipped.'], next: 'Open the checkout page and compare the local button with its shared counterpart.'
  }
}

test('baseline preserves ranked evidence, limitations and next steps without scripts', () => {
  const data = fixture()
  const html = renderBaseline(data)
  assert.equal(renderBaseline(data), html)
  assert.ok(html.indexOf('src/Cart.tsx:23') < html.indexOf('src/Checkout.css:7'))
  for (const s of [data.digest, data.sourceDigest, data.limits[0], data.next, data.findings[0].action,
    'src/ui/Button.tsx:12', 'Tailwind CSS', 'src/Bank.tsx#Bank', 'src/Tag.stories.tsx', 'Independent review pending',
    'Index freshness unknown', 'No stories rendered or verified', 'Found four packages.', 'Shared controls']) {
    assert.ok(html.includes(s), s)
  }
  assert.match(html, /default-src 'none'/)
  assert.doesNotMatch(html, /unsafe-inline|<link|<img|\ssrc=|\shref="[^#]/)
  for (const tag of ['script', 'style']) {
    const block = html.split('<' + tag + '>')[1].split('</' + tag + '>')[0]
    assert.ok(html.includes("'sha256-" + createHash('sha256').update(block).digest('base64') + "'"))
  }
})

test('baseline treats project fields as inert text and isolates styles and scripts', () => {
  const payload = '</script></style><img src=x onerror="alert(1)">&'
  const input = JSON.parse(JSON.stringify(fixture(), (_, value) => typeof value === 'string' ? payload : value))
  const html = renderBaseline(input)
  assert.doesNotMatch(html, /<img|<\/script><\/style>/)
  assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;&amp;/)
  for (const tag of ['script', 'style']) {
    const extract = (source: string) => source.split('<' + tag + '>')[1].split('</' + tag + '>')[0]
    assert.equal(extract(html), extract(renderBaseline(fixture())))
  }
})

test('baseline discloses display caps and avoids a clean bill of health on empty input', () => {
  const data = fixture()
  data.findings = Array(301).fill(data.findings[0])
  data.counts.findings = 301
  const capped = renderBaseline(data)
  assert.match(capped, /first 300 of 301/)
  assert.equal(capped.match(/<article>/g)?.length, 300)
  data.findings = []
  data.counts.findings = 0
  const empty = renderBaseline(data)
  assert.match(empty, /No static findings/)
  assert.doesNotMatch(empty, /id="controls"/)
})

const browser = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, process.env.CHROMIUM_PATH, chromium.executablePath()]
  .find(path => path && existsSync(path))

test('offline filters combine, reset and preserve all results in print on a phone', { skip: !browser }, async t => {
  const instance = await chromium.launch({ executablePath: browser })
  t.after(() => instance.close())
  const page = await instance.newPage({ viewport: { width: 360, height: 740 }, offline: true })
  const errors: string[] = []
  page.on('pageerror', err => errors.push(err.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  page.on('request', req => errors.push(req.url()))
  page.setDefaultTimeout(3000)
  const data = fixture()
  data.findings[0].file = 'src/' + 'x'.repeat(500) + '.tsx'
  await page.setContent(renderBaseline(data))
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  const rows = page.locator('article:visible')
  assert.equal(await rows.count(), 2)
  await page.getByRole('button', { name: /Components/ }).click()
  assert.equal(await rows.count(), 1)
  await page.getByRole('searchbox').fill('BUTTON.TSX:12')
  assert.equal(await rows.count(), 1)
  await page.getByRole('combobox').selectOption('High')
  assert.equal(await rows.count(), 0)
  assert.equal(await page.getByRole('status').innerText(), '0 of 2 shown')
  await page.emulateMedia({ media: 'print' })
  assert.equal(await rows.count(), 2)
  await page.emulateMedia({ media: 'screen' })
  await page.getByRole('button', { name: 'Reset' }).click()
  assert.equal(await rows.count(), 2)
  assert.deepEqual(errors, [])

  const staticPage = await instance.newPage({ javaScriptEnabled: false, offline: true })
  await staticPage.setContent(renderBaseline(data))
  assert.equal(await staticPage.locator('article:visible').count(), 2)
  assert.equal(await staticPage.locator('#controls').isVisible(), false)
  assert.ok((await staticPage.locator('main').innerText()).includes(data.findings[0].action))
})

function broad(): Baseline {
  const data = fixture()
  const [button, style] = data.findings
  data.findings = [
    ...Array.from({length:301}, (_,i) => ({...button,area:'src/cart',line:i+1})),
    {...style,area:'src/checkout'},
    {...style,area:'src/settings',file:'src/settings/Alerts.css'},
    {...button,area:'src/profile',file:'src/profile/Button.tsx'}
  ]
  data.counts.findings = data.findings.length
  data.areas = ['src/cart','src/checkout','src/profile','src/settings','src/help'].map(id => {
    const issues = data.findings.filter(row => row.area === id)
    return {id,files:8,uiFiles:4,components:3,routes:1,findings:issues.length,leading:issues.slice(0,1),representatives:[],reviewFiles:[]}
  })
  const counts = {
    eligibleFiles:290,scannedFiles:164,skippedFiles:126,eligibleBytes:21000000,scannedBytes:16000000,skippedBytes:5000000
  }
  data.coverageDetail = {
    ...counts,maxFiles:6000,maxBytes:16*1024*1024,enumerationComplete:false,
    areas:[{...counts,area:'src/ui',excludedEntries:1}],skippedSamples:[{file:'src/ui/Slider.tsx',reason:'File limit'}],
    excluded:{ignored:1,nested:1,generated:3,hidden:0,sensitive:0,links:0,unsupported:12},exclusionSamples:[]
  }
  return data
}

test('report shows scope gaps and preserves area signals beyond the no-script display limit', () => {
  const data = broad()
  const html = renderBaseline(data)
  assert.ok(html.indexOf('Partial source coverage') < html.indexOf('Findings by priority'))
  assert.match(html,/164 of at least 290 eligible files scanned/)
  assert.match(html,/Zero reuse or override findings cannot rule out/)
  assert.match(html,/src\/ui · 164 of 290 scanned · 126 skipped/)
  assert.match(html,/Application areas/)
  assert.match(html,/src\/settings/)
  assert.match(html,/src\/help/)
  assert.match(html,/first 300 of 304/)
  assert.equal(html.match(/<article hidden>/g)?.length,4)
  assert.equal(renderBaseline(data),html)
  const unsafe = '</code><img src=x onerror=evil()>'
  data.areas![0].id = unsafe
  data.findings[0].area = unsafe
  data.coverageDetail!.areas[0].area = unsafe
  data.coverageDetail!.skippedSamples[0].reason = unsafe
  const result = renderBaseline(data)
  assert.ok(result.includes('&lt;img src=x onerror=evil()&gt;'))
  assert.doesNotMatch(result,/<img|<script[^>]+>/)
})

test('broad dashboard filters the full inventory across application areas and pages', {skip:!browser}, async t => {
  const instance = await chromium.launch({executablePath:browser})
  t.after(() => instance.close())
  const page = await instance.newPage({viewport:{width:320,height:750},offline:true})
  const errors:string[] = []
  page.on('pageerror', err => errors.push(err.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  page.on('request', req => errors.push(req.url()))
  page.setDefaultTimeout(3500)
  const data = broad()
  const long = 'src/' + 'm'.repeat(300)
  data.areas![0].id = long
  for (const row of data.findings) if (row.area === 'src/cart') row.area = long
  await page.setContent(renderBaseline(data))
  const visible = page.locator('article:visible')
  const filter = page.getByRole('combobox',{name:'Application area'})
  const status = page.getByRole('status')
  assert.equal(await status.innerText(),'1–300 of 304 shown')
  assert.equal(await visible.count(),300)
  await page.getByRole('button',{name:'Next',exact:true}).click()
  assert.equal(await visible.count(),4)
  assert.equal(await status.innerText(),'301–304 of 304 shown')
  await page.getByRole('button',{name:'Previous'}).click()
  assert.equal(await visible.count(),300)
  await page.getByRole('searchbox').fill('alerts')
  assert.equal(await visible.count(),1)
  await page.locator('.spread li').filter({hasText:'src/checkout'}).getByRole('button').click()
  assert.equal(await page.getByRole('searchbox').inputValue(),'')
  assert.equal(await visible.count(),1)
  assert.ok((await visible.innerText()).includes('src/Checkout.css:7'))
  assert.match(await page.locator('#action').innerText(),/Checkout.css:7/)
  await filter.selectOption({label:'src/settings'})
  assert.equal(await visible.count(),1)
  assert.ok((await visible.innerText()).includes('Alerts.css'))
  await page.getByRole('button',{name:/Components/}).click()
  assert.equal(await visible.count(),0)
  await page.getByRole('button',{name:'Reset'}).click()
  assert.equal(await visible.count(),300)
  await page.getByText('Scan budgets and exclusions').click()
  await page.getByText(/Show more areas/).click()
  for (const width of [320,375,768,1080,1440]) {
    await page.setViewportSize({width,height:750})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),String(width))
  }
  await page.emulateMedia({media:'print'})
  assert.equal(await visible.count(),304)
  assert.deepEqual(errors,[])
})
