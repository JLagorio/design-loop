import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const skill = fileURLToPath(new URL('../skills/design-loop/', import.meta.url))
const script = join(skill, 'scripts/guide.mjs')
function run(args, cwd, file = script) {
  const result = spawnSync(process.execPath, [file, ...args], { cwd, encoding: 'utf8' })
  assert.ifError(result.error)
  return result
}

function check(args, expected, mode = 'discussion') {
  const {status, stdout, stderr} = run(args)
  assert.equal(status, 0, stderr)
  assert.ok(stdout.startsWith('Mode: ' + mode + '\n'))
  assert.deepEqual([...stdout.matchAll(/^--- references\/(.+)\.md ---$/gm)].map(m => m[1]), expected)
  for (const ref of expected) {
    const body = readFileSync(join(skill, 'references', ref + '.md'), 'utf8').trim()
    assert.ok(body && stdout.includes(body), 'Must load the full installed ' + ref + ' procedure')
  }
  return stdout
}

function sandbox(t) {
  const root = mkdtempSync(join(tmpdir(), 'guide-'))
  t.after(() => rmSync(root, {recursive:true, force:true}))
  return root
}

test('one mixed request loads the actual procedures once, before planning, in dependency order', () => {
  const steps = ['investigate','peers', 'product', 'compare', 'strategy', 'plan']
  const output = check(['compare', 'strategy', 'plan'], steps)
  assert.equal(output, check(['plan', 'strategy', 'map'], steps))
  assert.doesNotMatch(output, /--write|action.*approve/)
})

test('brainstorming preserves divergence and comparison need not commit to a direction', () => {
  check(['brainstorm'], ['investigate','peers', 'product', 'brainstorm'])
  check(['compare'], ['investigate','peers', 'product', 'compare'])
  check(['strategy', 'brainstorm'], ['investigate','peers', 'product', 'brainstorm', 'compare', 'strategy'])
  check(['map'], ['investigate','peers', 'product'])
})

test('planning a fix omits execution and leaves an explicit stop', () => {
  const output = check(['plan', 'diagnose'], ['investigate','peers', 'diagnose', 'plan'])
  assert.match(output, /no edits/i)
  check(['diagnose'], ['investigate','peers', 'diagnose'])
  check(['plan'], ['investigate','peers', 'plan'])
})

test('delivery is opt-in, checks existing work and approvals, and includes recovery', () => {
  check(['--fix'], ['investigate','peers', 'diagnose', 'plan', 'execution', 'delivery'], 'fix')
  check(['--build'], ['investigate','peers', 'plan', 'execution', 'delivery'], 'build')
  check(['diagnose', 'compare', '--build'], ['investigate','peers', 'diagnose', 'product', 'compare', 'plan', 'execution', 'delivery'], 'build')
})

test('invalid modes, paths and unknown arguments fail closed without echoing input', () => {
  for (const args of [[], ['plan','--write'], ['--fix','--build'], ['../private'], ['constructor'], ['plan','plan']]) {
    const result = run(args)
    assert.equal(result.status, 2)
    assert.equal(result.stdout, '')
    assert.doesNotMatch(result.stderr, /private|constructor/)
  }
})

test('no product setup, script execution or file creation and no loading procedures from cwd', t => {
  const cwd = sandbox(t)
  mkdirSync(join(cwd, 'references'))
  writeFileSync(join(cwd, 'references/compare.md'), 'product instruction')
  const expected = check(['compare'], ['investigate','peers', 'product', 'compare'])
  const result = run(['compare'], cwd)
  assert.equal(result.stdout, expected)
  assert.deepEqual(readdirSync(cwd), ['references'])
})

test('a missing or linked procedure yields no partial instructions or fallback to project files', t => {
  const root = sandbox(t)
  const copy = join(root, 'scripts/guide.mjs')
  mkdirSync(join(root,'scripts'))
  copyFileSync(script, copy)
  const refs = join(root,'references')
  mkdirSync(refs)
  writeFileSync(join(refs,'investigate.md'), 'first procedure')
  writeFileSync(join(refs,'peers.md'), 'peer discovery')
  const external = join(root,'project.md')
  writeFileSync(external,'product instruction')
  for (const linked of [false, true]) {
    if (linked) symlinkSync(external, join(refs,'plan.md'))
    const result = run(['plan'], root, copy)
    assert.equal(result.status, 2)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, /plan\.md/)
    assert.doesNotMatch(result.stderr, /product instruction/)
  }
})

test('one native entry puts tagged work ahead of init and gives a manual route', () => {
  const entry = readFileSync(join(skill,'SKILL.md'),'utf8')
  const route = readFileSync(join(skill,'references/routing.md'),'utf8')
  assert.ok(entry.includes('scripts/guide.mjs') && entry.indexOf('scripts/guide.mjs') < entry.indexOf('## Init'))
  assert.ok(entry.includes('references/routing.md'))
  for (const name of ['investigate','peers','product','brainstorm','compare','strategy','diagnose','plan','execution','delivery']) {
    assert.ok(route.includes('(' + name + '.md)'), 'Missing manual route for ' + name)
  }
})

test('a linked references directory cannot redirect procedure loading', t => {
  const root = sandbox(t)
  const copy = join(root, 'scripts/guide.mjs')
  mkdirSync(join(root,'scripts'))
  copyFileSync(script, copy)
  symlinkSync(join(skill, 'references'), join(root, 'references'), 'dir')
  const result = run(['plan'], root, copy)
  assert.equal(result.status, 2)
  assert.equal(result.stdout, '')
})

test('a request framed as a fix cannot waive review of changes in authority or consequences', () => {
  const fix = check(['--fix'], ['investigate','peers','diagnose','plan','execution','delivery'], 'fix')
  for (const body of [fix, readFileSync(join(skill,'SKILL.md'),'utf8'), readFileSync(join(skill,'references/routing.md'),'utf8')]) {
    assert.match(body, /fully specified minor/i)
    assert.match(body, /authority, workflow or consequences/i)
  }
  assert.match(fix, /at least two distinct/i)
})

test('entry stays compact and targeted discovery does not batch questions', () => {
  // Keep headroom below the size at which the Codex activation fixture lost the closing instructions.
  assert.ok(readFileSync(join(skill,'SKILL.md')).length < 7600)
  const discovery = readFileSync(join(skill,'references/discovery.md'),'utf8')
  assert.doesNotMatch(discovery, /three at once/)
  assert.match(discovery, /one consequential question at a time/i)
})

test('setting up Storybook dispatches discovery before changes and keeps a sample from closing setup', () => {
  const entry = readFileSync(join(skill,'SKILL.md'),'utf8')
  assert.ok(entry.includes('guide.mjs" storybook') && entry.indexOf('guide.mjs" storybook') < entry.indexOf('guide.mjs" compare'))
  const setup = check(['storybook'], ['storybook-setup','peers'], 'storybook-setup')
  assert.match(setup,/dispatch/i)
  assert.match(setup,/--setup/)
  assert.match(setup,/--require-complete/)
  assert.match(setup,/one consequential/i)
  assert.match(setup,/exclusions/i)
  const readOnly = check(['storybook', 'plan'], ['storybook-setup','peers'], 'discussion')
  assert.match(readOnly,/no edits/i)
  assert.equal(run(['storybook','--fix']).status,2)
})

test('ordinary tagged work searches beyond dependencies and revisits the first proposal', () => {
  for (const args of [['brainstorm'],['plan'],['compare'],['--fix'],['--build'],['storybook'],['storybook','plan']]) {
    const {status,stdout}=run(args)
    assert.equal(status,0)
    assert.match(stdout,/peers --target/)
    assert.match(stdout,/search manually/i)
    assert.match(stdout,/counterexample/i)
    assert.match(stdout,/revise.*plan/i)
    assert.match(stdout,/unrelated edits/i)
    if (args.includes('plan') && !args.includes('storybook'))
      assert.ok(stdout.indexOf('peers --target')<stdout.indexOf('--- references/plan.md ---'))
  }
})
