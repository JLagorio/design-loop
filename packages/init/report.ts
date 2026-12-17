import { createHash } from 'node:crypto'
import type { Baseline } from './types.js'

const maxRows = 300
const headings = new Map([
  ['competing-control', 'Competing control implementations'],
  ['shared-control-bypass', 'Potential shared control bypass'],
  ['repeated-control', 'Repeated native control styling'],
  ['repeated-jsx', 'Repeated JSX structure'],
  ['important', 'Multiple !important declarations'],
  ['override', 'Shared class override'],
  ['one-off', 'One-off design values'],
  ['inline-repeat', 'Repeated inline styling'],
  ['arbitrary', 'Arbitrary utility values'],
  ['component-override', 'Local styles on a shared component'],
  ['shared-import', 'Shared UI depends on feature code'],
  ['feature-fanout', 'Cross-feature imports'],
  ['shared-io', 'Direct I/O in shared UI'],
  ['mixed-component', 'View, state and I/O in one component'],
  ['cycle', 'Circular imports'],
  ['clickable', 'Check keyboard access'],
  ['tab-order', 'Custom tab order'],
  ['heading-order', 'Check heading hierarchy'],
  ['focus', 'Focus indicator removed'],
  ['contrast', 'Check text contrast'],
  ['duplicate-style', 'Duplicate style declarations'],
  ['raw-color', 'Color matches a token']
])
const textLength = 768

// Keep paths and labels in escaped text nodes. Only internal numeric IDs enter
// attributes. Scripts read plain text and never interpret it as instructions.
function text(value: string | number) {
  const raw = String(value)
  const clipped = raw.length <= textLength ? raw : raw.slice(0, textLength).replace(/[\ud800-\udbff]$/, '') + '…'
  return clipped.replace(/[\x00-\x1f\x7f\u202A-\u202E\u2066-\u2069]/g, '�')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

const hash = (content: string) => "'sha256-" + createHash('sha256').update(content).digest('base64') + "'"

const script = `
const controls = document.getElementById('controls')
if (controls) {
  const buttons = Array.from(controls.querySelectorAll('[aria-pressed]'))
  const input = controls.querySelector('input')
  const confidence = controls.querySelector('#confidence')
  const scope = controls.querySelector('#application')
  const nextStep = document.getElementById('action')
  const initialStep = nextStep.textContent
  const pager = document.getElementById('pager')
  const previous = document.getElementById('previous')
  const next = document.getElementById('next')
  const size = ${maxRows}
  const rows = Array.from(document.querySelectorAll('#findings article'), el => ({
    el, category: el.querySelector('.area').textContent, confidence: el.querySelector('.confidence').textContent,
    area: el.querySelector('.surface')?.dataset.scope, terms: el.textContent.toLowerCase()
  }))
  let active = buttons[0]
  let offset = 0
  function apply(start = 0) {
    offset = start
    const search = input.value.trim().toLowerCase()
    const area = scope?.value || ''
    const category = active === buttons[0] ? '' : active.firstChild.textContent
    const totals = new Map()
    let inScope = 0, matched = 0, first
    for (const row of rows) {
      const included = !area || row.area === area
      if (included) {
        totals.set(row.category, (totals.get(row.category) || 0) + 1)
        inScope++
      }
      const match = included && (!category || row.category === category) &&
        (!confidence.value || row.confidence === confidence.value) && row.terms.includes(search)
      const visible = match && matched >= offset && matched < offset + size
      if (row.el.hidden === visible) row.el.hidden = !visible
      if (match) matched++
      if (visible && !first) first = row.el
    }
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(active === button))
      const count = button === buttons[0] ? inScope : totals.get(button.firstChild.textContent) || 0
      button.querySelector('span').textContent = ' ' + count
    }
    const range = matched > size ? (offset + 1) + '–' + Math.min(offset + size, matched) + ' of ' + matched : matched + ' of ' + inScope
    document.getElementById('result').textContent = range + ' shown'
    document.getElementById('empty').hidden = matched !== 0
    pager.hidden = matched <= size
    previous.disabled = offset === 0
    next.disabled = offset + size >= matched
    if (!area && !category && !search && !confidence.value && !offset) nextStep.textContent = initialStep
    else nextStep.textContent = first
      ? first.querySelector('.location').textContent + ' · ' + first.querySelector('.advice').textContent
      : 'Inspect the scope limits and broaden the filters before drawing conclusions.'
  }
  function reset() {
    active = buttons[0]
    if (scope) scope.selectedIndex = 0
    input.value = confidence.value = ''
  }
  function focusResults() {
    document.getElementById('priority').focus()
  }
  for (const button of buttons) button.addEventListener('click', () => { active = button; apply() })
  input.addEventListener('input', () => apply())
  confidence.addEventListener('change', () => apply())
  scope?.addEventListener('change', () => apply())
  for (const button of document.querySelectorAll('.jump-area')) {
    button.hidden = false
    button.addEventListener('click', () => {
      reset()
      scope.value = button.dataset.scope
      apply()
      focusResults()
    })
  }
  document.getElementById('reset').addEventListener('click', () => { reset(); apply(); input.focus() })
  previous.addEventListener('click', () => { apply(offset - size); focusResults() })
  next.addEventListener('click', () => { apply(offset + size); focusResults() })
  controls.hidden = false
  apply()
}
`

const css = `
:root{font:15px/1.5 system-ui,sans-serif;background:#f8f9fc;color:#182038;--accent:#443bc3;
  --muted:#55627b;--line:#dce1ec;--pale:#eeedff;--amber:#834500}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{max-width:1240px;margin:auto;padding:0 clamp(16px,4vw,52px);overflow-wrap:anywhere}
body,button,select,input{font-variant-numeric:tabular-nums}
h1,h2,h3,p,ul,dl,dd,ol{margin:0}
ul{padding-left:1.25em}
li+li{margin-top:.4em}
h1{font-size:clamp(32px,4.5vw,48px);letter-spacing:-.05em;line-height:1.14}
h2{font-size:19px;letter-spacing:-.03em;line-height:1.35}
h3{font-size:17px;line-height:1.4;letter-spacing:-.018em;margin:9px 0 5px}
strong,h1,h2,h3{font-weight:660}
small,.note,footer,header,.tags,.filters,dt{font-size:13px;color:var(--muted)}
code,.num{font:13px/1.5 ui-monospace,'SFMono-Regular',Consolas,monospace}
a{color:var(--accent);text-underline-offset:3px}
a:hover{text-decoration-thickness:2px}
header,.brand,.top,.tags,.filters,.areas,footer{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
header,.top,footer{justify-content:space-between}
header{padding:17px 0;border-bottom:1px solid var(--line)}
.brand{font-size:17px;font-weight:700;color:#182038;letter-spacing:-.04em}
.mark{height:24px;width:24px;border-radius:50%;border:6px solid var(--accent);border-right-color:#a9a2fc;transform:rotate(-30deg)}
.brand small{font:12px/1.4 ui-monospace,monospace;letter-spacing:0}
.top{margin:32px 0 10px}
.state{display:inline-flex;align-items:center;gap:8px;font-size:13px;font-weight:620;background:#fff0d3;color:var(--amber);padding:6px 12px;border-radius:18px}
.state:before{content:"";width:7px;height:7px;background:#b05d00;border-radius:50%}
.lede{color:var(--muted);max-width:75ch}
.metrics{margin:22px 0 28px;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));background:white;
  border:1px solid var(--line);border-radius:14px;padding:16px 0}
.metrics div{display:flex;flex-direction:column-reverse;align-items:flex-start;padding:0 clamp(12px,2vw,25px)}
.metrics div+div{border-left:1px solid var(--line)}
.metrics dd{font-size:29px;line-height:1.2;font-weight:650;letter-spacing:-.04em;margin-bottom:4px}
.metrics div:first-child dd{color:var(--accent)}
.coverage{margin:18px 0 0;font-size:14px;color:#3c4a65}
.coverage p{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 14px}
.coverage p+p{margin-top:5px}
.partial{padding:14px 18px;border-radius:10px;background:#fff3db;color:#683d09;border:1px solid #efd6a1}
.partial summary{color:#704009}
.coverage ul{margin:7px 0 0}
.coverage details p{margin-top:7px}
.coverage+dl{margin-top:16px;margin-bottom:22px}
.spread{margin-bottom:24px}
.spread h2{display:inline}
.spread h2 span{font-size:14px;color:var(--muted);margin-left:4px}
.spread ul{list-style:none;padding:0}
.spread>ul{margin-top:12px;border-top:1px solid var(--line)}
.spread li{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.6fr) minmax(66px,auto);
  align-items:center;gap:6px 16px;padding:9px 0;font-size:14px;border-bottom:1px solid var(--line);margin:0}
.spread code{color:#27375c;font-weight:620}
.spread small{display:block}
.spread button{color:var(--accent);padding:6px 12px}
.spread p{font-size:13px;color:#384765}
.spread p strong{display:inline-block;min-width:85px;margin-right:6px}
.surface{color:var(--muted)}
#priority{scroll-margin-top:16px}
#pager{display:flex;gap:8px;align-items:center}
#pager button:disabled{opacity:.55;cursor:default}
.layout{display:grid;grid-template-columns:minmax(0,2.15fr) minmax(288px,1fr);gap:clamp(24px,3.4vw,44px)}
aside{font-size:14px}
aside section{padding:20px 0;border-top:1px solid var(--line)}
aside section>h2{font-size:16px;margin-bottom:12px}
aside p+dl,aside p+p,aside p+ul,aside dl+p,aside ul+p,aside dl+details{margin-top:9px}
aside dl div,.steps li{display:flex;align-items:baseline;justify-content:space-between;gap:14px;padding:4px 0}
aside dd,.steps span{font-weight:600;text-align:right}
.steps{padding:0}
.steps li{margin:0;font-size:13px}
.steps details{margin:0}
.next{background:var(--pale);padding:18px 20px;border-radius:12px;border:0;margin-bottom:20px}
.next h2{color:var(--accent);margin-bottom:7px}
.areas{margin:14px 0 10px;gap:4px}
button,select,input{font:inherit;font-size:13px;color:inherit;min-height:40px;background:white;
  border-radius:8px;border:1px solid #c2cadb;padding:8px 11px;min-width:0}
button,select,summary{cursor:pointer}
button{font-weight:610}
button:hover,.areas button:hover{background:#e9ecf8}
.areas button{background:transparent;border:0;color:var(--muted);padding:8px 10px}
.areas button[aria-pressed=true]{background:var(--accent);color:white}
.areas span{margin-left:7px;font-size:12px}
.filters{gap:8px;margin-bottom:14px}
.filters input{flex:1 1 180px}
.filters select{max-width:100%}
#application{max-width:min(100%,190px);text-overflow:ellipsis}
.filters button{color:#2c344c}
.filters #result{margin-left:4px}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
#findings{margin-top:12px;border-radius:14px;background:white;border:1px solid var(--line)}
article{padding:20px 22px}
article+article{border-top:1px solid var(--line)}
article p{color:#414e66;font-size:14px;line-height:1.55}
article .action{color:#182038;margin:10px 0 0}
.action strong{color:var(--accent);margin-right:6px}
.tags{gap:9px;font-size:12px}
.tags .area{font-weight:650;color:#334362}
.tags .num{color:var(--muted);margin-right:2px}
.tag{padding:2px 7px;border-radius:5px;color:#475379;background:#edf0f9;font-weight:640}
.warning{color:var(--amber);background:#fff0d3}
.error{background:#ffe5e6;color:#952830}
.location{margin-top:12px;color:#37486b}
details{margin-top:8px;font-size:13px}
summary{font-weight:560;color:var(--accent)}
details ul{margin-top:8px}
.empty{padding:24px;font-size:14px;color:var(--muted)}
.note{margin:7px 0}
footer{padding:20px 0 36px;margin-top:24px;border-top:1px solid var(--line)}
footer code{font-size:12px}
@media(max-width:900px){
  .layout{grid-template-columns:minmax(0,1fr)}
  aside{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:22px;align-items:start}
  .next{grid-column:1/-1}
}
@media(max-width:620px){
  .top{margin-top:24px}
  aside{display:block}
  .metrics{grid-template-columns:repeat(3,minmax(0,1fr));row-gap:18px;margin:18px 0 20px}
  .metrics dd{font-size:23px}.metrics dt{font-size:12px}.metrics div:nth-child(4){border:0}
  article{padding:16px}
  .filters input{flex-basis:100%}
  #application{max-width:100%;width:100%}
  .spread li{grid-template-columns:minmax(0,1fr) auto}
  .spread li p{grid-column:1/-1}
  .spread button{grid-column:2;grid-row:1}
  .areas button{padding:7px 8px}
  button,select,input{min-height:44px}
  .filters #result{margin-left:auto}
}
@media print{
  body{padding:0;background:white}
  #controls,#empty,.jump,.jump-area{display:none!important}
  .layout,aside,article[hidden]{display:block!important}
  article,.next,aside section{break-inside:avoid}
  details::details-content{content-visibility:visible}
}
`

const title = (s: string) => text(s.charAt(0).toUpperCase() + s.slice(1))
const locations = (site: {file: string, line: number}) => site.file + ':' + site.line
const inventory = (rows: Array<[string, number | string | undefined]>, metrics = false) =>
  (metrics ? '<dl class="metrics">' : '<dl>') +
  rows.map(([key, value]) => '<div><dt>' + text(key) + '</dt><dd>' + text(value ?? '—') + '</dd></div>').join('') + '</dl>'

function list(label: string, values: string[], cap = 50) {
  if (!values.length) return ''
  return `<details><summary>${text(label)} (${values.length})</summary>
    <ul>${values.slice(0, cap).map(value => '<li><code>' + text(value) + '</code></li>').join('')}</ul>
    ${values.length > cap ? '<p class="note">Showing the first ' + cap + ' entries.</p>' : ''}</details>`
}

function issueName(item: Baseline['findings'][number]) {
  const key = item.rule.split('.').pop()!
  return title(headings.get(key) ?? key.replaceAll('-', ' '))
}

function bytes(value: number) {
  if (value < 1024) return text(value) + ' B'
  if (value < 1024 * 1024) return (value / 1024).toFixed(1) + ' KiB'
  return (value / (1024 * 1024)).toFixed(1) + ' MiB'
}

function qty(value: number, singular: string) {
  return text(value) + ' ' + singular + (value === 1 ? '' : 's')
}

function coverage(data: Baseline) {
  const c = data.coverageDetail
  if (!c) return ''
  const partial = !c.enumerationComplete || c.skippedFiles > 0 || !c.scannedFiles
  const title = !c.scannedFiles ? 'No sources analyzed' : partial ? 'Partial source coverage' : 'Source coverage'
  const gaps = c.areas.filter(area => area.skippedFiles > 0)
    .sort((a,b) => b.skippedFiles - a.skippedFiles || b.skippedBytes - a.skippedBytes)
  const detail = gaps.map(a => a.area + ' · ' + a.scannedFiles + ' of ' + a.eligibleFiles + ' scanned · ' + a.skippedFiles + ' skipped')
  const excluded = Object.entries(c.excluded).filter(([, n]) => n > 0).map(([key,n]) => n + ' ' + key)
  return `<section aria-label="Source coverage" class="coverage${partial ? ' partial' : ''}">
    <p><strong>${title}</strong><span>${text(c.scannedFiles)} of ${c.enumerationComplete ? '' : 'at least '}${text(c.eligibleFiles)} eligible ${c.eligibleFiles === 1 ? 'file' : 'files'} scanned</span>
      <span>${bytes(c.scannedBytes)} read</span>${c.skippedFiles ? '<span>' + text(c.skippedFiles) + ' skipped</span>' : ''}</p>
    ${!c.enumerationComplete ? '<p>Discovery stopped early. The total number of eligible files is unknown.</p>' : ''}
    ${partial ? '<p>Zero reuse or override findings cannot rule out issues in unscanned code.</p>' : ''}
    ${detail.length ? '<p>Largest gaps ' + detail.slice(0, 3).map((value) => '<code>' + text(value) + '</code>').join('') + '</p>' : ''}
    <details><summary>Scan budgets and exclusions</summary>
      <p>Scan limits of ${text(c.maxFiles)} files and ${bytes(c.maxBytes)} per run.</p>
      ${excluded.length ? '<p>Excluded entries · ' + text(excluded.join(' · ')) + '. Skipped directories count once.</p>' : ''}
      ${list('Areas with skipped files', detail)}
      ${list('Examples of skipped files', c.skippedSamples.map(({file,reason}) => file + ' · ' + reason), 20)}
    </details>
  </section>`
}

function areaOverview(data: Baseline, indices: Map<string,number>) {
  if (!data.areas?.length) return ''
  // Follow the order of the diverse lead findings and retain zero-finding areas.
  const areas = new Map(data.areas.map(a => [a.id,a]))
  const ordered = [...indices.keys()].flatMap(id => areas.get(id) ?? [])
  const cards = ordered.slice(0, 50).map(a => {
    const signal = a.leading[0]
    const id = indices.get(a.id)!
    return `<li><div><code id="area-${id}">${text(a.id)}</code>
      <small>${qty(a.files,'file')} · ${qty(a.components,'component')} · ${qty(a.routes,'route')}</small></div>
      <p><strong>${qty(a.findings,'finding')}</strong>${signal ? issueName(signal) : 'Check the scope before drawing conclusions.'}</p>
      ${a.findings ? '<button hidden class="jump-area" id="filter-' + id + '" aria-labelledby="filter-' + id + ' area-' + id + '" data-scope="' + id + '">Filter</button>' : ''}
    </li>`
  })
  return `<section class="spread" aria-labelledby="spread">
    <h2 id="spread">Application areas <span>${ordered.length}</span></h2>
    <p>${ordered.filter(a => a.reviewFiles.length).length} of ${ordered.length} areas included in the proposed review sample.</p>
    <ul>${cards.slice(0,3).join('')}</ul>
    ${cards.length > 3 ? '<details><summary>Show more areas (' + (cards.length - 3) + ')</summary><ul>' + cards.slice(3).join('') + '</ul></details>' : ''}
    ${ordered.length > cards.length ? '<p class="note">Showing 50 areas. Use the area filter to explore every area with retained findings.</p>' : ''}
  </section>`
}

function finding(item: Baseline['findings'][number], index: number, scope?: number) {
  const tone = item.severity === 'error' ? 'error' : item.severity === 'warning' ? 'warning' : ''
  const related = (item.related ?? []).map(locations)
  return `<article${index >= maxRows ? ' hidden' : ''}>
    <div class="tags"><span class="num">#${index + 1}</span><span class="area">${title(item.category)}</span>
      <span class="tag ${tone}">${title(item.severity)}</span>
      <span><span class="confidence">${title(item.confidence)}</span> confidence</span>
      ${scope && item.area ? '<code class="surface" data-scope="' + scope + '">' + text(item.area) + '</code>' : ''}</div>
    <h3>${issueName(item)}</h3>
    <p>${text(item.message)}</p>
    <p class="action"><strong>Try next</strong> <span class="advice">${text(item.action)}</span></p>
    <p class="location"><code>${text(locations(item))}</code></p>
    <small>${text(item.rule)}</small>
    ${related.length === 1 ? '<p>Related <code>' + text(related[0]) + '</code></p>' : list('Related locations', related, 12)}
  </article>`
}

function worklist(data: Baseline, indices: Map<string,number>) {
  const rows = data.findings
  if (!rows.length) return '<div id="findings"><p class="empty">No static findings in the analyzed files. Check coverage limits and inspect the rendered UI before drawing conclusions.</p></div>'
  const areas = ['all', 'components', 'styles', 'architecture', 'design', 'discovery']
  const chips = areas.map((area, i) => {
    const count = i === 0 ? rows.length : rows.filter(row => row.category === area).length
    if (!count && area === 'discovery') return ''
    return `<button aria-pressed="${i === 0}">${title(area)}<span> ${count}</span></button>`
  })
  const flagged = new Set(rows.map(row => row.area))
  const options = [...indices].filter(([id]) => flagged.has(id))
    .map(([id, n]) => '<option value="' + n + '">' + text(id) + '</option>')
  return `${rows.length > maxRows ? '<noscript><p class="note">Showing the first ' + maxRows + ' of ' + rows.length + ' findings. See the JSON baseline for the full list.</p></noscript>' : ''}
    <div id="controls" hidden>
      <div class="areas" role="group" aria-label="Filter by category">${chips.join('')}</div>
      <div class="filters">
        <input type="search" aria-label="Search findings" placeholder="Search files, rules or evidence" autocomplete="off">
        ${options.length ? '<select id="application" aria-label="Application area"><option value="">All areas</option>' + options.join('') + '</select>' : ''}
        <select aria-label="Confidence" id="confidence"><option value="">Any confidence</option><option>High</option><option>Medium</option><option>Low</option></select>
        <button id="reset">Reset</button>
        <span role="status" id="result"></span>
        <span id="pager" hidden><button id="previous">Previous</button><button id="next">Next</button></span>
      </div>
    </div>
    <div id="findings">
      <p id="empty" class="empty" hidden>No matches. Reset the filters or try another search.</p>
      ${rows.map((row,i) => finding(row,i,row.area ? indices.get(row.area) : undefined)).join('')}
    </div>`
}

export function renderBaseline(data: Baseline): string {
  const { counts, stats: { components, styles, architecture, profile }, storybook } = data
  const ids = new Set(data.areas?.map(a => a.id))
  const indices = new Map<string,number>()
  for (const row of data.findings) {
    if (row.area && ids.has(row.area) && !indices.has(row.area)) indices.set(row.area, indices.size + 1)
  }
  for (const id of ids) if (!indices.has(id)) indices.set(id, indices.size + 1)
  const policy = `default-src 'none'; base-uri 'none'; form-action 'none'; script-src ${hash(script)}; style-src ${hash(css)}`
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Frontend baseline · Design Loop</title>
<style>${css}</style>
</head><body id="top">
<header>
  <div class="brand"><span class="mark" aria-hidden="true"></span>Design Loop <small>${text(data.engine)}</small></div>
  <a class="jump" href="#scope">Scope &amp; next steps ↓</a>
</header>
<main>
  <div class="top"><h1>Frontend baseline</h1><span class="state">Independent review pending</span></div>
  <p class="lede">Static signals from this checkout. Confirm each issue in context and check the rendered interface before changing shared components or styles.</p>
  ${coverage(data)}
  ${inventory([['Findings', counts.findings], ['Files', counts.files], ['Components', counts.components], ['Stories', counts.stories], ['Tokens', counts.tokens]], true)}
  ${areaOverview(data,indices)}
  <div class="layout">
    <section aria-labelledby="priority">
      <h2 id="priority" tabindex="-1">Findings by priority</h2>
      ${worklist(data,indices)}
    </section>
    <aside id="scope" aria-label="Scope and next steps">
      <section class="next"><h2>Next step</h2><p id="action">${text(data.next)}</p></section>
      <section>
        <h2>Analysis stages</h2>
        <ol class="steps">${data.stages.map(step => `<li><details><summary>${text(step.name)}</summary>${text(step.detail)}</details><span>${title(step.state)}</span></li>`).join('')}</ol>
      </section>
      <section>
        <h2>Scope &amp; limits</h2>
        <p>${data.stack.length ? data.stack.map(text).join(' · ') : 'No stack detected.'}</p>
        ${inventory([['Packages', profile.packages], ['Backend files', profile.backendFiles], ...Object.entries(data.backend), ['Graph nodes', counts.nodes], ['Graph edges', counts.edges]])}
        ${list('Application roots', data.appRoots)}
        <p class="note">Static analysis cannot establish visual quality, responsive behavior or keyboard usability.</p>
        ${data.limits.length ? '<ul>' + data.limits.map(item => '<li>' + text(item) + '</li>').join('') + '</ul>' : ''}
      </section>
      <section>
        <h2>Storybook</h2>
        ${inventory([['State', storybook.state], ['Stories in source', profile.sourceStories], ['Stories in index', profile.indexedStories], ['Linked components', profile.linkedComponents], ['Unlinked components', profile.unlinkedComponents]])}
        <p class="note">Index freshness unknown. No stories rendered or verified. Missing links can reflect unresolved imports.</p>
        ${list('Components without a link', storybook.unlinkedComponents)}
        ${list('Source without index entry', storybook.sourceWithoutIndex)}
        ${list('Configuration', storybook.configFiles)}
        ${list('Story files', storybook.storyFiles)}
      </section>
      <section><h2>Component reuse</h2>
        ${inventory([['Shared controls', components.sharedControls], ['Styled native controls', components.styledNativeControls], ['Reuse candidates', components.reuseCandidates], ['Competing controls', components.competingControls], ['Repeated patterns', components.repeatedPatterns]])}
      </section>
      <section><h2>Styling patterns</h2>
        ${inventory([['!important declarations', styles.importantDeclarations], ['Potential overrides', styles.overrideCandidates], ['Arbitrary utilities', styles.arbitraryUtilities], ['One-off clusters', styles.oneOffClusters], ['Repeated inline groups', styles.repeatedInlineGroups]])}
      </section>
      <section><h2>Architecture</h2>
        ${inventory([['Import cycles', architecture.cycles], ['Boundary crossings', architecture.boundaryCrossings], ['Mixed components', architecture.mixedComponents], ['Shared modules with I/O', architecture.sharedWithIO], ['Feature fan-out', architecture.featureFanout]])}
      </section>
    </aside>
  </div>
</main>
<footer><span>Baseline <code>${text(data.digest)}</code></span><span>Source <code>${text(data.sourceDigest)}</code></span><a class="jump" href="#top">Back to top ↑</a></footer>
<script>${script}</script>
</body></html>`
}
