import { createHash } from 'node:crypto'
import type { Snapshot } from '../core/index.js'

const rows = 300
const textLimit = 512

// Snapshot values appear only in text nodes. Attributes, style and script
// come from this module. No source string is interpreted as HTML, CSS or a URL.
function text(value: string | number) {
  const raw = String(value)
  const cut = raw.length > textLimit ? raw.slice(0, textLimit).replace(/[\ud800-\udbff]$/, '') + '…' : raw
  return cut.replace(/[\x00-\x1f\x7f\u202A-\u202E\u2066-\u2069]/g, '�')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

function notes(title: string, items: string[]) {
  if (!items.length) return ''
  const extra = items.length > 50 ? ' (first 50 of ' + items.length + ')' : ''
  return `<div><h2>${title}${extra}</h2><ul>${items.slice(0, 50).map(item =>
    '<li>' + text(item) + '</li>').join('')}</ul></div>`
}

type Table = {
  id: 'findings' | 'nodes' | 'edges' | 'tokens'
  name: string
  columns: string[]
  total: number
  cells: string[][]
}

function table({ id, name, columns, total, cells }: Table) {
  const subset = total > rows
    ? `<p class="bound">Only the first ${rows} of ${total} rows are included. Filters apply to displayed data.</p>` : ''
  const body = cells.map(row => '<tr>' + row.map((cell, i) =>
    `<td data-label="${columns[i]}">${cell}</td>`).join('') + '</tr>').join('')
  return `<section id="${id}" aria-label="${name}">
    <h2>${name} · ${total}</h2>
    ${subset}
    ${!total ? `<p class="empty">No ${name.toLowerCase()} recorded.</p>` : `
    <div class="filters" hidden>
      <input type="search" aria-label="Search ${name.toLowerCase()}" placeholder="Search ${name.toLowerCase()}">
      <select aria-label="Filter by ${columns[0].toLowerCase()}"><option value="">Any ${columns[0].toLowerCase()}</option></select>
      <button type="button">Reset</button>
      <span role="status"></span>
    </div>
    <table aria-label="${name}"><thead><tr>${columns.map(c => '<th scope="col">' + c + '</th>').join('')}</tr></thead>
    <tbody>${body}</tbody></table>
    <p class="empty" hidden>No matching rows. Clear the filters to see more.</p>`}
  </section>`
}

// Use only textContent and native controls. With scripting disabled all tables
// remain readable and the inactive controls stay hidden.
const script = `const buttons = document.querySelectorAll('nav button')
function show(active) {
  for (const button of buttons) {
    button.setAttribute('aria-pressed', String(button === active))
    document.getElementById(button.getAttribute('aria-controls')).hidden = button !== active
  }
}
for (const button of buttons) button.addEventListener('click', () => show(button))
for (const controls of document.querySelectorAll('.filters')) {
  const section = controls.parentElement
  const input = controls.querySelector('input')
  const select = controls.querySelector('select')
  const rows = Array.from(section.querySelectorAll('tbody tr'), el => ({
    el, type: el.cells[0].textContent, value: el.textContent.toLowerCase()
  }))
  for (const type of new Set(rows.map(r => r.type))) select.add(new Option(type, type))
  function filter() {
    const q = input.value.trim().toLowerCase()
    let shown = 0
    for (const row of rows) {
      row.el.hidden = (select.value && row.type !== select.value) || !row.value.includes(q)
      if (!row.el.hidden) shown++
    }
    section.querySelector('.empty').hidden = shown !== 0
    controls.querySelector('[role=status]').textContent = shown + ' of ' + rows.length + ' shown'
  }
  input.addEventListener('input', filter)
  select.addEventListener('change', filter)
  controls.querySelector('button').addEventListener('click', () => {
    input.value = select.value = ''
    filter()
    input.focus()
  })
  filter()
  controls.hidden = false
}
document.querySelector('nav').hidden = false
show(buttons[0])`

const css = `
*{box-sizing:border-box}
[hidden]{display:none!important}
:root{font:15px/1.5 system-ui,sans-serif;color:#1b253d;background:#f5f6fa;--muted:#546178;--rule:#dfe3eb;--accent:#473cd0}
body{max-width:1180px;margin:auto;padding:0 clamp(16px,4vw,48px) 40px;overflow-wrap:anywhere}
header,.brand,.title,nav,.filters,footer{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
header,footer,.title{justify-content:space-between}
header,footer,small,.bound,.filters span{color:var(--muted);font-size:13px}
header{padding:20px 0;border-bottom:1px solid var(--rule)}
.brand{font-weight:700;color:#202749;font-size:17px}
.mark{width:26px;height:26px;border:6px solid var(--accent);border-radius:50%;border-right-color:#aba5ff;transform:rotate(-30deg)}
h1,h2,p,dl,dd,ul{margin:0}
h1{font-size:clamp(28px,4vw,39px);line-height:1.2;letter-spacing:-.04em}
.title{margin:32px 0 9px}
.pill,.tag{display:inline-block;font-size:13px;font-weight:650;padding:4px 10px;border-radius:7px;color:#324c85;background:#e9effe}
.pass{color:#155d49;background:#d9f5eb}
.fail,.error{background:#ffe7e4;color:#9d2c23}
.warning{background:#fff0cb;color:#764709}
.summary{color:var(--muted);font-size:14px}
dl,article,.notes{margin:22px 0;background:white;border:1px solid var(--rule);border-radius:14px}
dl{display:grid;grid-template-columns:repeat(6,1fr);overflow:hidden;gap:1px;background:var(--rule)}
dl div{padding:16px 20px;background:white}
dt{color:var(--muted);font-size:13px}
dd{font-size:27px;font-weight:650;letter-spacing:-.04em;font-variant-numeric:tabular-nums}
.notes{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:12px;padding:16px 20px;background:#fffbf1;border-color:#e9dbb8;color:#644620;font-size:14px}
h2{font-size:15px}
ul{padding-left:18px;margin-top:4px}
article{overflow:hidden}
nav{gap:6px;border-bottom:1px solid var(--rule);padding:12px 16px}
input,select,button{font:inherit;font-size:14px;min-height:40px;padding:8px 12px;background:white;color:inherit;border:1px solid #c9cfdc;border-radius:8px}
button,select{cursor:pointer}
button{font-weight:550}
button:hover{background:#f2f2fc}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
nav button{display:flex;align-items:center;justify-content:center;gap:9px;border:0;color:var(--muted)}
nav button[aria-pressed=true]{color:var(--accent);background:#eeedff}
nav span{font-size:12px;font-variant-numeric:tabular-nums}
section>h2,.bound{padding:16px 20px 0}
nav:not([hidden])~section h2{display:none}
.filters{padding:16px 20px;gap:8px}
input{width:min(100%,360px)}
select{max-width:100%}
.filters span{margin-left:auto}
table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:14px}
th,td{text-align:left;padding:13px 20px;vertical-align:top;border-top:1px solid var(--rule)}
th{background:#f7f8fb;font-weight:550;font-size:13px;color:var(--muted)}
th:first-child{width:17%}
th:last-child{width:28%}
tr:hover{background:#fafaff}
code{font:13px/1.55 ui-monospace,monospace}
td small{display:block;margin-top:4px}
.empty{padding:44px 20px;text-align:center;color:var(--muted)}
footer{align-items:baseline;gap:8px}
footer code{font-size:12px}
@media(max-width:850px){
  dl{grid-template-columns:repeat(3,1fr)}dl div{padding:11px 14px}
  .filters span{margin-left:0}input{width:100%}
}
@media(max-width:700px){
  header{padding:14px 0;gap:6px}.title{margin-top:20px}
  nav{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));padding:10px}
  nav button{padding:6px;gap:5px;font-size:13px}
  .filters{padding:12px}.filters span{width:100%}
  thead{position:absolute;clip-path:inset(100%);width:1px;height:1px;overflow:hidden}
  table,tbody,tr{display:block}tr{padding:10px 14px;border-top:1px solid var(--rule)}
  td{display:grid;grid-template-columns:28% minmax(0,1fr);gap:0 8px;border:none;padding:4px 0}
  td::before{content:attr(data-label);font-size:12px;color:var(--muted);grid-row:1/3}
  td>*{grid-column:2;justify-self:start;max-width:100%}
  dt{font-size:12px}dd{font-size:22px}dl div{padding:10px 8px}
}
@media(max-width:340px){dl{grid-template-columns:repeat(2,1fr)}}
@media print{
  body{padding:0}nav,.filters,.filters~.empty{display:none!important}section[hidden],section h2{display:block!important}
  tbody tr[hidden]{display:table-row!important}
  article{overflow:visible}tr{break-inside:avoid}
}`

const hash = (content: string) => "'sha256-" + createHash('sha256').update(content).digest('base64') + "'"

export function render(data: Snapshot, run: number, recorded: string): string {
  const { counts, gate, limits, nodes, edges, tokens, findings } = data
  const levels = ['error', 'warning', 'info']
  const ranked = [...findings].sort((a, b) => levels.indexOf(a.severity) - levels.indexOf(b.severity))
  const location = (entry: { file: string, line: number }) => `<code>${text(entry.file)}:${text(entry.line)}</code>`
  const tables: Table[] = [
    {
      name: 'Findings', id: 'findings', columns: ['Severity', 'Rule and finding', 'Location'], total: findings.length,
      cells: ranked.slice(0, rows).map(f => [
        `<span class="tag${f.severity === 'error' ? ' error' : f.severity === 'warning' ? ' warning' : ''}">${text(f.severity)}</span>`,
        `<strong>${text(f.rule)}</strong><small>${text(f.message)}</small>`, location(f)])
    },
    {
      name: 'Graph nodes', id: 'nodes', columns: ['Kind', 'Node ID', 'Location'], total: nodes.length,
      cells: nodes.slice(0, rows).map(n => [text(n.kind), `<code>${text(n.id)}</code>`, location(n)])
    },
    {
      name: 'Graph edges', id: 'edges', columns: ['Relation', 'From', 'To'], total: edges.length,
      cells: edges.slice(0, rows).map(e => [text(e.kind), `<code>${text(e.from)}</code>`, `<code>${text(e.to)}</code>`])
    },
    {
      name: 'Tokens', id: 'tokens', columns: ['Usage', 'Name', 'Value', 'Location'], total: tokens.length,
      cells: tokens.slice(0, rows).map(t => [t.uses ? 'Referenced' : 'No references',
        `<code>${text(t.name)}</code><small>Uses · ${text(t.uses)}</small>`,
        `<code>${text(t.value ?? 'Withheld')}</code>`, location(t)])
    }
  ]
  const metrics = { Files: counts.files, Components: counts.components, Stories: counts.stories,
    Tokens: counts.tokens, Findings: counts.findings, Blockers: counts.blockers }
  const policy = `default-src 'none'; base-uri 'none'; form-action 'none'; script-src ${hash(script)}; style-src ${hash(css)}`
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Product snapshot ${text(run)} · Design Loop</title><style>${css}</style></head>
<body><header><div class="brand"><span class="mark" aria-hidden="true"></span>Design Loop</div>
<span>Engine ${text(data.engine)} · ${text(recorded)}</span></header>
<main>
<div class="title"><h1>Product snapshot #${text(run)}</h1>
${gate.ok ? '<span class="pill pass">Static gate passed</span>' : '<span class="pill fail">Static gate blocked</span>'}</div>
<p class="summary">Static evidence only. The gate checks coverage and findings at or above <strong>${text(gate.failOn)}</strong> severity.
Verify runtime behavior independently.</p>
<dl>${Object.entries(metrics).map(([name, count]) =>
    `<div><dt>${name}</dt><dd>${text(count)}</dd></div>`).join('')}</dl>
${gate.reasons.length || limits.length ? `<aside class="notes">${notes('Gate reasons', gate.reasons)}${notes('Analysis limits', limits)}</aside>` : ''}
<article aria-label="Scan evidence">
<nav aria-label="Evidence view" hidden>${tables.map(t =>
    `<button type="button" aria-controls="${t.id}">${t.name}<span>${t.total}</span></button>`).join('')}</nav>
${tables.map(table).join('\n')}
</article></main>
<footer><span>Source digest <code>${text(data.sourceDigest)}</code></span><span>Text longer than ${textLimit} characters ends in …</span></footer>
<script>${script}</script></body></html>`
}
