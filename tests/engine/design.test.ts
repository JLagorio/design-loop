import { strict as assert } from 'node:assert'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { scan } from '../../packages/discovery/source.js'
import { auditDesign } from '../../packages/design/index.js'

function project(t: TestContext, files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'design-audit-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const [path, source] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), source)
  }
  return root
}

test('design inventories referenced properties, resolves aliases and cites exact matches across files', t => {
  const root = project(t, {
    'theme.css': `:root {
      --ink: #999;
      --muted: var(--ink);
      --space: 8px;
      --art: url('never-echo-this.svg');
    }`,
    'src/card.css': `/* .fake { color: #999 } */
.card { background-color: white; padding: var(--space);
  color: var(--muted); }`,
    'Card.tsx': `throw new Error('do not execute')
export const Card = () => <button style={{
  color: 'rgb(153, 153, 153)', marginTop: 8, borderRadius: 3
}}>Save</button>`
  })
  const report = auditDesign(root)
  assert.deepEqual(auditDesign(root), report)
  assert.deepEqual(report.stats, { files: 3, css: 2, jsx: 1, skipped: 0 })
  assert.equal(report.tokens.length, 4)
  assert.deepEqual(report.tokens.find(x => x.name === '--ink'), {
    name: '--ink', value: '#999', uses: 1, file: 'theme.css', line: 2
  })
  assert.equal(report.tokens.find(x => x.name === '--art')?.value, null)
  assert.equal(JSON.stringify(report).includes('never-echo'), false)
  assert.deepEqual(report.scales.spacing, [{ value: '8px', count: 1, file: 'Card.tsx', line: 3 }])
  assert.equal(report.scales.radius[0].value, '3px')
  assert.equal(report.scales.color.find(x => x.value === '#999999')?.count, 1)
  assert.deepEqual(report.findings.map(f => [f.rule, f.file, f.line]), [
    ['design.raw-color', 'Card.tsx', 3], ['design.contrast', 'src/card.css', 3]
  ])
  assert.match(report.findings[0].message, /--ink/)
  assert.match(report.findings[1].message, /2\.85/)
})

test('design skips uncertain colors, handles cascade, large type and conflicting themes', t => {
  const root = project(t, {
    'button.css': `:root { --ink: #aaa; --a: var(--b); --b: var(--a) }
.dark { --ink: #000 }
.theme { color: var(--ink); background: #fff }
.cycle { color: var(--a); background: white }
.mix { color: #fffb; background: #fff }
.image { color: #fff; background: #fff; background-image: url("art.png") }
.gradient { color: #fff; background-color: white; background: linear-gradient(red, blue) }
.strong { color: #000 !important; color: white; background: #fff }
.big { color: #888; font-size: 24px; background: #fff }
.bold { color: #888; font-size: 19px; font-weight: 700; background: #fff }
button:disabled { color: #fff; background: white }
.small { color: #888; font-size: 16px; background: #fff }
.large { color: #aaa; font-size: 32px; background: white }
.local { --ink: #ffe; color: var(--ink); background: white }`
  })
  const result = auditDesign(root)
  assert.deepEqual(result.findings.filter(x => x.rule === 'design.contrast').map(x => x.line), [12, 13, 14])
  assert.ok(!result.findings.some(x => x.rule === 'design.raw-color'))
})

test('design compares rare lengths with repeated observations in the same unit and groups identical CSS', t => {
  const root = project(t, {
    'panel.css': `.a { padding: 8px 8px; font-size: 16px; border-radius: 4px; display: grid }
.b { padding: 8px 8px; font-size: 16px; border-radius: 4px; display: grid }
.c { margin-top: 8px; font-size: 16px; border-radius: 4px }
.d { gap: 9px; font-size: 15px; border-radius: 5px }
.e { gap: 9rem; padding: calc(1px + 8px) }`
  })
  const { findings, scales } = auditDesign(root)
  assert.deepEqual(findings.map(x => x.rule).sort(), [
    'design.duplicate-style', 'design.radius-drift', 'design.spacing-drift', 'design.type-drift'
  ])
  assert.equal(scales.spacing[0].count, 3)
  assert.equal(scales.spacing.length, 3)
})

test('design checks focused controls and JSX semantics without matching comments or unrelated headings', t => {
  const root = project(t, {
    'Form.jsx': `// <span onClick={fn}/>
const ui = <>
  <h1>Form</h1><h3>Fields</h3>
  <span onClick={fn}>Send</span>
  <div role="button" tabIndex={0} onClick={fn} onKeyDown={fn}>Send</div>
  <button tabIndex={2} onClick={fn}>OK</button>
  <Controls onClick={fn} />
  <div {...handlers} onClick={fn} />
  <div onClick={null}/>
  <article><h6>Other</h6></article>
  <p style={{color:'#eee', backgroundColor:'white'}}>Test</p>
  <p style={{color:'#eee', backgroundColor:'white', ...other}}>Unknown</p>
</>`,
    'focus.css': `.a:focus { outline: none }
.b:focus { outline: 0; box-shadow: 0 0 0 2px blue }
.c:focus:not(:focus-visible) { outline: none }
.d:focus { outline: none }
.d:focus-visible { outline: 1px solid currentColor }
.e:focus-visible { outline-width: 0px }
.f { outline: none; }`
  })
  assert.deepEqual(auditDesign(root).findings.map(x => [x.rule, x.line]), [
    ['design.heading-order', 3], ['design.clickable', 4], ['design.tab-order', 6],
    ['design.contrast', 11], ['design.focus', 1], ['design.focus', 6]
  ])
})

test('design reports partial coverage and never includes syntax fragments from parse errors', t => {
  const root = project(t, {
    'a.css': '.a { content: "never-echo-this";',
    'b.tsx': 'const broken = <never-echo-this',
    'c.scss': '.a {color: red}',
    'node_modules/library/ignore.css': '.x:focus { outline: none }',
    'dist/ignore.css': '.x:focus { outline: none }',
    'output.min.css': '.x:focus { outline: none }'
  })
  symlinkSync(join(root, 'a.css'), join(root, 'link.css'))
  const full = auditDesign(root)
  assert.equal(full.stats.skipped, 3)
  assert.equal(full.findings.length, 0)
  assert.equal(JSON.stringify(full).includes('never-echo'), false)
  assert.ok(full.limits.length > 0)
  assert.deepEqual(auditDesign(root, { maxFiles: 1 }), full)
  assert.throws(() => auditDesign(root, { maxFiles: 0 }))
})

test('design handles an HTML app mount, simple RGB and numeric style properties, leaving runtime values alone', t => {
  const root = project(t, {
    'index.html': '<body><div id="app"></div><script type="module" src="/src/main.jsx"></script></body>',
    'src/main.jsx': `const app = <>
      <div style={{fontSize: 24, color: 'red', backgroundColor: 'white'}} />
      <div style={{fontSize: 12, color: 'rgb(255 0 0)', backgroundColor: '#fff'}} />
      <div style={{color: 'red', backgroundColor: bg}} />
      <div style={{color: 'red', backgroundColor: 'url("do-not-print")'}} />
    </>`
  })
  const result = auditDesign(root)
  assert.deepEqual(result.limits, [])
  assert.deepEqual(result.findings.map(x => [x.rule, x.line]), [['design.contrast', 3]])
  assert.equal(result.scales.color[0].value, '#ff0000')
  assert.equal(result.scales.color[0].count, 4)
})

test('design retains high-volume findings, tokens and scale inventories', t => {
  const root = project(t, {
    'large.css': Array.from({ length: 2001 }, (_, i) =>
      '.a' + i + ':focus { --x' + i + ': 1px; margin: ' + i + 'px; outline: none }').join('\n')
  })
  const result = auditDesign(root)
  assert.equal(result.findings.length, 2001)
  assert.equal(result.tokens.length, 2001)
  assert.equal(result.scales.spacing.length, 2000)
  assert.deepEqual(result.limits, [])
})

test('design inventories at-rule tokens without guessing runtime values or loading theme imports', t => {
  const root = project(t, {
    'theme.css': `@import "absent.css";
@theme { --color-accent: #ccc; --radius: 8px }
@font-face { font-size: 18px }
.test { color: var(--color-accent); background: white; border-radius: var(--radius) }
.raw { color: #ccc }
@media screen { .box { --local: var(--color-accent) } }`
  })
  const report = auditDesign(root)
  assert.deepEqual(report.tokens.map(x => [x.name, x.uses]), [
    ['--color-accent', 2], ['--radius', 1], ['--local', 0]
  ])
  assert.deepEqual(report.scales.fontSize, [])
  assert.deepEqual(report.findings, [])
})

test('design resolves shorthand focus indicators against later longhands and important rules', t => {
  const root = project(t, {
    'focus.css': `.a:focus { outline: none; outline-style: solid; outline-width: 2px; outline-color: blue }
.b:focus { outline: 1px solid blue; outline-style: none }
.c:focus { outline: none; border: 1px solid transparent }
.d:focus { outline: 1px solid blue !important; outline-style: none }
.e:focus { outline-style: none !important; outline: 1px solid blue }
.f:focus { outline: 0; outline-style: solid }
.g:focus { outline-style: none; outline: solid 1px currentColor }
.h:focus { outline: none; border: 1px solid transparent; border-color: blue }
.i:focus { outline: none; border: solid 1px blue; border-color: transparent }
.j:focus { outline: blue 1px solid; outline-width: 0 }
.k:focus { outline: 1px solid; outline-color: transparent }
.l:focus { outline: 1px solid; outline-color: blue }`
  })
  const result = auditDesign(root)
  assert.deepEqual(result.findings.filter(x => x.rule === 'design.focus').map(x => x.line), [2, 3, 5, 6, 9, 10, 11])
})

test('a prepared one-file batch resolves long token chains and duplicates across files, stopping on cycles', t => {
  const shared = 'color:var(--ink0);background:white;padding:1px;margin:0'
  const aliases = Array.from({length:20}, (_,i) => '--ink'+i+':var(--ink'+(i+1)+');').join('')
  const root = project(t, {
    'a.css': '.a{'+shared+'}',
    'b.css': '.b{'+shared+'}.loop{color:var(--loop);background:white}',
    'c.css': ':root{'+aliases+'--ink20:#ccc;--loop:var(--loop)}',
  })
  const result = auditDesign(root, {}, scan(root, { maxFiles: 1 }))
  assert.deepEqual(result, auditDesign(root))
  assert.equal(result.findings.filter(f=>f.rule==='design.contrast').length, 2)
  assert.equal(result.findings.filter(f=>f.rule==='design.duplicate-style').length, 1)
  assert.equal(result.tokens.find(t=>t.name==='--ink0')?.uses, 2)
})
