import { strict as assert } from 'node:assert'
import { linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { analyze } from '../../packages/discovery/index.js'
import { profile } from '../../packages/profile/index.js'

function project(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'profile-'))
  t.after(() => rmSync(root, { recursive:true, force:true }))
  function put(path: string, body = '') {
    const target = join(root, path)
    mkdirSync(dirname(target), {recursive:true})
    writeFileSync(target, body)
    return target
  }
  const read = () => profile(root, analyze(root))
  return {root, put, read}
}

test('workspace fingerprints include Rust, Storybook configuration, manifests and locks independently', t => {
  const {put, read} = project(t)
  put('package.json', '{"workspaces":["apps/*"],"packageManager":"pnpm@9.0"}')
  put('pnpm-lock.yaml')
  put('apps/ui/package.json', '{"name":"HIDDEN","dependencies":{"react":"19","@radix-ui/react-menu":"*","@storybook/react-vite":"*"}}')
  put('apps/ui/.storybook/main.ts', 'throw Error("HIDDEN")')
  put('apps/ui/src-tauri/Cargo.toml')
  put('apps/ui/src-tauri/src/main.rs', 'fn main() { /* HIDDEN */ }')
  put('apps/ui/src-tauri/target/foo.rs')
  put('apps/ui/DESIGN.md', 'HIDDEN')
  const first = read()
  assert.deepEqual(first, read())
  assert.deepEqual(first.packageManagers, ['cargo','pnpm'])
  assert.ok(first.stack.includes('React') && first.stack.includes('Radix UI') && first.stack.includes('Storybook'))
  assert.ok(first.appRoots.includes('apps/ui'))
  assert.deepEqual(first.docs, ['apps/ui/DESIGN.md'])
  assert.deepEqual(first.backend, {Rust:1})
  assert.equal(first.storybook.state, 'configured')
  assert.doesNotMatch(JSON.stringify(first), /HIDDEN/)
  const digests = new Set([first.digest])
  for (const path of ['apps/ui/src-tauri/src/main.rs', 'apps/ui/.storybook/main.ts','apps/ui/src-tauri/Cargo.toml','pnpm-lock.yaml']) {
    put(path, 'edited')
    digests.add(read().digest)
  }
  assert.equal(digests.size, 5)
})

test('maps source declarations and exact component links separately from build entries', t => {
  const {put, read} = project(t)
  put('ui/Card.tsx','export const Card = () => <article/>; export const Alert = () => <aside/>')
  put('ui/Card.stories.tsx', 'import { Card } from "./Card"; export default {component:Card}; export const Primary = {}')
  put('ui/other/Card.stories.tsx', 'export const Other = {}')
  const first = read()
  assert.equal(first.stats.linkedComponents, 1)
  assert.ok(first.storybook.unlinkedComponents.some(id => id.endsWith('Alert')))
  assert.equal(first.storybook.state,'source-only')
  const entries = Object.fromEntries(['demo','docs','test','orphan'].map(id => [id, {
    type:id === 'docs' ? 'docs' : 'story', id, subtype:id === 'test' ? 'test' : undefined,
    importPath:id === 'orphan' ? '/HIDDEN/Card.stories.tsx' : './Card.stories.tsx',
  }]))
  put('ui/storybook-static/index.json',JSON.stringify({v:5,entries}))
  const {storybook} = read()
  assert.equal(storybook.state,'indexed')
  assert.equal(storybook.freshness,'unknown')
  assert.equal(storybook.verification,'not-run')
  assert.deepEqual(storybook.sourceWithoutIndex,['ui/other/Card.stories.tsx'])
  const [index] = storybook.indexes
  assert.deepEqual(index.ids,['demo','orphan'])
  assert.equal(index.unmatched,1)
  assert.equal(index.docs,1)
  assert.equal(index.tests,1)
  assert.doesNotMatch(JSON.stringify(storybook), /HIDDEN/)
  put('ui/storybook-static/index.json',JSON.stringify({v:4, entries:{...entries, bad:{}}}))
  const invalid = read()
  assert.equal(invalid.storybook.state,'invalid-index')
  assert.equal(invalid.stats.indexedStories,0)
  assert.equal(invalid.storybook.sourceWithoutIndex.length,2)
})

test('excludes private, generated, hardlinked and symlinked inputs', t => {
  const {put, root, read} = project(t)
  const before = read()
  const source = put('credentials/index.json','HIDDEN')
  put('.design-loop/init.json')
  put('node_modules/foo/package.json')
  put('secret.rs')
  put('.storybook/preview.local.ts')
  put('private/demo.stories.tsx')
  symlinkSync(dirname(source), join(root,'storybook-static'),'dir')
  symlinkSync(source,join(root,'link.rs'))
  linkSync(source,join(root,'hard.rs'))
  const after = read()
  assert.deepEqual(after.backend,{})
  assert.equal(after.storybook.state, 'not-detected')
  assert.equal(before.digest,after.digest)
  assert.ok(after.limits.some(s => /links skipped/i.test(s)))
  assert.doesNotMatch(JSON.stringify(after),/HIDDEN|credentials|private|secret/)
})

test('oversize and malformed metadata report partial evidence and preserve file counts', t => {
  const {put, read} = project(t)
  put('package.json','{"HIDDEN"')
  put('service.py','x'.repeat(1024*1024+1))
  const result = read()
  assert.equal(result.backend.Python,1)
  assert.ok(result.limits.some(s => /size/i.test(s)))
  assert.ok(result.limits.some(s => /manifest/i.test(s)))
  assert.doesNotMatch(JSON.stringify(result),/HIDDEN/)
})

test('recognizes v4 inventory even when two packages share a story filename', t => {
  const {put, read} = project(t)
  for (const dir of ['apps/a', 'apps/b']) {
    put(dir + '/Button.stories.tsx', 'export const Ready = {}')
    put(dir + '/storybook-static/index.json', JSON.stringify({v:4, entries:{
      'button--ready': {id:'button--ready', type:'story', importPath: './Button.stories.tsx'},
    }}))
    put(dir + '/storybook-static/unused.rs')
  }
  const result = read()
  assert.equal(result.stats.indexedStories,2)
  assert.equal(result.stats.backendFiles,0)
  assert.deepEqual(result.storybook.sourceWithoutIndex,[])
  const digest = result.digest
  put('apps/a/storybook-static/index.json', JSON.stringify({v:4,entries:{}}))
  const changed = read()
  assert.notEqual(changed.digest,digest)
  assert.deepEqual(changed.storybook.sourceWithoutIndex,['apps/a/Button.stories.tsx'])
})
