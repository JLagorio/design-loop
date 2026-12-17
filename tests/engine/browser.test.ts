import assert from 'node:assert/strict';
import { cp, link, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import test, { type TestContext } from 'node:test';
import { inspect } from '../../packages/browser/index.js';
import { evidencePaths, evidence, difference, type Matrix } from '../../packages/browser/snapshots.js';
import { inventory, pathIn } from '../../packages/browser/static.js';

async function temporary(t: TestContext, root = tmpdir()) {
  const dir = await mkdtemp(join(root, 'browser-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('indexes runnable Storybook entries only and validates exact selections', async t => {
  const build = await temporary(t);
  const entries = {
    'docs--docs': { type: 'docs', id: 'docs--docs' },
    'menu--test': { type: 'story', subtype: 'test', id: 'menu--test' },
    'menu--open': { type: 'story', subtype: 'story', id: 'menu--open', tags: ['play-fn'] },
    'menu--closed': { type: 'story', id: 'menu--closed' },
  };
  await writeFile(join(build, 'iframe.html'), '');
  await writeFile(join(build, 'index.json'), JSON.stringify({ v: 5, entries }));
  assert.deepEqual((await inventory(build)).map(t => [t.id, t.hasPlay]), [['menu--closed', false], ['menu--open', true]]);
  assert.deepEqual((await inventory(build, ['menu--open'])).map(t => t.id), ['menu--open']);
  await assert.rejects(inventory(build, ['missing']), /Unknown/);
  await assert.rejects(inventory(build, ['menu--open', 'menu--open']), /unique/);
  await assert.rejects(inventory(build, ['menu--open'], 'index.html'), /either/);
  await writeFile(join(build, 'index.json'), '{"v":4,"entries":{}}');
  await assert.rejects(inventory(build), /one or more/);
});

test('rejects invalid inputs before launching Chromium or resolving installed tools', async t => {
  const root = await temporary(t);
  const build = join(root, 'dist');
  await mkdir(build);
  await writeFile(join(build, 'index.html'), 'test');
  for (const input of ['../file', '/var', './', 'dist/..', '']) {
    await assert.rejects(pathIn(root, input, 'directory'));
  }
  await symlink(build, join(root, 'link'), 'dir');
  await assert.rejects(pathIn(root, 'link/index.html', 'file'), /Symbolic/);
  await writeFile(join(root, 'secret'), 'private');
  await link(join(root, 'secret'), join(build, 'alias'));
  await assert.rejects(pathIn(build, 'alias', 'file'), /file type/);
  await assert.rejects(inventory(build, undefined, '../secret.html'), /public HTML/);
  await assert.rejects(inspect(root, { widths: [375, 375] }), /unique/);
  await assert.rejects(inspect(root, { timeoutMs: -10 }), /timeout/);
  await assert.rejects(inspect(root, { html: 'index.html', build: 'dist' }), /project-local dependency/);
  await assert.rejects(evidencePaths(root, build, 'dist/result'), /outside/);
  await assert.rejects(evidencePaths(root, build, 'link/result'), /Symbolic/);
  await assert.rejects(evidencePaths(root, build, undefined, 'base'), /capture/);
  await mkdir(join(root, 'base'));
  await assert.rejects(evidencePaths(root, build, 'base/replacement', 'base'), /outside/);
});

test('evidence directories are exclusive and baseline hashes and case matrices are checked', async t => {
  const project = await temporary(t);
  const source = join(project, 'base');
  const destination = join(project, 'candidate');
  const matrix: Matrix = {
    ids: ['menu--open'], widths: [375], height: 812, platform: 'test', chromium: 'a', engine: 1, mode: 'storybook',
  };
  const base = await evidence({ destination: source }, matrix);
  await assert.rejects(base.finish(), /incomplete/);
  const shot = await base.record(matrix.ids[0], 375, Buffer.from('test'));
  await base.finish();
  await assert.rejects(evidence({ destination: source }, matrix), /EEXIST/);
  await assert.rejects(evidence({ source, destination }, { ...matrix, chromium: 'b' }), /environment/);
  await writeFile(join(source, shot.name), 'replaced');
  await assert.rejects(evidence({ source, destination }, matrix), /differs from manifest/);
  assert.deepEqual(await readdir(project), ['base']);
});

test('allows tiny edge noise only when both pixel count and intensity are within tolerance', () => {
  class Pixels {
    width = 33;
    height = 1;
    data = Buffer.alloc(33 * 4);
    static sync = { read: () => new Pixels(), write: (p: Pixels) => p.data };
  }
  const before = new Pixels();
  const after = new Pixels();
  after.data.fill(8, 0, 32 * 4);
  assert.equal(difference(before, after, Pixels).changed, false);
  after.data[0] = 9;
  assert.equal(difference(before, after, Pixels).changed, true);
  after.data.fill(1);
  assert.equal(difference(before, after, Pixels).changed, true);
});

test('a late journey completion cannot change the failed step while closing the browser', async t => {
  const project = await temporary(t);
  await mkdir(join(project, 'dist'));
  await writeFile(join(project, 'dist/index.html'), '<main>Fixture</main>');
  await writeFile(join(project, 'steps.json'), JSON.stringify({
    version: 1, steps: [{ press: 'Escape' }, { visible: { testId: 'private-identifier' } }],
  }));
  // A pending operation resolves only after the deadline wins and starts
  // closing the context. No race between two wall-clock sleeps is involved.
  const driver = join(project, 'node_modules/playwright-core');
  await mkdir(driver, { recursive: true });
  await writeFile(join(driver, 'index.js'), `
    exports.chromium = { launch: async () => ({
      close() {},
      newContext({viewport:{width}}) {
        let finish, onError;
        const pending = new Promise(resolve => { finish = resolve; });
        const page = {
          setDefaultTimeout() {}, goto() {}, keyboard: { press() {} },
          on(event, callback) { if (event === 'pageerror') onError = callback; },
          getByTestId(id) {
            return { waitFor() {
              if (width === 1280) return pending;
              if (width === 375) throw Object.assign(Error(id), {name: 'TimeoutError'});
              if (width === 480) throw Error(id);
            } };
          },
          locator() { return { waitFor: () => pending }; },
        };
        return {
          routeWebSocket() {}, route() {}, newPage: () => page, on() {},
          async close() {
            finish();
            onError(Error('late exception'));
            await new Promise(resolve => setImmediate(resolve));
          },
        };
      },
    }) };
  `);
  const report = await inspect(project, {
    build: 'dist', html: 'index.html', journey: 'steps.json', widths: [1280, 375, 480, 720], timeoutMs: 30,
  });
  assert.equal(report.ok, false);
  assert.deepEqual(report.findings.map(f => f.rule), ['journey.timeout', 'journey.timeout', 'journey.failed', 'browser.timeout']);
  assert.doesNotMatch(JSON.stringify(report), /private-identifier|late exception/);
  for (const [i, item] of report.cases.entries()) {
    assert.equal(item.ok, false);
    // At 720px the journey finished. A subsequent page check timed out.
    const complete = item.width === 720;
    assert.equal(item.journey?.passed, complete);
    assert.deepEqual(item.journey?.steps, [{ action: 'press', passed: true }, { action: 'visible', passed: complete }]);
    if (!complete) assert.match(report.findings[i].message, /step 2 \(visible\)/);
  }
});

const fixture = process.env.BROWSER_FIXTURE && resolve(process.env.BROWSER_FIXTURE);
const integration = { skip: !fixture && 'Set BROWSER_FIXTURE to a built copy of examples/storybook' };
const ready = 'repair-desk-technician-assignment--ready';

test('real Storybook plays, axe, screenshots and mobile-only regression', integration, async t => {
  const root = fixture!;
  const dir = await temporary(t, root);
  const build = relative(root, join(dir, 'static'));
  await cp(join(root, 'storybook-static'), join(root, build), { recursive: true });
  const options = { build, ids: [ready], axe: true };
  const baseline = relative(root, join(dir, 'base'));
  const first = await inspect(root, { ...options, capture: baseline });
  assert.equal(first.ok, true, JSON.stringify(first.findings));
  assert.deepEqual(first.cases.map(c => [c.width, c.play, c.axe]), [[375, 'passed', 'passed'], [1280, 'passed', 'passed']]);
  const repeat = await inspect(root, { ...options, baseline, capture: relative(root, join(dir, 'repeat')) });
  assert.equal(repeat.ok, true, JSON.stringify(repeat.findings));
  const html = join(root, build, 'iframe.html');
  const original = await readFile(html, 'utf8');
  await writeFile(html, original.replace('</head>', '<style>.repair { min-width: 480px !important }</style></head>'));
  const changed = await inspect(root, { ...options, baseline, capture: relative(root, join(dir, 'changed')) });
  assert.equal(changed.ok, false);
  assert.deepEqual(changed.findings.filter(f => f.rule === 'layout.overflow').map(f => f.width), [375]);
  assert.ok(changed.findings.some(f => f.rule === 'visual.changed' && f.width === 375));
  assert.equal(changed.cases.find(c => c.width === 1280)?.ok, true, JSON.stringify(changed.findings));
  assert.ok(!(await readdir(join(dir, 'changed'))).includes('manifest.json'));

  // Reject a real Storybook assertion failure, even though the component has rendered.
  await writeFile(html, original);
  const assets = join(root, build, 'assets');
  const chunk = (await readdir(assets)).find(name => name.startsWith('assignment.stories-') && name.endsWith('.js'));
  assert.ok(chunk);
  const js = join(assets, chunk);
  const script = await readFile(js, 'utf8');
  assert.match(script, /Requires Bodies/);
  await writeFile(js, script.replace('Requires Bodies', 'Impossible assertion'));
  const broken = await inspect(root, { build, ids: [ready], widths: [375] });
  assert.equal(broken.ok, false);
  assert.equal(broken.cases[0].play, 'failed', JSON.stringify(broken.findings));

  // A missing implementation must not become a passing interaction.
  await writeFile(js, script.replaceAll('play:', 'unusedPlay:'));
  const stale = await inspect(root, { build, ids: [ready], widths: [375] });
  assert.equal(stale.ok, false, JSON.stringify(stale));
  assert.equal(stale.cases[0].play, 'unverified');
  const indexFile = join(root, build, 'index.json');
  const index = JSON.parse(await readFile(indexFile, 'utf8'));
  index.entries[ready].tags = [];
  await writeFile(indexFile, JSON.stringify(index));
  const staticOnly = await inspect(root, { build, ids: [ready], widths: [375] });
  assert.equal(staticOnly.ok, true, JSON.stringify(staticOnly.findings));
  assert.equal(staticOnly.cases[0].play, 'not-defined');
  assert.ok(staticOnly.findings.some(f => f.rule === 'storybook.no-play' && f.severity === 'warning'));
});

test('real static HTML rejects unnamed controls, inaccessible assets and external requests', integration, async t => {
  const root = fixture!;
  const dir = await temporary(t, root);
  await writeFile(join(dir, 'page.html'), '<button aria-label="Close"></button>');
  const first = await inspect(root, { build: relative(root, dir), html: 'page.html' });
  assert.equal(first.ok, true, JSON.stringify(first.findings));
  assert.deepEqual(await readdir(dir), ['page.html']);
  await writeFile(join(dir, 'page.html'), `
    <html lang="en"><title>Example</title><main>
    <button aria-label="Save"></button><button></button>
    <script>fetch('https://example.invalid/test').catch(() => {}); fetch('hidden');</script>
    </main></html>`);
  await symlink(join(root, 'package.json'), join(dir, 'hidden'));
  const report = await inspect(root, { build: relative(root, dir), html: 'page.html', widths: [390], axe: true });
  assert.equal(report.ok, false);
  assert.equal(report.cases[0].play, 'not-applicable');
  assert.equal(report.cases[0].axe, 'failed');
  for (const rule of ['a11y.unnamed', 'network.blocked', 'asset.missing', 'axe.button-name']) {
    assert.ok(report.findings.some(f => f.rule === rule), JSON.stringify(report.findings));
  }
});

test('empty layout and transparent content cannot certify a browser baseline', integration, async t => {
  const root = fixture!;
  const dir = await temporary(t, root);
  const dist = join(dir, 'dist');
  await mkdir(dist);
  const options = { build: relative(root, dist), html: 'index.html', widths: [375] };
  const page = join(dist, options.html);
  for (const [name, markup] of [
    ['empty', '<main style="min-height:100vh"></main>'],
    ['hidden', '<main style="opacity:0"><h1>Loading</h1></main>'],
    ['nested', '<div style="opacity:0"><section><button aria-label="Save"></button></section></div>'],
  ]) {
    await writeFile(page, '<html lang="en"><title>Example</title>' + markup + '</html>');
    const capture = relative(root, join(dir, name));
    const result = await inspect(root, { ...options, axe: name === 'hidden', capture });
    assert.equal(result.ok, false, JSON.stringify(result));
    assert.ok(result.findings.some(f => f.rule === 'browser.empty'), JSON.stringify(result));
    assert.ok(!(await readdir(join(root, capture))).includes('manifest.json'));
  }
  for (const markup of [
    '<main>Visible content</main>',
    '<svg width="60" height="60"><circle cx="30" cy="30" r="25" /></svg>',
  ]) {
    await writeFile(page, markup);
    const result = await inspect(root, options);
    assert.equal(result.ok, true, JSON.stringify(result));
  }
});
