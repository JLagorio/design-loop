import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../skills/design-loop/scripts/storybook.mjs', import.meta.url));
const indexFile = 'storybook-static/index.json';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'storybook inventory '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function add(name, content = '') {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  function run(...args) {
    return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: root });
  }
  function read(status, ...args) {
    const result = run('--root', root, '--json', ...args);
    assert.equal(result.status, status, result.stderr);
    return JSON.parse(result.stdout);
  }
  return { root, add, run, read };
}

function story(id, importPath, extras = {}) {
  return [id, { id, type: 'story', title: 'Example', name: 'Example', importPath, ...extras }];
}

test('empty greenfield audit makes no files and distinguishes unknown from empty', t => {
  const { root, read, run, add } = fixture(t);
  const before = read(0);
  assert.equal(before.index, null);
  assert.equal(before.verification, 'not-run');
  assert.deepEqual(before.source.storyFiles, []);
  assert.match(run().stdout, /No index supplied/);
  assert.deepEqual(readdirSync(root), []);
  add(indexFile, '{"v":4,"entries":{}}');
  assert.deepEqual(read(0, '--index', indexFile).index.stories, []);
  assert.equal(run('--expect', 'notice--ready').status, 2);
});

test('finds framework files without running hooks, importing config or leaking command contents', t => {
  const { root, add, read } = fixture(t);
  const bomb = 'require("node:fs").writeFileSync("ran", "bad")';
  add('apps/site/.storybook/main.cjs', bomb);
  add('apps/site/.storybook/preview.tsx', bomb);
  add('apps/site/package.json', JSON.stringify({
    scripts: { dev: 'storybook dev --secret private-value', postinstall: bomb },
    devDependencies: { '@storybook/react-vite': 'private-value', 'storybook': 'private-value' },
  }));
  for (const name of ['Button.tsx', 'Button.stories.tsx', 'message.component.ts',
    'message.story.ts', 'Choice.vue', 'Notice.svelte', 'Ignored.test.tsx']) add('lib/' + name, bomb);
  for (const name of ['node_modules', 'dist', '.git', '.design-loop', 'storybook-static']) {
    add(name + '/Bogus.stories.js');
    add(name + '/package.json', 'not valid JSON');
  }
  const report = read(0);
  assert.deepEqual(report.source.configFiles, ['apps/site/.storybook/main.cjs', 'apps/site/.storybook/preview.tsx']);
  assert.deepEqual(report.source.packages, [{ file: 'apps/site/package.json',
    dependencies: ['@storybook/react-vite', 'storybook'], scripts: ['dev'] }]);
  assert.deepEqual(report.source.storyFiles, ['lib/Button.stories.tsx', 'lib/message.story.ts']);
  assert.deepEqual(report.source.possibleGaps, ['lib/Choice.vue', 'lib/Notice.svelte']);
  assert.doesNotMatch(JSON.stringify(report), /private-value/);
  assert.equal(existsSync(join(root, 'ran')), false);
});

test('monorepo imports match exact paths only, docs and test-only IDs cannot satisfy required states', t => {
  const { add, read } = fixture(t);
  add('apps/ui/src/Choice.stories.ts');
  add('apps/docs/src/Choice.stories.ts');
  add('packages/lib/Alert.stories.svelte');
  const entries = Object.fromEntries([
    story('choice--empty', '.\\src\\Choice.stories.ts'),
    story('choice--busy', './src/Choice.stories.ts', { subtype: 'story' }),
    story('choice--docs', './Guide.mdx', { type: 'docs' }),
    story('choice--test', './src/Choice.stories.ts', { subtype: 'test' }),
    story('alert--busy', '../../packages/lib/Alert.stories.svelte'),
    story('virtual--example', 'virtual:generated'),
  ]);
  const bytes = JSON.stringify({ v: 5, entries });
  const file = 'apps/ui/' + indexFile;
  add(file, bytes);
  const args = ['--index', file, '--base', 'apps/ui', '--expect', 'choice--busy'];
  const { index } = read(0, ...args);
  assert.equal(index.sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.equal(index.stories.length, 4);
  assert.deepEqual(index.docs, ['choice--docs']);
  assert.deepEqual(index.tests, ['choice--test']);
  assert.deepEqual(index.unmatchedStoryImports, ['virtual:generated']);
  assert.deepEqual(index.sourceWithoutIndexedStory, ['apps/docs/src/Choice.stories.ts']);
  assert.deepEqual(index.missingExpected, []);
  const { index: missing } = read(1, ...args, '--expect', 'choice--docs', '--expect',
    'choice--test', '--expect', 'choice--failed', '--expect', 'choice--failed');
  assert.deepEqual(missing.missingExpected, ['choice--docs', 'choice--failed', 'choice--test']);
});

test('invalid inputs and unknown index formats fail visibly', t => {
  const { add, run } = fixture(t);
  for (const content of ['private-value', '{"v":3,"stories":{}}', '{"v":5,"entries":[]}',
    '{"v":5,"entries":{"a":{"type":"story","id":"b","importPath":"./a.ts"}}}',
    '{"v":5,"entries":{"a":{"type":"story","id":"a"}}}']) {
    add(indexFile, content);
    const result = run('--index', indexFile);
    assert.equal(result.status, 2);
    assert.doesNotMatch(result.stderr, /private-value/);
    assert.equal(result.stdout, '');
  }
  for (const args of [['--bogus'], ['--root', ''], ['--index', 'missing'],
    ['--base', 'src'], ['--index', '../external.json'], ['--index', 'https://example.com/index.json']]) {
    assert.equal(run(...args).status, 2, args.join(' '));
  }
});

test('skips linked source trees and rejects linked index paths', { skip: process.platform === 'win32' }, t => {
  const { root, add, run, read } = fixture(t);
  add('dist/Hidden.stories.jsx');
  add('dist/index.json', '{"v":5,"entries":{}}');
  symlinkSync('dist', join(root, 'link'));
  symlinkSync('dist/Hidden.stories.jsx', join(root, 'Public.stories.jsx'));
  const { source } = read(0);
  assert.deepEqual(source.storyFiles, []);
  assert.equal(source.skippedSymlinks, 2);
  assert.equal(run('--index', 'link/index.json').status, 2);
  assert.equal(run('--root', 'link').status, 2);
});
