import { createHash } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { Browser, Page, chromium } from 'playwright-core';
import { loadJourney, replay, type Journey, type JourneyResult } from './journey.js';
import { compareWidths, linkHints, measurements, type Visual, type Responsive } from './visual.js';
import { evidence, evidencePaths, type PngCodec } from './snapshots.js';
import { inventory, origin, pathIn, serve, within, type Target } from './static.js';

export interface BrowserOptions {
  build?: string;
  html?: string;
  ids?: string[];
  widths?: number[];
  timeoutMs?: number;
  axe?: boolean;
  capture?: string;
  baseline?: string;
  keyboard?: boolean;
  storyChecks?: boolean;
  journey?: string;
}
export interface BrowserFinding {
  rule: string;
  severity: 'error' | 'warning' | 'info';
  file: string;
  line: number;
  id: string;
  width: number;
  message: string;
  selector?: string;
}
export interface BrowserCase {
  id: string;
  width: number;
  ok: boolean;
  play: 'passed' | 'failed' | 'not-defined' | 'unverified' | 'not-applicable';
  axe: 'passed' | 'failed' | 'skipped' | 'unverified';
  screenshot?: string;
  viewportDigest?: string;
  changedPixels?: number;
  maxDelta?: number;
  storySourceHint?: string;
  journey?: JourneyResult;
  visual?: Visual;
}
export interface BrowserReport {
  ok: boolean;
  cases: BrowserCase[];
  findings: BrowserFinding[];
  limits: string[];
  responsive: Responsive[];
}

type StoryWindow = Window & {
  __STORYBOOK_PREVIEW__?: {
    currentRender?: { phase?: string; story?: { id?: string; playFunction?: unknown } };
  };
  __STORYBOOK_ADDONS_CHANNEL__?: {
    last(event: string): [{ storyId: string; status: string }] | undefined;
  };
};
type AxeWindow = Window & {
  axe: {
    run(element: Element | Document): Promise<{
      passes: unknown[];
      violations: { id: string; help: string; nodes: { target: string[] }[] }[];
      incomplete: { id: string }[];
    }>;
  };
};
type Report = (rule: string, message: string, severity?: BrowserFinding['severity'], target?:{selector:string}) => void;

function dependency<T>(project: string, names: string[]): T {
  const load = createRequire(join(project, 'package.json'));
  for (const name of names) {
    let entry: string;
    try {
      entry = load.resolve(name);
    } catch {
      continue;
    }
    if (within(join(project, 'node_modules'), entry)) return load(entry) as T;
  }
  throw new Error('Missing project-local dependency: ' + names.join(' or '));
}

async function waitForStory(page: Page, target: Target, result: BrowserCase, report: Report) {
  // A mounted component can still be mid-play. Wait for Storybook's terminal lifecycle event.
  const ready = await page.waitForFunction(id => {
    const storybook = window as StoryWindow;
    const render = storybook.__STORYBOOK_PREVIEW__?.currentRender;
    const events = storybook.__STORYBOOK_ADDONS_CHANNEL__;
    const done = events?.last?.('storyFinished')?.[0];
    const failed = document.body.matches('.sb-show-errordisplay,.sb-show-nopreview')
      || render?.phase === 'errored' || !!events?.last?.('playFunctionThrewException');
    const finished = done?.storyId === id || (render?.story?.id === id && render?.phase === 'finished');
    if (!failed && !finished) return false;
    return {
      failed: failed || (done?.storyId === id && done.status !== 'success'),
      hasPlay: typeof render?.story?.playFunction === 'function',
      success: done?.storyId === id && done.status === 'success',
    };
  }, target.id);
  const status = await ready.jsonValue();
  if (!status) throw new Error('Storybook did not finish');
  if (status.failed) {
    result.play = (status.hasPlay || target.hasPlay) ? 'failed' : 'unverified';
    report('storybook.failed', 'Storybook reported a failed render, play or assertion');
    return false;
  }
  if (status.hasPlay && status.success) {
    result.play = 'passed';
  } else if (target.hasPlay || status.hasPlay) {
    report('storybook.unverified', 'Could not verify execution of the declared play function');
  } else {
    result.play = 'not-defined';
    report('storybook.no-play', 'No play function detected. Only the rendered state was checked.', 'warning');
  }
  return true;
}

async function accessibility(page: Page, scope: string, source: string, item: BrowserCase, report: Report) {
  await page.addScriptTag({ content: source });
  const checks = await page.evaluate(async selector => {
    const root = selector ? document.querySelector(selector) : document;
    if (!root) throw new Error('Cannot find accessibility scope');
    const audit = await (window as unknown as AxeWindow).axe.run(root);
    return {
      passes: audit.passes.length,
      violations: audit.violations.map(rule => ({
        id: rule.id, help: rule.help, count: rule.nodes.length,
      })),
      incomplete: audit.incomplete.map(rule => rule.id),
    };
  }, scope);
  item.axe = checks.passes && !checks.violations.length ? 'passed' : 'failed';
  if (!checks.passes) report('axe.empty', 'No axe rules passed. Check the rendered scope.');
  for (const rule of checks.violations) {
    report('axe.' + rule.id, rule.help + ' (' + rule.count + ' affected)');
  }
  if (checks.incomplete.length) report('axe.incomplete', 'Review manually: ' + checks.incomplete.join(', '), 'warning');
}

const height = 812;
const roles = ['button', 'link', 'checkbox', 'radio', 'switch', 'textbox', 'searchbox', 'combobox',
  'slider', 'spinbutton', 'listbox', 'tab', 'menuitem'] as const;

async function runCase(
  browser: Browser, build: string, target: Target, item: BrowserCase, timeout: number,
  publish: Report, story: boolean, hints:Parameters<typeof linkHints>[1], keyboard?:boolean,
  journey?: Journey, axe?: string, snapshots?: Awaited<ReturnType<typeof evidence>>, storyChecks?:boolean,
) {
  const context = await browser.newContext({
    viewport: { width: item.width, height }, locale: 'en-US', timezoneId: 'UTC', colorScheme: 'light',
    reducedMotion: 'reduce', deviceScaleFactor: 1, serviceWorkers: 'block', acceptDownloads: false,
  });
  const stopped = new AbortController();
  const report: Report = (...args) => { if (!stopped.signal.aborted) publish(...args); };
  const deadline = new Error('Timed out after ' + timeout + 'ms');
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (!context.routeWebSocket) throw new Error('Update Playwright to a version with WebSocket routing');
    await serve(context, build, report);
    const page = await context.newPage();
    page.setDefaultTimeout(timeout);
    page.on('pageerror', error => report('browser.exception', error.message));
    page.on('console', entry => {
      if (entry.type() === 'error') report('browser.console', entry.text());
    });
    context.on('page', popup => {
      report('browser.popup', 'Unexpected additional page');
      void popup.close().catch(() => {});
    });
    const inspectPage = async () => {
      const path = target.file.split('/').map(encodeURIComponent).join('/');
      const url = new URL(path, origin);
      if (story) url.search = new URLSearchParams({ id: target.id, viewMode: 'story' }).toString();
      // Inspect focus before a later click or key can mask its loss. Retain
      // only a boolean and the transient DOM reference, never entered values.
      if (story && storyChecks) await page.addInitScript(() => {
        let activated: Element | null = null;
        let lost = false;
        const monitor = {
          check() {
            if (activated && !activated.isConnected && document.activeElement === document.body) lost = true;
            activated = null;
            return lost;
          },
        };
        window.addEventListener('keydown', event => {
          monitor.check();
          if (['Enter',' ','Escape'].includes(event.key) && event.target === document.activeElement)
            activated = document.activeElement;
        }, true);
        window.addEventListener('pointerdown', () => monitor.check(), true);
        Object.defineProperty(window, Symbol.for('design-loop.focus'), { value: monitor });
      });
      await page.goto(url.href);
      stopped.signal.throwIfAborted();
      if (story && !await waitForStory(page, target, item, report)) return;
      if (journey) {
        item.journey={digest:journey.digest,steps:[],passed:false};
        await replay(page,journey,item.journey,stopped.signal);
      }
      const scope = story ? '#storybook-root' : '';
      const root = page.locator(scope || 'body');
      await root.waitFor({ state: 'attached' });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(requestAnimationFrame);
      });
      if (story && storyChecks) {
        const lost = await page.evaluate(() =>
          (window as unknown as Record<symbol, {check():boolean}>)[Symbol.for('design-loop.focus')].check());
        if (lost) report('keyboard.focus-lost', 'A keyboard action removed the focused control and left focus on the document body.');
        const image = await page.screenshot({ animations: 'disabled', caret: 'hide', scale: 'css' });
        item.viewportDigest = createHash('sha256').update(image).digest('hex');
      }
      const rendered = await root.evaluate(element => {
        // A sized layout wrapper and innerText both survive opacity:0. Inspect actual
        // text runs and controls/media, checking inherited visibility before geometry.
        const visibility = { checkOpacity: true, checkVisibilityCSS: true };
        const content = 'button,input,select,textarea,meter,progress,img,canvas,video,audio[controls],'
          + 'svg :is(path,rect,circle,ellipse,polygon,polyline,line,use,image)';
        const range = document.createRange();
        const scopes: Node[] = [element];
        for (const scope of scopes) {
          const walker = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            let box: DOMRect;
            if (node instanceof Element) {
              if (node.shadowRoot) scopes.push(node.shadowRoot);
              if (!node.matches(content) || !node.checkVisibility(visibility)) continue;
              if (node instanceof HTMLImageElement && !node.naturalWidth) continue;
              box = node.getBoundingClientRect();
            } else {
              if (!node.textContent?.trim()) continue;
              let owner = node.parentElement;
              while (owner && getComputedStyle(owner).display === 'contents') owner = owner.parentElement;
              if (!owner?.checkVisibility(visibility)) continue;
              range.selectNodeContents(node);
              box = range.getBoundingClientRect();
            }
            if (box.width > 0 && box.height > 0 && box.bottom > 0 && box.right > 0 && box.left < innerWidth) return true;
          }
        }
        return false;
      });
      if (!rendered || !await root.isVisible()) report('browser.empty', 'No visible content in the rendered surface');
      const measured=await measurements(page,scope,item.width,report,hints);
      item.visual=measured.visual;
      const width=item.visual.documentWidth;
      if (width > item.width) report('layout.overflow', 'Document width ' + width + 'px exceeds ' + item.width + 'px');
      for (const role of roles) {
        const count = await root.getByRole(role, { name: /^$/ }).count();
        if (count) report('a11y.unnamed', count + ' ' + role + ' control(s) with no accessible name');
      }
      if (axe) await accessibility(page, scope, axe, item, report);
      if (snapshots) {
        const image = await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide', scale: 'css' });
        stopped.signal.throwIfAborted();
        const { name, diff } = await snapshots.record(item.id, item.width, image);
        item.screenshot = name;
        if (diff) {
          item.changedPixels = diff.changedPixels;
          item.maxDelta = diff.maxDelta;
          if (diff.changed) report('visual.changed', diff.message);
        }
      }
      // Tab traversal may change UI state. Keep it after the static capture.
      if (keyboard && !stopped.signal.aborted) await measured.keyboard();
    };
    await Promise.race([
      inspectPage(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(deadline), timeout);
      }),
    ]);
  } catch (error) {
    const timedOut = error===deadline || (error instanceof Error && error.name==='TimeoutError');
    if (item.journey && !item.journey.passed) {
      const step='step '+item.journey.steps.length+' ('+item.journey.steps.at(-1)?.action+')';
      if (timedOut) report('journey.timeout','Journey timed out at '+step+'. Case budget was '+timeout+' ms.');
      else report('journey.failed','Journey stopped at '+step+'. Check the approved target and UI state.');
    } else if (timedOut) report('browser.timeout','Page inspection timed out. Case budget was '+timeout+' ms.');
    else report('browser.incomplete', error instanceof Error ? error.message : 'Page inspection failed');
    // Promise.race leaves the other operation running. Detach the failed case
    // before context.close() can unblock pending actions or emit late events.
    stopped.abort();
    return structuredClone(item);
  } finally {
    clearTimeout(timer);
    await context.close();
  }
  return item;
}

export async function inspect(root: string, opts: BrowserOptions = {}): Promise<BrowserReport> {
  const project = await realpath(root);
  const folder = opts.build ?? 'storybook-static';
  const widths = opts.widths ?? [375, 1280];
  const timeout = opts.timeoutMs ?? 15_000;
  if (!widths.length || new Set(widths).size !== widths.length ||
      widths.some(width => !Number.isInteger(width) || width < 1 || width > 8192)) {
    throw new Error('Expected unique integer viewport widths between 1 and 8192');
  }
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 300_000) throw new Error('Invalid timeout');
  const build = await pathIn(project, folder, 'directory');
  if (opts.journey!==undefined && !opts.html) throw Error('Use journeys only with --html. Check Storybook interactions via play.');
  const journey=opts.journey===undefined ? undefined : await loadJourney(project,opts.journey);
  const targets = await inventory(build, opts.ids, opts.html);
  const paths = await evidencePaths(project, build, opts.capture, opts.baseline);
  const { chromium: driver } = dependency<{ chromium: typeof chromium }>(project, ['playwright', 'playwright-core']);
  const axe = opts.axe ? dependency<{ source: string }>(project, ['axe-core']).source : undefined;
  const png = paths?.source ? dependency<{ PNG: PngCodec }>(project, ['pngjs']).PNG : undefined;
  if (opts.axe && (typeof axe !== 'string' || !axe)) throw new Error('Invalid project-local axe-core');
  if (paths?.source && !png?.sync?.read) throw new Error('Invalid project-local pngjs');
  const cases: BrowserCase[] = [];
  const findings: BrowserFinding[] = [];
  const hints:Parameters<typeof linkHints>[1]=new Map();
  const limits = ['Chromium only. Confirm assistive technology and product behavior independently.',
    'Layout warnings are geometry and hit-test observations. They do not establish usability or conformance.'];
  limits.push(opts.keyboard ? 'Tab order starts after the rendered state. Check reverse navigation, traps and focus indicators manually.'
    : 'No keyboard walk requested.');
  if (opts.html && !journey) limits.push('Initial HTML state only. Hydration and interactions are unverified.');
  if (!axe) limits.push('axe-core was not requested. Accessible name checks cover common control roles.');
  if (!paths?.source) limits.push('No visual baseline compared.');
  const browser = await driver.launch({ args: ['--disable-partial-raster'], executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  try {
    const snapshots = paths && await evidence(paths, {
      ...(journey ? {journey:journey.digest} : {}),
      engine: 1, platform: process.platform + '-' + process.arch, chromium: browser.version(),
      ids: targets.map(t => t.id), widths, height, mode: opts.html ? 'html' : 'storybook',
    }, png);
    for (const target of targets) {
      for (const width of widths) {
        const id = target.id;
        const item: BrowserCase = {
          id, width, ok: true, play: opts.html ? 'not-applicable' : 'unverified', axe: opts.axe ? 'unverified' : 'skipped',
        };
        if (target.sourceHint) item.storySourceHint=target.sourceHint;
        const report: Report = (rule, detail, severity = 'error', node) => {
          if (severity === 'error') item.ok = false;
          const message = detail.replace(/[\r\n]+/g, ' ').slice(0, 400);
          findings.push({ rule, severity, file: join(folder, target.file), line: 1, id, width, message, ...(node?{selector:node.selector}:{}) });
        };
        cases.push(await runCase(browser, build, target, item, timeout, report, !opts.html, hints, opts.keyboard, journey, axe, snapshots, opts.storyChecks));
      }
    }
    const ok = cases.every(item => item.ok);
    if (ok) await snapshots?.finish();
    linkHints(project,hints,limits);
    const responsive=compareWidths(cases);
    if (responsive.length<targets.length*(widths.length-1)) limits.push('Some requested viewports could not be measured.');
    return { ok, cases, findings, limits, responsive };
  } finally {
    await browser.close();
  }
}
