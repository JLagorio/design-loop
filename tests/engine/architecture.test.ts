import { strict as assert } from 'node:assert'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { analyze } from '../../packages/discovery/index.js'
import { scan } from '../../packages/discovery/source.js'
import { analyzeArchitecture } from '../../packages/frontend/architecture.js'

function audit(t: TestContext, source: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'design-architecture-'))
  t.after(() => rmSync(root, {recursive:true, force:true}))
  for (const [file, text] of Object.entries(source)) {
    mkdirSync(dirname(join(root, file)), {recursive:true})
    writeFileSync(join(root, file), text)
  }
  return analyzeArchitecture(scan(root).files, analyze(root))
}

test('one trace per cyclic group, including barrels and JS imports of TS files', t => {
  const result = audit(t, {
    'a.ts': "throw Error('should never run')\nexport * from './b.js'",
    'b.ts': "import './c'\nimport './a'",
    'c.ts': "import './a'",
    'd.ts': "import {type A} from './a'\nimport './e'",
    'e.ts': "import './d'",
  })
  assert.deepEqual(result.cycles, [
    [{file:'a.ts',line:2}, {file:'b.ts',line:1}, {file:'c.ts',line:1}],
    [{file:'d.ts',line:2}, {file:'e.ts',line:1}],
  ])
  assert.equal(result.stats.dependencies, 6)
  assert.equal(result.findings.filter(f => f.rule === 'architecture.cycle').length, 2)
})

test('type-only edges, dynamic loading, fixtures and stories do not imply value cycles', t => {
  const result = audit(t, {
    'ui/A.ts': "import type {B} from '../features/cart/B'\nexport {type B} from '../features/cart/B'\nvoid import('../features/cart/B')",
    'features/cart/B.ts': "import '../../ui/A'",
    'ui/A.stories.tsx': "import '../features/cart/B'",
    'test/ui/B.ts': "import '../../features/cart/B'",
    'ui/A.test.tsx': "import '../features/cart/B'",
  })
  assert.equal(result.stats.dependencies, 1)
  assert.deepEqual(result.findings, [])
})

test('shared UI depending on feature code and making private calls points at precise evidence', t => {
  const result = audit(t, {
    'components/ui/Status.tsx': `import {useState as state} from 'react'
import {cart} from '../../features/cart/model'
export function Status(){
  const [value] = state(cart)
  return <button onClick={() => fetch('/private-string')}>{value}</button>
}`,
    'features/cart/model.ts': 'export const cart = 2',
  })
  assert.equal(result.stats.sharedWithIO, 1)
  assert.equal(result.stats.boundaryCrossings, 1)
  assert.equal(result.stats.mixedComponents, 0)
  const edge = result.findings.find(f => f.rule === 'architecture.shared-import')
  assert.equal(edge?.line, 2)
  assert.equal(edge?.related?.[0].file, 'features/cart/model.ts')
  assert.equal(result.findings.find(f => f.rule === 'architecture.shared-io')?.line, 5)
  assert.doesNotMatch(JSON.stringify(result), /private-string/)
})

test('state, IO and rendering must belong to the same component', t => {
  const result = audit(t, {
    'app/orders/page.tsx': `import {useReducer as reduce} from 'react'
import client from 'axios'
export default function Orders(){
  const [state] = reduce(next, [])
  function refresh(){ client.get('/orders') }
  return <button onClick={refresh}>update</button>
}`,
    'ui/Form.jsx': `function load(){return fetch('/orders')}
export const Form = ({save}) => { const [v] = React.useState(0); return <button onClick={save}>{v}</button> }`,
    'ui/Other.jsx': 'export function Other({fetch}) {return <button onClick={() => fetch()}/>}',
    'screens/Type.jsx': 'function Data(){fetch(url);return <i/>} function Field(){useState(1);return <b/>}',
  })
  assert.equal(result.findings.length, 1)
  assert.equal(result.findings[0].rule, 'architecture.mixed-component')
  assert.equal(result.findings[0].line, 5)
  assert.deepEqual(result.findings[0].related?.map(x => x.line), [4, 6])
})

test('flag access to multiple foreign feature internals, allow composition and public entry points', t => {
  const imports = "import '../features/a/store/model'\nimport '../features/b/hooks/thing'"
  const result = audit(t, {
    'features/a/store/model.ts':'export const model = 1',
    'features/b/hooks/thing.ts':'export const thing = 2',
    'features/b/index.ts':"export * from './hooks/thing'",
    'widgets/Cart.tsx':imports + '\nexport const Cart = () => <div/>',
    'pages/Home.tsx':imports + '\nexport function Home(){ return <div/> }',
    'widgets/Ok.tsx':"import '../features/a/store/model'\nimport '../features/b'\nexport function Ok(){return <div/>}",
    'features/a/ui/Input.tsx':"import '../store/model'\nexport const Input = () => <input/>",
  })
  assert.equal(result.findings.length, 1)
  assert.equal(result.findings[0].rule, 'architecture.feature-fanout')
  assert.equal(result.findings[0].file, 'widgets/Cart.tsx')
})

test('a deep cycle includes the complete trace and malformed sources report a limit', () => {
  const n = 3000
  const files = new Map<string,string>([['bad.ts','const broken = {']])
  const edges = []
  for (let i=0; i<n; i++) {
    const from = i+'.ts', to = ((i+1)%n)+'.ts'
    files.set(from, "import './"+to+"'")
    edges.push({from,to,kind:'imports'})
  }
  const result = analyzeArchitecture(files, {nodes:[],edges})
  assert.equal(result.stats.cycles, 1)
  assert.equal(result.cycles[0].length, n)
  assert.doesNotMatch(result.limits.join(' '), /truncat/i)
  assert.match(result.limits.join(' '), /syntax/i)
})

test('shared storage access includes wrapped default components and excludes examples and Axios helpers', t => {
  const result = audit(t, {
    'shared/Picker.tsx': `export default React.forwardRef((props, ref) => {
      const key = window.localStorage.getItem('private-key')
      return <input ref={ref} value={key}/>
    })`,
    'ui/Message.tsx': "import {isAxiosError} from 'axios'\nexport function Message({e}) {return <i>{isAxiosError(e)}</i>}",
    'examples/ui/Index.tsx':'export function Demo(){fetch(url);return <b/>}',
  })
  assert.equal(result.findings.length, 1)
  assert.equal(result.findings[0].line, 2)
  assert.equal(result.findings[0].file, 'shared/Picker.tsx')
  assert.doesNotMatch(JSON.stringify(result), /private-key/)
})

test('aliases participate in dependency cycles and shared UI boundary checks', t => {
  const result = audit(t, {
    'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['src/*'] } } }),
    'src/ui/Card.tsx': "import {name} from '@/features/shop/cart'; export const Card=()=> <button>{name}</button>",
    'src/features/shop/cart.ts': "import '@/ui/Card'; export const name='Cart'",
  })
  assert.equal(result.stats.dependencies, 2)
  assert.equal(result.stats.cycles, 1)
  assert.equal(result.stats.boundaryCrossings, 1)
  assert.equal(result.findings.find(f => f.rule === 'architecture.shared-import')?.related?.[0].file, 'src/features/shop/cart.ts')
})

test('each distinct cycle gets its own trace beyond the former group limit', () => {
  const files = new Map<string,string>()
  const edges = []
  for (let i=0; i<510; i++) {
    const a = 'a'+i+'.ts', b = 'b'+i+'.ts'
    files.set(a, "import './"+b+"'")
    files.set(b, "import './"+a+"'")
    edges.push({from:a,to:b,kind:'imports'}, {from:b,to:a,kind:'imports'})
  }
  const result = analyzeArchitecture(files, {nodes:[],edges})
  assert.equal(result.stats.cycles, 510)
  assert.equal(result.cycles.length, 510)
  assert.equal(result.findings.length, 510)
  assert.deepEqual(result.limits, [])
})
