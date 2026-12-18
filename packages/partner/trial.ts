import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, posix } from 'node:path'
import { policy, productRoot } from '../core/config.js'
import { auditDesign } from '../design/index.js'
import { publish } from '../init/publish.js'
import { Records } from '../../skills/design-loop/scripts/records.mjs'

export type TrialLayout = 'grid' | 'split' | 'focus' | 'document'

export type TrialItem = {
  id: string
  position: number
  title: string
  category: string
  owner: string
  status: string
  evidenceFile: string
  evidenceStatus: 'present' | 'lookalike' | 'missing'
  summary: string
  initialDecision?: 'approved' | 'flagged' | 'deferred' | ''
  initialDraft?: string
}

export type TrialSpec = {
  slug: string
  title: string
  roleContext: string
  totalCount: number
  initialFilter: string
  activeId: string
  items: TrialItem[]
}

const DEFAULT_TRIAL: TrialSpec = {
  slug: 'twentieth-review',
  title: 'Twentieth review of the day · Shared-State Layout Trial',
  roleContext: 'Assessment Lead (Column) & Backup Specialist (Row) · Interrupted mid-review #19/20',
  totalCount: 20,
  initialFilter: 'Needs sign-off',
  activeId: 'rev-19',
  items: [
    {
      id: 'rev-17',
      position: 17,
      title: 'Payroll Access Quarterly Sign-off',
      category: 'Access',
      owner: 'M. Chen',
      status: 'Needs sign-off',
      evidenceFile: 'Q3-Payroll-Access-Export-v2.csv',
      evidenceStatus: 'lookalike',
      summary: 'Contains 142 active payroll approvers. Matches previous quarter CSV schema except column D role tag.'
    },
    {
      id: 'rev-18',
      position: 18,
      title: 'Immutable Backup Retention Check',
      category: 'Backups',
      owner: 'R. Alvarez',
      status: 'Needs sign-off',
      evidenceFile: 'Nightly-Snapshot-Digest-2026-Q3.log',
      evidenceStatus: 'present',
      summary: 'Cold-storage retention window verified for 90 days. Pending second reviewer confirmation.'
    },
    {
      id: 'rev-19',
      position: 19,
      title: 'Final Payroll Administrator Audit',
      category: 'Access',
      owner: 'M. Chen',
      status: 'Needs sign-off',
      evidenceFile: 'Q3-Payroll-Access-Export-v2-final.csv',
      evidenceStatus: 'lookalike',
      summary: 'Near-identical filename to item #17 (lookalike risk). Includes two terminated contractor overrides awaiting note.',
      initialDraft: 'Verify payroll export date before signing off on override #2.'
    },
    {
      id: 'rev-20',
      position: 20,
      title: 'DR Failover Restore Drill',
      category: 'Backups',
      owner: 'R. Alvarez',
      status: 'Needs sign-off',
      evidenceFile: 'DR-Failover-Restore-Report-missing.pdf',
      evidenceStatus: 'missing',
      summary: 'Primary restore report was never uploaded by Infrastructure; exception log required before closeout.'
    }
  ]
}

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex')
const sha256Base64 = (text: string) => createHash('sha256').update(text, 'utf8').digest('base64')

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function safeJsonEmbed(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029')
}

function assertSafeRelativePath(root: string, rel: string, label: string): string {
  const normalized = rel.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '')
  if (!normalized || isAbsolute(normalized) || normalized.startsWith('/')) {
    throw new Error(`Choose a relative ${label} inside the project root.`)
  }
  const parts = normalized.split('/')
  if (parts.some(p => !p || p === '.' || p === '..')) {
    throw new Error(`Unsafe ${label} path traversal is not allowed.`)
  }
  let cur = root
  for (const part of parts) {
    cur = join(cur, part)
    try {
      const st = lstatSync(cur)
      if (st.isSymbolicLink()) throw new Error(`Symbolic links are not permitted in ${label}.`)
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err
      break
    }
  }
  return normalized
}

function extractProjectTokens(root: string): { cssVars: string[]; tokenCount: number } {
  const SAFE_NAME = /^--[a-zA-Z0-9_-]{1,48}$/
  const SAFE_VAL = /^[#a-zA-Z0-9.,%() \t/_+-]{1,64}$/
  const FORBID = /[<>;{}]|url\(|["'`]/i
  try {
    const audit = auditDesign(root, policy(root))
    const selected = new Map<string, string>()
    for (const token of audit.tokens) {
      if (!token.value) continue
      if (!SAFE_NAME.test(token.name) || !SAFE_VAL.test(token.value) || FORBID.test(token.value)) continue
      if (!selected.has(token.name)) selected.set(token.name, token.value)
      if (selected.size >= 24) break
    }
    const vars = [...selected.entries()].map(([k, v]) => `  ${k}: ${v};`)
    return { cssVars: vars, tokenCount: selected.size }
  } catch {
    return { cssVars: [], tokenCount: 0 }
  }
}

function loadTrialSpec(root: string, input?: string): TrialSpec {
  if (!input) return DEFAULT_TRIAL
  const db = new Records(root)
  const raw = db.json(input) as Partial<TrialSpec>
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items) || raw.items.length < 2) {
    throw new Error('Trial input JSON must include an items array with at least 2 records.')
  }
  const slug = (typeof raw.slug === 'string' && /^[a-z0-9-]{2,48}$/i.test(raw.slug.trim())
    ? raw.slug.trim().toLowerCase()
    : 'custom-trial')
  const items: TrialItem[] = raw.items.map((item, idx) => ({
    id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `item-${idx + 1}`,
    position: typeof item.position === 'number' && Number.isFinite(item.position) ? item.position : idx + 1,
    title: typeof item.title === 'string' && item.title.trim() ? item.title.trim() : `Review item ${idx + 1}`,
    category: typeof item.category === 'string' && item.category.trim() ? item.category.trim() : 'General',
    owner: typeof item.owner === 'string' && item.owner.trim() ? item.owner.trim() : 'Unassigned',
    status: typeof item.status === 'string' && item.status.trim() ? item.status.trim() : 'Needs sign-off',
    evidenceFile: typeof item.evidenceFile === 'string' && item.evidenceFile.trim() ? item.evidenceFile.trim() : 'evidence.txt',
    evidenceStatus: item.evidenceStatus === 'missing' || item.evidenceStatus === 'lookalike' ? item.evidenceStatus : 'present',
    summary: typeof item.summary === 'string' ? item.summary : '',
    initialDecision: item.initialDecision === 'approved' || item.initialDecision === 'flagged' || item.initialDecision === 'deferred' ? item.initialDecision : '',
    initialDraft: typeof item.initialDraft === 'string' ? item.initialDraft : ''
  }))
  const activeId = typeof raw.activeId === 'string' && items.some(i => i.id === raw.activeId)
    ? raw.activeId
    : items[Math.max(0, items.length - 2)].id
  return {
    slug,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Shared-State Layout Trial',
    roleContext: typeof raw.roleContext === 'string' && raw.roleContext.trim() ? raw.roleContext.trim() : 'Interactive messy-data trial',
    totalCount: typeof raw.totalCount === 'number' && raw.totalCount >= items.length ? raw.totalCount : items.length,
    initialFilter: typeof raw.initialFilter === 'string' ? raw.initialFilter : 'All',
    activeId,
    items
  }
}

export function renderTrialHtml(spec: TrialSpec, tokenVars: string[]): string {
  const styleBlock = `:root {
  --dl-bg: #f6f7f9;
  --dl-surface: #ffffff;
  --dl-surface-muted: #eef1f5;
  --dl-ink: #131820;
  --dl-ink-muted: #4b5563;
  --dl-border: #cfd6e0;
  --dl-accent: #1d4ed8;
  --dl-accent-ink: #ffffff;
  --dl-warn-bg: #fef3c7;
  --dl-warn-ink: #78350f;
  --dl-danger-bg: #fee2e2;
  --dl-danger-ink: #7f1d1d;
  --dl-ok-bg: #dcfce7;
  --dl-ok-ink: #14532d;
${tokenVars.join('\n')}
}
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 20px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background: var(--dl-bg);
  color: var(--dl-ink);
  line-height: 1.5;
}
.dl-shell { max-width: 1120px; margin: 0 auto; display: grid; gap: 16px; }
.dl-header, .dl-controls, .dl-panel {
  background: var(--dl-surface);
  border: 1px solid var(--dl-border);
  border-radius: 10px;
  padding: 16px;
}
.dl-header h1 { margin: 0 0 4px; font-size: 1.25rem; }
.dl-meta { color: var(--dl-ink-muted); font-size: 0.9rem; margin: 0; }
.dl-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; }
.dl-tabs { display: flex; flex-wrap: wrap; gap: 6px; }
.dl-tab, .dl-btn {
  border: 1px solid var(--dl-border);
  background: var(--dl-surface);
  color: var(--dl-ink);
  padding: 7px 12px;
  border-radius: 6px;
  font-size: 0.875rem;
  cursor: pointer;
}
.dl-tab[aria-selected="true"], .dl-btn.primary {
  background: var(--dl-accent);
  color: var(--dl-accent-ink);
  border-color: var(--dl-accent);
  font-weight: 600;
}
.dl-tab:focus-visible, .dl-btn:focus-visible, select:focus-visible, textarea:focus-visible {
  outline: 2px solid var(--dl-accent);
  outline-offset: 2px;
}
.dl-banner {
  border-radius: 8px;
  padding: 10px 14px;
  font-size: 0.875rem;
  border: 1px solid var(--dl-border);
  background: var(--dl-surface-muted);
}
.dl-banner.warn { background: var(--dl-warn-bg); color: var(--dl-warn-ink); }
.dl-banner.danger { background: var(--dl-danger-bg); color: var(--dl-danger-ink); }
.dl-nums { font-variant-numeric: tabular-nums; }
.dl-grid-table { width: 100%; border-collapse: collapse; font-size: 0.875rem; }
.dl-grid-table th, .dl-grid-table td {
  text-align: left;
  padding: 10px 8px;
  border-bottom: 1px solid var(--dl-border);
  vertical-align: top;
}
.dl-grid-table tr.is-active { background: var(--dl-surface-muted); }
.dl-split { display: grid; grid-template-columns: 320px 1fr; gap: 16px; }
@media (max-width: 760px) { .dl-split { grid-template-columns: 1fr; } }
.dl-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }
.dl-list-item {
  width: 100%;
  text-align: left;
  padding: 10px;
  border: 1px solid var(--dl-border);
  border-radius: 8px;
  background: var(--dl-surface);
  color: var(--dl-ink);
  cursor: pointer;
}
.dl-list-item.is-active { border-color: var(--dl-accent); background: var(--dl-surface-muted); }
.dl-pill {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 600;
  border: 1px solid var(--dl-border);
}
.dl-pill.lookalike { background: var(--dl-warn-bg); color: var(--dl-warn-ink); }
.dl-pill.missing { background: var(--dl-danger-bg); color: var(--dl-danger-ink); }
.dl-pill.approved { background: var(--dl-ok-bg); color: var(--dl-ok-ink); }
.dl-measure { max-width: 68ch; }
.dl-draft { width: 100%; min-height: 74px; padding: 8px; border-radius: 6px; border: 1px solid var(--dl-border); font-family: inherit; }
.dl-doc-frame {
  border: 1px solid var(--dl-border);
  border-radius: 8px;
  padding: 14px;
  background: var(--dl-bg);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.85rem;
}
.dl-hidden { display: none; }`

  const initialState = {
    layout: 'split',
    prevLayout: null,
    activeId: spec.activeId,
    filter: spec.initialFilter,
    interrupted: false,
    collaboratorUpdated: false,
    decisions: Object.fromEntries(spec.items.map(i => [i.id, i.initialDecision || ''])),
    drafts: Object.fromEntries(spec.items.map(i => [i.id, i.initialDraft || ''])),
    spec
  }

  const scriptBlock = `(function () {
  var state = ${safeJsonEmbed(initialState)};
  var LAYOUT_INFO = {
    grid: { label: 'A · Comparison Grid', sees: 'peer rows, lookalike filenames, and owner across items together', loses: 'dedicated full-width document margin canvas' },
    split: { label: 'B · List Beside Evidence', sees: 'active queue context beside full item detail and draft note', loses: 'cross-row column-by-column evidence filename comparison' },
    focus: { label: 'C · One Decision at a Time', sees: 'one focused decision card with J/K/A/F/D keyboard shortcuts', loses: 'surrounding queue rows and peer lookalike filenames' },
    document: { label: 'D · Start With the Document', sees: 'raw evidence artifact or missing-report alert first with inline sign-off', loses: 'side-by-side queue orientation across remaining reviews' }
  };
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function filteredItems() {
    if (!state.filter || state.filter === 'All') return state.spec.items.slice();
    return state.spec.items.filter(function (item) {
      return item.status === state.filter || item.category === state.filter;
    });
  }
  function activeItem(items) {
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === state.activeId) return items[i];
    }
    if (items.length) {
      state.activeId = items[0].id;
      return items[0];
    }
    return state.spec.items[0];
  }
  function evidenceBadge(item) {
    if (item.evidenceStatus === 'missing') return '<span class="dl-pill missing">Missing artifact</span>';
    if (item.evidenceStatus === 'lookalike') return '<span class="dl-pill lookalike">Lookalike filename</span>';
    return '<span class="dl-pill">Verified file</span>';
  }
  function decisionPill(id) {
    var d = state.decisions[id];
    if (!d) return '<span class="dl-pill">Open</span>';
    return '<span class="dl-pill ' + esc(d) + '">' + esc(d) + '</span>';
  }
  function actionsHtml(item) {
    var cur = state.decisions[item.id] || '';
    var btns = [
      ['approved', 'Approve (A)'],
      ['flagged', 'Flag exception (F)'],
      ['deferred', 'Defer (D)']
    ];
    return '<div class="dl-tabs" role="group" aria-label="Decision actions">' + btns.map(function (b) {
      var cls = cur === b[0] ? 'dl-btn primary' : 'dl-btn';
      return '<button type="button" class="' + cls + '" data-decide="' + b[0] + '" data-id="' + esc(item.id) + '">' + b[1] + '</button>';
    }).join('') + '</div>';
  }
  function draftHtml(item) {
    return '<label for="dl-draft-input"><strong>Review note (preserved across layouts):</strong></label>' +
      '<textarea id="dl-draft-input" class="dl-draft" data-draft-for="' + esc(item.id) + '">' + esc(state.drafts[item.id] || '') + '</textarea>';
  }
  function renderGrid(items, active) {
    var rows = items.map(function (item) {
      var cls = item.id === active.id ? ' class="is-active"' : '';
      return '<tr' + cls + '>' +
        '<td class="dl-nums">#' + esc(item.position) + '/' + esc(state.spec.totalCount) + '</td>' +
        '<td><button type="button" class="dl-btn" data-select="' + esc(item.id) + '">' + esc(item.title) + '</button></td>' +
        '<td><code>' + esc(item.evidenceFile) + '</code> ' + evidenceBadge(item) + '</td>' +
        '<td>' + esc(item.owner) + '</td>' +
        '<td>' + decisionPill(item.id) + '</td>' +
      '</tr>';
    }).join('');
    return '<section class="dl-panel" data-layout-view="grid">' +
      '<h2>Comparison Grid</h2>' +
      '<table class="dl-grid-table"><thead><tr><th>#</th><th>Review</th><th>Evidence Artifact</th><th>Owner</th><th>Decision</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div style="margin-top:12px;">' + draftHtml(active) + '<div style="margin-top:8px;">' + actionsHtml(active) + '</div></div>' +
      '</section>';
  }
  function renderSplit(items, active) {
    var list = '<ul class="dl-list">' + items.map(function (item) {
      var cls = item.id === active.id ? 'dl-list-item is-active' : 'dl-list-item';
      return '<li><button type="button" class="' + cls + '" data-select="' + esc(item.id) + '">' +
        '<div class="dl-bar"><span class="dl-nums"><strong>#' + esc(item.position) + '</strong> ' + esc(item.title) + '</span>' + decisionPill(item.id) + '</div>' +
        '<div class="dl-meta">' + esc(item.evidenceFile) + '</div>' +
      '</button></li>';
    }).join('') + '</ul>';
    var detail = '<div class="dl-measure">' +
      '<h2 class="dl-nums">#' + esc(active.position) + ' of ' + esc(state.spec.totalCount) + ' · ' + esc(active.title) + '</h2>' +
      '<p>' + evidenceBadge(active) + ' <code>' + esc(active.evidenceFile) + '</code> · Owner: ' + esc(active.owner) + '</p>' +
      '<p>' + esc(active.summary) + '</p>' +
      draftHtml(active) +
      '<div style="margin-top:10px;">' + actionsHtml(active) + '</div>' +
      '</div>';
    return '<section class="dl-panel dl-split" data-layout-view="split">' +
      '<div>' + list + '</div><div>' + detail + '</div></section>';
  }
  function renderFocus(items, active) {
    var idx = items.findIndex(function (i) { return i.id === active.id; });
    return '<section class="dl-panel dl-measure" data-layout-view="focus">' +
      '<div class="dl-bar"><span class="dl-nums"><strong>Item ' + esc(active.position) + ' of ' + esc(state.spec.totalCount) + '</strong> (Keyboard: J/K navigate, A/F/D decide)</span>' +
      '<div><button type="button" class="dl-btn" data-step="-1">Prev (K)</button> <button type="button" class="dl-btn" data-step="1">Next (J)</button></div></div>' +
      '<h2>' + esc(active.title) + '</h2>' +
      '<p>' + evidenceBadge(active) + ' <code>' + esc(active.evidenceFile) + '</code></p>' +
      '<p>' + esc(active.summary) + '</p>' +
      draftHtml(active) +
      '<div style="margin-top:10px;">' + actionsHtml(active) + '</div>' +
      '<p class="dl-meta">Visible slot ' + (idx + 1) + ' of ' + items.length + ' matching filter "' + esc(state.filter) + '".</p>' +
      '</section>';
  }
  function renderDocument(active) {
    var docBody = active.evidenceStatus === 'missing'
      ? '<div class="dl-banner danger"><strong>Evidence file missing:</strong> <code>' + esc(active.evidenceFile) + '</code> could not be located. Record an exception before closing this review.</div>'
      : '<div class="dl-doc-frame"><strong>Artifact Preview: ' + esc(active.evidenceFile) + '</strong><br/>Status: ' + esc(active.status) + '<br/>Summary: ' + esc(active.summary) + '</div>';
    return '<section class="dl-panel" data-layout-view="document">' +
      '<h2>Document First · #' + esc(active.position) + ' ' + esc(active.title) + '</h2>' +
      docBody +
      '<div style="margin-top:12px;" class="dl-measure">' + draftHtml(active) + '<div style="margin-top:10px;">' + actionsHtml(active) + '</div></div>' +
      '</section>';
  }
  function render() {
    var items = filteredItems();
    var active = activeItem(items);
    var tabs = ['grid', 'split', 'focus', 'document'].map(function (id) {
      var sel = state.layout === id ? 'true' : 'false';
      return '<button type="button" class="dl-tab" role="tab" aria-selected="' + sel + '" data-layout="' + id + '">' + esc(LAYOUT_INFO[id].label) + '</button>';
    }).join('');
    document.getElementById('dl-tabs').innerHTML = tabs;

    var filterEl = document.getElementById('dl-filter');
    if (filterEl && filterEl.value !== state.filter) filterEl.value = state.filter;

    var shiftEl = document.getElementById('view-shift');
    if (state.prevLayout && state.prevLayout !== state.layout) {
      var nextInfo = LAYOUT_INFO[state.layout];
      var prevInfo = LAYOUT_INFO[state.prevLayout];
      shiftEl.className = 'dl-banner warn';
      shiftEl.textContent = 'Switched ' + prevInfo.label + ' -> ' + nextInfo.label +
        '. Preserved active item #' + active.position + ', filter "' + state.filter + '", and draft note. Now emphasizes: ' +
        nextInfo.sees + '. Disappeared: ' + nextInfo.loses + '.';
    } else {
      shiftEl.className = 'dl-banner';
      shiftEl.textContent = 'Shared-state trial active on #' + active.position + ' of ' + state.spec.totalCount +
        ' (filter: "' + state.filter + '"). Switch layouts A-D mid-review to test what cues appear or disappear.';
    }

    var alerts = [];
    if (state.interrupted) {
      alerts.push('<div class="dl-banner warn"><strong>Interruption simulated:</strong> Phone call paused review at #' + active.position + '. Draft note (' + (state.drafts[active.id] || '').length + ' chars) and filter "' + esc(state.filter) + '" remain intact.</div>');
    }
    if (state.collaboratorUpdated) {
      alerts.push('<div class="dl-banner warn"><strong>Collaborator update while away:</strong> Backup Specialist signed off item #18 from the row queue.</div>');
    }
    document.getElementById('dl-alerts').innerHTML = alerts.join('');

    var canvas = document.getElementById('dl-canvas');
    if (state.layout === 'grid') canvas.innerHTML = renderGrid(items, active);
    else if (state.layout === 'focus') canvas.innerHTML = renderFocus(items, active);
    else if (state.layout === 'document') canvas.innerHTML = renderDocument(active);
    else canvas.innerHTML = renderSplit(items, active);
  }
  function step(delta) {
    var items = filteredItems();
    if (!items.length) return;
    var idx = items.findIndex(function (i) { return i.id === state.activeId; });
    var next = (idx + delta + items.length) % items.length;
    state.activeId = items[next].id;
    render();
  }
  function setLayout(nextLayout) {
    if (!LAYOUT_INFO[nextLayout] || nextLayout === state.layout) return;
    state.prevLayout = state.layout;
    state.layout = nextLayout;
    render();
  }
  document.addEventListener('click', function (ev) {
    var target = ev.target && ev.target.closest ? ev.target.closest('[data-layout],[data-select],[data-decide],[data-step],[data-toggle]') : null;
    if (!target) return;
    if (target.hasAttribute('data-layout')) return setLayout(target.getAttribute('data-layout'));
    if (target.hasAttribute('data-select')) { state.activeId = target.getAttribute('data-select'); return render(); }
    if (target.hasAttribute('data-decide')) {
      state.decisions[target.getAttribute('data-id')] = target.getAttribute('data-decide');
      return render();
    }
    if (target.hasAttribute('data-step')) return step(Number(target.getAttribute('data-step')));
    var tog = target.getAttribute('data-toggle');
    if (tog === 'interrupt') { state.interrupted = !state.interrupted; return render(); }
    if (tog === 'collaborator') {
      state.collaboratorUpdated = !state.collaboratorUpdated;
      if (state.collaboratorUpdated && state.decisions['rev-18'] !== 'approved') {
        state.decisions['rev-18'] = 'approved';
      }
      return render();
    }
  });
  document.addEventListener('input', function (ev) {
    var target = ev.target;
    if (target && target.id === 'dl-draft-input') {
      var id = target.getAttribute('data-draft-for');
      if (id) state.drafts[id] = target.value;
    }
  });
  document.addEventListener('change', function (ev) {
    var target = ev.target;
    if (target && target.id === 'dl-filter') {
      state.filter = target.value;
      render();
    }
  });
  document.addEventListener('keydown', function (ev) {
    var tag = ev.target && ev.target.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;
    var k = String(ev.key || '').toLowerCase();
    if (k === 'j') step(1);
    else if (k === 'k') step(-1);
    else if (k === 'a') { state.decisions[state.activeId] = 'approved'; render(); }
    else if (k === 'f') { state.decisions[state.activeId] = 'flagged'; render(); }
    else if (k === 'd') { state.decisions[state.activeId] = 'deferred'; render(); }
  });
  window.__DL_TRIAL__ = {
    getState: function () { return state; },
    setLayout: setLayout,
    setFilter: function (f) { state.filter = f; render(); },
    selectItem: function (id) { state.activeId = id; render(); },
    setDraft: function (id, txt) { state.drafts[id] = txt; render(); },
    decide: function (id, d) { state.decisions[id] = d; render(); },
    render: render
  };
  render();
})();`

  const styleHash = sha256Base64(styleBlock)
  const scriptHash = sha256Base64(scriptBlock)
  const categories = [...new Set(spec.items.map(i => i.category))]
  const filterOptions = ['All', 'Needs sign-off', ...categories].filter((v, idx, arr) => arr.indexOf(v) === idx)

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'sha256-${styleHash}'; script-src 'sha256-${scriptHash}'; base-uri 'none'; form-action 'none'" />
<title>${escapeHtml(spec.title)}</title>
<style>${styleBlock}</style>
</head>
<body>
<main class="dl-shell">
  <header class="dl-header">
    <h1>${escapeHtml(spec.title)}</h1>
    <p class="dl-meta">${escapeHtml(spec.roleContext)}</p>
  </header>
  <section class="dl-controls">
    <div class="dl-bar">
      <div id="dl-tabs" class="dl-tabs" role="tablist" aria-label="Trial layouts"></div>
      <div class="dl-tabs">
        <label for="dl-filter">Filter:</label>
        <select id="dl-filter">
          ${filterOptions.map(opt => `<option value="${escapeHtml(opt)}">${escapeHtml(opt)}</option>`).join('')}
        </select>
        <button type="button" class="dl-btn" data-toggle="interrupt">Simulate Call Interruption</button>
        <button type="button" class="dl-btn" data-toggle="collaborator">Collaborator Updates #18</button>
      </div>
    </div>
    <div id="view-shift" class="dl-banner" role="status" aria-live="polite" style="margin-top:10px;"></div>
    <div id="dl-alerts" style="display:grid;gap:8px;margin-top:8px;"></div>
  </section>
  <div id="dl-canvas"></div>
</main>
<script>${scriptBlock}</script>
</body>
</html>
`
}

function renderStorybookPlayground(spec: TrialSpec): string {
  const titleName = spec.title.replace(/['\\]/g, '')
  return `import React, { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'

type LayoutKind = 'grid' | 'split' | 'focus' | 'document'

const ITEMS = ${JSON.stringify(spec.items, null, 2)} as const

export function TrialPlayground() {
  const [layout, setLayout] = useState<LayoutKind>('split')
  const [activeId, setActiveId] = useState<string>(${JSON.stringify(spec.activeId)})
  const [filter, setFilter] = useState<string>(${JSON.stringify(spec.initialFilter)})
  const [drafts, setDrafts] = useState<Record<string, string>>(${JSON.stringify(
    Object.fromEntries(spec.items.map(i => [i.id, i.initialDraft || '']))
  )})

  const active = ITEMS.find(item => item.id === activeId) ?? ITEMS[0]

  return (
    <div style={{ fontFamily: 'system-ui, sans-serif', padding: 16 }}>
      <div role="tablist" aria-label="Trial layouts" style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        {(['grid', 'split', 'focus', 'document'] as const).map(kind => (
          <button
            key={kind}
            type="button"
            role="tab"
            aria-selected={layout === kind}
            onClick={() => setLayout(kind)}
          >
            {kind}
          </button>
        ))}
        <select aria-label="Filter" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="All">All</option>
          <option value="Needs sign-off">Needs sign-off</option>
        </select>
      </div>
      <div data-testid="layout-mode" data-layout={layout}>
        <h2>{active.title}</h2>
        <p>Artifact: {active.evidenceFile}</p>
        <textarea
          aria-label="Review note"
          value={drafts[active.id] ?? ''}
          onChange={e => setDrafts(prev => ({ ...prev, [active.id]: e.target.value }))}
        />
        <div>
          {ITEMS.map(item => (
            <button key={item.id} type="button" onClick={() => setActiveId(item.id)}>
              {item.title}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

const meta: Meta<typeof TrialPlayground> = {
  title: 'DesignLoop/${titleName}',
  component: TrialPlayground
}
export default meta

type Story = StoryObj<typeof TrialPlayground>

export const PreservesStateAcrossLayouts: Story = {
  play: async ({ canvasElement }) => {
    const focusTab = canvasElement.querySelector('button[role="tab"]:nth-child(3)') as HTMLButtonElement | null
    focusTab?.click()
  }
}
`
}

export function buildTrial(
  root: string,
  options: { input?: string; out?: string; storybook?: string; write?: boolean } = {}
) {
  const canonicalRoot = productRoot(root)
  const spec = loadTrialSpec(canonicalRoot, options.input)
  const { cssVars, tokenCount } = extractProjectTokens(canonicalRoot)
  const html = renderTrialHtml(spec, cssVars)
  const hash12 = sha256(html).slice(0, 12)
  const defaultOut = `.design-loop/reports/trial-${spec.slug}-${hash12}.html`
  const reportPath = options.out ? assertSafeRelativePath(canonicalRoot, options.out, 'output path') : defaultOut
  const storybookDir = options.storybook ? assertSafeRelativePath(canonicalRoot, options.storybook, 'storybook directory') : undefined
  const storybookPath = storybookDir ? posix.join(storybookDir, `${spec.slug}.playground.stories.tsx`) : null

  let written = false
  let storybookWritten = false

  if (options.write) {
    if (reportPath.startsWith('.design-loop/reports/') && posix.dirname(reportPath) === '.design-loop/reports') {
      const reportsDir = join(canonicalRoot, '.design-loop/reports')
      mkdirSync(reportsDir, { recursive: true, mode: 0o700 })
      if (realpathSync(reportsDir) !== reportsDir) throw new Error('Unsafe reports folder')
      written = publish(canonicalRoot, reportPath, html)
    } else {
      const absOut = join(canonicalRoot, reportPath)
      mkdirSync(dirname(absOut), { recursive: true, mode: 0o700 })
      writeFileSync(absOut, html, { mode: 0o600 })
      written = true
    }

    if (storybookPath) {
      const absStory = join(canonicalRoot, storybookPath)
      mkdirSync(dirname(absStory), { recursive: true, mode: 0o700 })
      writeFileSync(absStory, renderStorybookPlayground(spec), { mode: 0o600 })
      storybookWritten = true
    }
  }

  return {
    ok: true,
    slug: spec.slug,
    title: spec.title,
    layouts: ['grid', 'split', 'focus', 'document'] as TrialLayout[],
    items: spec.items.length,
    activeId: spec.activeId,
    tokensApplied: tokenCount,
    report: reportPath,
    written,
    storybookPath,
    storybookWritten,
    htmlBytes: Buffer.byteLength(html, 'utf8'),
    ...(options.write ? {} : { htmlPreviewLength: html.length })
  }
}

