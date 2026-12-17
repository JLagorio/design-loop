import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import axe from 'axe-core';
import { chromium } from 'playwright';
import { preview } from 'vite';

export const ids = ['ready', 'blocked', 'empty', 'cancel', 'error', 'success', 'undo'];
export const viewports = [{ width: 1280, height: 800 }, { width: 375, height: 812 }];
const id = key => 'repair-desk-technician-assignment--' + key;
const options = {
  colorScheme: 'light', reducedMotion: 'reduce', locale: 'en-US',
  timezoneId: 'UTC', deviceScaleFactor: 1, serviceWorkers: 'block',
};

export async function withPreview(check) {
  const server = await preview({
    root: fileURLToPath(new URL('.', import.meta.url)),
    configFile: false,
    build: { outDir: 'storybook-static' },
    preview: { host: '127.0.0.1', port: 0, open: false },
  });
  let browser;
  try {
    const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
    const index = await (await fetch(origin + '/index.json')).json();
    const stories = Object.values(index.entries).filter(entry => entry.type === 'story');
    assert.deepEqual(stories.map(entry => entry.id).sort(), ids.map(id).sort());

    browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
      // A dialog can paint between play steps. Redraw whole tiles so the same final
      // view does not inherit edge pixels from a partially repainted backdrop.
      args: ['--disable-partial-raster'],
    });
    const errors = [];
    let page;
    async function open(key, viewport = viewports[0]) {
      assert(ids.includes(key), 'Unknown story ' + key);
      await page?.close();
      // browser.newPage creates a separate context, so cookies and storage cannot carry over.
      page = await browser.newPage({ ...options, viewport });
      page.setDefaultTimeout(10000);
      page.on('pageerror', error => errors.push(key + ' ' + error.message));
      page.on('console', message => {
        if (message.type() === 'error') errors.push(key + ' ' + message.text());
      });
      page.on('response', response => {
        if (response.status() >= 400) errors.push(key + ' HTTP ' + response.status() + ' ' + response.url());
      });
      page.on('requestfailed', request => errors.push(key + ' request failed ' + request.url()));
      await page.route('**/*', route =>
        new URL(route.request().url()).origin === origin ? route.continue() : route.abort()
      );
      await page.goto(origin + '/iframe.html?viewMode=story&id=' + id(key));
      const played = page.locator('[data-play-result]');
      await played.waitFor({ state: 'attached' });
      assert.equal(await played.getAttribute('data-play-result'), 'passed', key + ' play failed');
      assert(await page.locator('article.repair').isVisible(), key + ' did not render');
      await page.evaluate(() => document.fonts.ready.then(() => true));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        key + ' exceeds the viewport');
      return page;
    }
    try {
      await check({ open, environment: { chromium: browser.version(), platform: process.platform, ...options } });
    } catch (error) {
      if (errors.length) console.error(errors.join('\n'));
      throw error;
    }
    assert.equal(errors.length, 0, errors.join('\n'));
  } finally {
    await browser?.close();
    await server.close();
  }
}

export async function auditCard(page) {
  await page.addScriptTag({ content: axe.source });
  const result = await page.locator('article.repair').evaluate(async card => {
    const { passes, violations, incomplete } = await window.axe.run(card);
    return {
      passes: passes.length,
      violations: violations.map(rule => ({
        rule: rule.id,
        issues: rule.nodes.map(node => ({ target: node.target, reason: node.failureSummary })),
      })),
      incomplete: incomplete.map(rule => rule.id),
    };
  });
  assert(result.passes > 0, 'No axe rules passed. Verify the rendered component and scope.');
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await withPreview(async ({ open }) => {
    const failures = [];
    console.log('axe-core', axe.version, 'scope article.repair');
    for (const viewport of viewports) {
      for (const key of ids) {
        const page = await open(key, viewport);
        const label = viewport.width + ' ' + id(key);
        const result = await auditCard(page);
        console.log('PASS play', label, '| axe', result.passes, 'passed,', result.violations.length, 'violations');
        if (result.incomplete.length) console.warn('Review manually', label, result.incomplete.join(', '));
        if (result.violations.length) failures.push({ label, violations: result.violations });
      }
    }
    assert.equal(failures.length, 0, JSON.stringify(failures, null, 2));
  });
}
