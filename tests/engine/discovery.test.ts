import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { existsSync, linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { analyze, impact } from '../../packages/discovery/index.js'
import { isHtmlShell, scan } from '../../packages/discovery/source.js'

function project(t: TestContext, files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'graph-fixture-'))
  t.after(() => rmSync(root, {recursive:true, force:true}))
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), {recursive:true})
    writeFileSync(join(root, file), content)
  }
  return root
}

test('graph follows TS imports, aliases, barrel exports and Storybook metadata across pages', t => {
  const root = project(t, {
    'ui/Button.tsx': `import type { Order } from '../domain/order.js'
import './button.css'
export const Button = ({order}: {order: Order}) => {
  const [pending, change] = React.useState(false)
  return <button disabled={pending} onClick={() => change(true)}>{order.label}</button>
}`,
    'domain/order.ts': 'export interface Order { label: string }',
    'ui/button.css': 'button { color: var(--ink) }',
    'theme.css': ':root { --ink: #222 }',
    'ui/index.ts': "export {Button as Action} from './Button'",
    'app/(sales)/orders/[id]/page.tsx': `import {Action as Submit} from '../../../../ui'
export default function OrderPage() { return <Submit/> }`,
    'ui/Button.stories.tsx': `import {Action} from './index'
const meta = {component:Action} satisfies Meta<typeof Action>
export default meta
export const Pending: Story = {args:{pending:true}}
export const Ready: Story = {}`,
  })
  const graph = analyze(root)
  assert.deepEqual(graph, analyze(root))
  assert.deepEqual(graph, analyze(root,{maxFiles:1,maxBytes:16}))
  assert.deepEqual(graph.findings, [])
  assert.deepEqual(graph.limits, [])
  const ids = graph.nodes.map(n => n.id)
  assert.deepEqual(ids, [...new Set(ids)].sort())
  assert.ok(graph.edges.every(e => ids.includes(e.from) && ids.includes(e.to)))
  const button = 'ui/Button.tsx#component:Button'
  const page = 'app/(sales)/orders/[id]/page.tsx'
  assert.ok(ids.includes(page + '#route:/orders/[id]'))
  assert.ok(ids.includes('ui/Button.tsx#state:pending'))
  assert.ok(ids.includes('ui/Button.tsx#state:onClick'))
  assert.ok(ids.includes('domain/order.ts#model:Order'))
  assert.equal(graph.nodes.find(n => n.id === button)?.line, 3)
  assert.ok(graph.edges.some(e => e.kind === 'renders' && e.from === page && e.to === button))
  assert.deepEqual(graph.edges.filter(e => e.kind === 'covers' && e.to === button).map(e => e.from),
    ['ui/Button.stories.tsx#story:Pending', 'ui/Button.stories.tsx#story:Ready'])
  assert.ok(impact(graph, 'domain/order.ts#model:Order').includes(page))
  assert.ok(impact(graph, 'theme.css#token:--ink').includes(page))
  assert.ok(impact(graph, button).includes('ui/Button.stories.tsx#story:Ready'))
  assert.deepEqual(impact(graph, 'nope'), [])
})

test('reverse impact is transitive, cycle-safe and sorted for relative paths and Windows separators', t => {
  const root = project(t, {
    'src/a.ts': "export * from './b'",
    'src/b.ts': "export * from './a'; export const record = 1",
    'src/c.ts': "import {record} from './a'; const out = record",
    'src/d.js': "const module = require('./c')",
    'src/e.js': "void import('./d')",
  })
  const graph = analyze(root)
  assert.deepEqual(impact(graph, './src/b.ts'), ['src/a.ts', 'src/b.ts#export:record', 'src/c.ts', 'src/d.js', 'src/e.js'])
  assert.deepEqual(impact(graph, 'src\\b.ts'), impact(graph, 'src/b.ts'))
  assert.deepEqual(impact(graph, 'src/e.js'), [])
})

test('parses real expressions, ignores strings and comments, and connects CSF render to a plain JS export', t => {
  const root = project(t, {
    'pages/index.jsx': `// import Nope from './bad'
const hint = "export const Fake = () => <Button />"
export default function Home(){ return <Route path="/mail/:id" element={<Inbox/>}/> }`,
    'routes.js': "export const routes = [{path:'/orders', component:Orders}]",
    'menu.js': 'export function menu() { return document.createElement("div") }',
    'menu.stories.js': "import {menu} from './menu.js'; export default {render:menu}; export const Open = {}",
  })
  const graph = analyze(root)
  assert.deepEqual(graph.findings, [])
  assert.deepEqual(graph.nodes.filter(n => n.kind === 'route').map(n => n.label), ['/', '/mail/:id', '/orders'])
  assert.ok(!graph.nodes.some(n => n.label === 'Fake'))
  assert.ok(graph.edges.some(e => e.kind === 'covers' && e.to === 'menu.js#export:menu'))
})

test('source digest fingerprints sorted relative paths and bytes, independently of checkout and file order', t => {
  const a = {'ui/Button.js':'export const a = 1', 'theme.css':':root{}'}
  const b = {'theme.css':a['theme.css'], 'ui/Button.js':a['ui/Button.js']}
  const root = project(t, a)
  const sha = (value: string) => createHash('sha256').update(value).digest('hex')
  const expected = sha(Object.entries(b).map(([path, source]) => JSON.stringify([path, sha(source)]) + '\n').join(''))
  assert.equal(analyze(root).sourceDigest, expected)
  assert.equal(analyze(project(t, b)).sourceDigest, expected)
  writeFileSync(join(root, 'theme.css'), ':root { }')
  assert.notEqual(analyze(root).sourceDigest, expected)
})

test('skips hidden, generated, sensitive and binary files while parsing beyond 512 KiB', t => {
  const root = project(t, {
    'src/main.ts': 'export const ok = 1', '.hidden/main.js': '', '.env.js': '', 'src/api-tokens.ts': '',
    'src/secret-store/main.ts': '', 'node_modules/ui/card.tsx':'', 'build/main.js': '', 'private/ui.css': '',
    'src/credentials.ts':'', 'src/app.min.js': '', 'src/types.d.ts':'', 'src/button.generated.tsx':'',
    'src/confidential/auth.ts':'', 'dist/app.js': '', '.storybook/config.ts':'', 'binary.js':'a\0b',
    'big.js':' '.repeat(512 * 1024 + 1)+'export const reachable = 1',
  })
  const {files, limits} = scan(root)
  assert.deepEqual([...files.keys()].sort(), ['big.js','src/main.ts'])
  assert.deepEqual(limits,['Incomplete or binary files skipped'])
  assert.ok(analyze(root,{maxBytes:2048}).nodes.some(n=>n.id==='big.js#export:reachable'))
})

test('directory links, file links and hard links do not enter the graph', {skip:process.platform === 'win32'}, t => {
  const root = project(t, {'.private/hidden.ts':'export const unseen = 1'})
  symlinkSync('.private', join(root, 'src'))
  symlinkSync('.private/hidden.ts', join(root, 'alias.ts'))
  linkSync(join(root, '.private/hidden.ts'), join(root, 'second.ts'))
  assert.deepEqual(analyze(root).nodes, [])
  assert.throws(() => analyze(join(root, 'src')))
})

test('malformed input and unresolved imports cannot dump source or trigger execution', t => {
  const root = project(t, {
    'broken.js': 'export const bad = "do-not-echo',
    'broken.css': 'div{ content: "do-not-echo";',
    'script.cjs': 'require("../../do-not-echo"); import(variable)',
  })
  const marker = join(root, 'ran')
  writeFileSync(join(root, 'config.mjs'), 'import fs from "node:fs"; fs.writeFileSync(' + JSON.stringify(marker) + ', "bad")')
  const graph = analyze(root)
  assert.equal(existsSync(marker), false)
  assert.doesNotMatch(JSON.stringify(graph), /do-not-echo|graph-fixture-/)
  assert.deepEqual(graph.findings.map(f => f.rule), ['unsupported-css', 'unsupported-script', 'unresolved-import'])
  assert.ok(graph.limits.includes('Computed dependencies not resolved'))
})

test('single-file batches preserve empty sources and distinguish application mounts from actual HTML', t => {
  const shell = '<!doctype html><body>\n<div id="root"></div><script type="module" src="/src/main.tsx"></script></body>'
  const root = project(t, {'a.html':shell, 'b.js':'', 'c.js':''})
  assert.ok(isHtmlShell('index.html', shell))
  assert.ok(!isHtmlShell('index.html', '<body><button>Save</button></body>'))
  assert.ok(!isHtmlShell('index.html', '<body><script>alert(1)</script></body>'))
  assert.deepEqual(analyze(root).limits, [])
  const graph = analyze(root, {maxFiles:1})
  assert.deepEqual(graph.nodes.map(n => n.id), ['a.html','b.js','c.js'])
  assert.deepEqual(graph.limits,[])
  assert.deepEqual(graph,analyze(root,{maxFiles:10001}))
  for (const maxFiles of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER+1]) assert.throws(() => analyze(root, {maxFiles}))
})

test('CSS imports resolve bare and unquoted local URLs, quoted token names have no dependencies', t => {
  const graph = analyze(project(t, {
    'ui/entry.css': `@import 'a.css'; @import url(./b.css); @import url('./c.css');
      @import "https://example.invalid/app.css";
      .hint::before { content: "var(--accent)"; background: url('var(--accent)') }
      .ok { color:var(--ink, black) }`,
    'ui/a.css': ':root { --accent:blue; --ink:black }',
    'ui/b.css': '', 'ui/c.css': '',
  }))
  assert.deepEqual(graph.edges.filter(e => e.kind === 'imports').map(e => e.to), ['ui/a.css', 'ui/b.css', 'ui/c.css'])
  assert.deepEqual(graph.edges.filter(e => e.kind === 'uses-token').map(e => e.to), ['ui/a.css#token:--ink'])
  assert.deepEqual(graph.findings, [])
  assert.deepEqual(graph.limits, [])
})

test('CSF filters check exported aliases and never cover excluded helpers', t => {
  const graph = analyze(project(t, {
    'Card.jsx': 'export const Card = () => <div/>',
    'Card.stories.tsx': `import {Card} from './Card'
      const meta = {component:Card, includeStories:['Ready','demoData'] as const, excludeStories:['demoData']} satisfies Meta
      export default meta
      const item = {}
      export {item as Ready}
      export const demoData = {}
      export const Ignored = {}`,
  }))
  assert.deepEqual(graph.nodes.filter(n => n.kind === 'story').map(n => n.label), ['Ready'])
  assert.deepEqual(graph.edges.filter(e => e.kind === 'covers').map(e => e.from), ['Card.stories.tsx#story:Ready'])
  assert.deepEqual(graph.limits, [])
})

test('unsupported CSF filters disclose uncertainty and withhold story coverage', t => {
  const graph = analyze(project(t, {
    'Card.jsx': 'export const Card = () => <div/>',
    'Card.stories.js': "import {Card} from './Card'; export default { component:Card, excludeStories:getNames() }; export const Data = {}",
    'Dark.stories.js': "import {Card} from './Card'; export default { component:Card, includeStories:/Ready/ }; export const Dark = {}",
  }))
  assert.equal(graph.nodes.some(n => n.kind === 'story'), false)
  assert.equal(graph.edges.some(e => e.kind === 'covers'), false)
  assert.ok(graph.limits.some(limit => limit.includes('Storybook filters')))
})

test('a script in the HTML head with an otherwise empty app mount requires inspection', () => {
  const mount = '<body><div id="root"></div></body>'
  assert.ok(!isHtmlShell('index.html', '<head><script>boot()</script></head>' + mount))
  assert.ok(isHtmlShell('index.html', '<head><script src="/app.js"></script></head>' + mount))
})
