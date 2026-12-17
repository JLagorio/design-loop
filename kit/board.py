"""Static, offline review board. The only interactions are filtering, disclosure and copy."""

from base64 import b64encode
from hashlib import sha256
from html import escape

_STEPS = {
    "brief": "Frame the task",
    "map": "Map the workflow",
    "options": "Explore directions",
    "choose": "Choose a direction",
    "prototype": "Prototype the flow",
    "critique": "Test the prototype",
    "design": "Refine the design",
    "approve": "Approve the design",
    "build": "Build the feature",
    "verify": "Verify the build",
    "learn": "Capture lessons",
    "complete": "Complete",
}
_ORDER = ("issue", "decision", "work", "complete")


def _group(row):
    if row["issue"]:
        return "issue"
    if row["stage"] in ("choose", "approve"):
        return "decision"
    return "complete" if row["stage"] == "complete" else "work"


def _history(events):
    if not events:
        return '<p class="muted">No steps recorded yet.</p>'
    items = []
    for event in reversed(events):
        step = event["step"]
        title = {"choose": "Direction chosen", "approve": "Design approved"}.get(
            step, step.capitalize()
        )
        details = " · ".join(escape(value) for value in (event["by"], event["at"]) if value)
        marker = ' class="decision"' if step in ("choose", "approve") else ""
        note = f'<p class="note">{escape(event["note"])}</p>' if event["note"] else ""
        items.append(
            f'<li{marker}><strong>{escape(title)}</strong>'
            f'<span class="meta">{details}</span>{note}</li>'
        )
    return '<ol class="history">' + "".join(items) + "</ol>"


def _feature(row):
    group = _group(row)
    stage = row["stage"]
    action = escape(_STEPS.get(stage, stage))
    total = max(0, int(row["total"]))
    done = min(total, max(0, int(row["done"])))
    progress = "".join(
        '<i class="done"></i>' if index < done else "<i></i>"
        for index in range(min(total, len(_STEPS) - 1))
    )
    problem = ""
    if row["issue"]:
        action = "Needs revision"
        problem = f'<span class="problem">{escape(row["issue"])}</span>'
    next_step = ""
    if row["next"]:
        next_step = f"""
        <section class="next">
          <h3>Next command</h3>
          <div class="snippet">
            <code>{escape(row["next"])}</code>
            <button hidden type="button" class="copy">Copy</button>
          </div>
          <span class="feedback" role="status"></span>
        </section>"""
    return f"""
    <details data-group="{group}">
      <summary>
        <span class="feature">
          <strong>{escape(row["id"])}</strong>
          <span class="goal">{escape(row["goal"])}</span>
          {problem}
        </span>
        <span class="action">{action}</span>
        <span class="progress"><span class="meter" aria-hidden="true">{progress}</span>
          <span>{done} / {total}<span class="sr"> steps finished</span></span>
        </span>
        <span aria-hidden="true" class="chevron"></span>
      </summary>
      <div class="expanded">
        {next_step}
        <section>
          <h3>History <small>Latest first</small></h3>
          {_history(row["history"])}
        </section>
      </div>
    </details>"""


def _count(number, singular, plural):
    return f"{number} {singular if number == 1 else plural}"


def render(project, rows):
    """Render one project's status without loading code, assets or data from outside."""
    ordered = sorted(rows, key=lambda row: _ORDER.index(_group(row)))
    groups = [_group(row) for row in ordered]
    issues, decisions, work, closed = (groups.count(name) for name in _ORDER)
    attention = []
    if issues:
        attention.append(_count(issues, "revision", "revisions"))
    if decisions:
        attention.append(_count(decisions, "decision", "decisions"))
    if attention:
        heading = " and ".join(attention) + (" need" if issues + decisions > 1 else " needs") + " your attention."
    elif work:
        heading = _count(work, "feature in progress.", "features in progress.")
    elif closed:
        heading = "All features complete."
    else:
        heading = "No features yet."
    choices = (
        ("all", "All", len(ordered)),
        ("open", "Open", len(ordered) - closed),
        ("decision", "Decisions", decisions),
        ("complete", "Complete", closed),
    )
    controls = "".join(
        f'<button type="button" data-filter="{value}" aria-pressed="{str(value=="all").lower()}">'
        f'{label} <span>{number}</span></button>' for value, label, number in choices
    )
    cards = "".join(map(_feature, ordered))
    if not cards:
        cards = '<p class="empty">Create a feature and regenerate this board to see its progress.</p>'
    title = escape(project)
    script_hash = b64encode(sha256(_SCRIPT.encode()).digest()).decode("ascii")
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-{script_hash}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>{title} · Design Loop</title>
<style>{_STYLE}</style>
</head>
<body>
<header>
  <div class="bar">
    <span class="brand"><svg aria-hidden="true" width="28" height="28" viewBox="0 0 28 28">
      <rect x="4" y="3" width="14" height="14" rx="5" fill="none" stroke="currentColor" stroke-width="3"/>
      <rect x="10" y="11" width="14" height="14" rx="5" fill="none" stroke="currentColor" stroke-width="3"/>
    </svg>Design Loop</span>
    <span class="snapshot">Offline snapshot</span>
  </div>
</header>
<main>
  <h1>{title}</h1>
  <p class="heading">{heading}</p>
  <section aria-label="Features">
    <div id="filters" hidden role="group" aria-label="Filter features">{controls}</div>
    <span id="result" class="sr" role="status"></span>
    <div class="labels" aria-hidden="true"><span>Feature</span><span>Current step</span><span>Progress</span></div>
    {cards}
    <p class="empty" id="empty" hidden>No features match this filter.</p>
  </section>
</main>
<script>{_SCRIPT}</script>
</body>
</html>
"""


_SCRIPT = """
const filters = document.getElementById('filters');
const cards = Array.from(document.querySelectorAll('details'));
if (cards.length) filters.hidden = false;
for (const button of filters.children) {
  button.addEventListener('click', () => {
    const filter = button.dataset.filter;
    let count = 0;
    for (const option of filters.children) {
      option.setAttribute('aria-pressed', String(option === button));
    }
    for (const card of cards) {
      const group = card.dataset.group;
      const match = filter === 'all' || filter === group ||
                    (filter === 'open' && group !== 'complete');
      card.hidden = !match;
      if (match) count++;
    }
    document.getElementById('empty').hidden = count > 0;
    document.getElementById('result').textContent = count + ' features shown';
  });
}
for (const button of document.querySelectorAll('.copy')) {
  button.hidden = false;
  button.addEventListener('click', async () => {
    const code = button.previousElementSibling;
    const feedback = button.closest('section').querySelector('.feedback');
    try {
      await navigator.clipboard.writeText(code.textContent);
      feedback.textContent = 'Command copied.';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      feedback.textContent = 'Command selected. Use your device’s Copy action.';
    }
  });
}
"""


_STYLE = """
:root {
  --ink:#1b2534; --dim:#536172; --line:#dce2e7; --blue:#304fca;
  --accent:var(--blue); --wash:#eef2ff;
  --columns:minmax(0,1fr) 196px 165px 12px;
}
* {box-sizing:border-box}
[hidden] {display:none!important}
body {margin:0;color:var(--ink);background:#f7f9fa;overflow-wrap:anywhere;
  font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}
.sr {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.bar,main {width:min(1080px,90%);margin:auto}
header {background:white;border-bottom:1px solid var(--line)}
.bar,.brand,.snippet,.progress {display:flex;align-items:center;gap:10px}
.bar {height:68px;justify-content:space-between}
.brand {font-size:17px;font-weight:700;letter-spacing:-.04em}
svg {color:var(--blue)}
.snapshot,.meta,small {color:var(--dim);font-size:13px}
main {padding:50px 0 88px}
h1 {margin:0;letter-spacing:-.045em;font-size:clamp(32px,5vw,46px);line-height:1.15}
.heading {margin:10px 0 32px;font-size:18px;color:var(--dim)}
#filters {display:flex;flex-wrap:wrap;gap:4px;padding-bottom:20px}
button {border:0;background:none;padding:9px 14px;border-radius:8px;cursor:pointer;
  color:var(--dim);font:inherit;font-size:14px;font-weight:600}
button span {margin-left:3px;font-variant-numeric:tabular-nums}
button:hover {background:#e7ebef}
button[aria-pressed=true] {color:white;background:var(--ink)}
button:focus-visible,summary:focus-visible {outline:3px solid var(--blue);outline-offset:2px}
summary,.labels {display:grid;grid-template-columns:var(--columns);align-items:center;gap:20px;padding:22px 24px}
.labels,h3 {font-size:11px;text-transform:uppercase;letter-spacing:.12em;margin:0;font-weight:700;color:var(--dim)}
.labels {padding-block:10px}
details,.empty {background:#fff;border:1px solid var(--line);border-radius:12px;margin-bottom:10px}
details[data-group=issue] {--accent:#a83224;--wash:#fff0eb}
details[data-group=decision] {--accent:#835000;--wash:#fff2ce}
details[data-group=complete] {--accent:#13684d;--wash:#e1f5ed}
summary {cursor:pointer;list-style:none;border-radius:12px}
summary::-webkit-details-marker {display:none}
summary:hover {background:#fafdff}
details:hover,details[open] {border-color:#b9c5d2}
strong {font-weight:650}
.feature strong {font-size:17px;letter-spacing:-.02em}
.goal,.problem {display:block;font-size:14px;margin-top:3px;color:var(--dim)}
.problem {font-weight:600;color:var(--accent)}
.action {justify-self:start;color:var(--accent);background:var(--wash);font-size:13px;
  font-weight:600;padding:5px 10px;border-radius:6px}
.progress {font-size:13px;font-variant-numeric:tabular-nums;color:var(--dim);white-space:nowrap}
.meter {display:flex;gap:2px;width:95px}
.meter i {display:block;flex:1;height:12px;border-radius:2px;background:#e1e6eb}
.done {background:var(--accent)!important}
.chevron {width:9px;height:9px;border:solid var(--dim);border-width:0 2px 2px 0;
  transform:rotate(45deg);margin:-4px 0 0 auto}
details[open] .chevron {transform:rotate(225deg);margin-top:4px}
.expanded {border-top:1px solid var(--line);padding:22px 24px}
h3 {margin-bottom:10px}
small {font-weight:400;text-transform:none;letter-spacing:normal;margin-left:8px}
.next {margin-bottom:24px}
.snippet {justify-content:space-between;background:#f3f5f8;border-radius:8px;padding:10px 12px}
code {font:13px/1.6 ui-monospace,monospace;white-space:pre-wrap}
.copy {border:1px solid var(--line);color:var(--blue);background:white;flex:none}
.feedback {display:block;margin-top:4px;font-size:13px;color:var(--blue)}
.history {list-style:none;margin:0;padding:0}
.history li {padding:0 0 18px 20px;position:relative;font-size:14px}
.history li:last-child {padding-bottom:0}
.history li:before {content:"";position:absolute;left:0;top:6px;width:9px;height:9px;border-radius:50%;background:#b2bfce}
.history li.decision:before {background:#c88609}
.meta {display:inline-block;margin-left:10px}
.note {margin:4px 0 0;white-space:pre-wrap}
.muted,.empty {color:var(--dim);font-size:14px}
.empty {padding:32px;text-align:center}
@media(max-width:850px) {
  .labels {display:none}
  summary {grid-template-columns:1fr auto 12px;gap:14px}
  .feature {grid-column:1/3}
  .chevron {grid-column:3;grid-row:1}
  .progress {grid-column:2/4}
}
@media(max-width:580px) {
  .bar {height:56px}
  .brand {font-size:15px;gap:6px}
  .snapshot {font-size:12px}
  main {padding-top:32px}
  .heading {font-size:16px;margin-bottom:20px}
  summary,.expanded {padding:16px}
  summary {gap:14px 6px}
  .meter {width:62px;gap:1px}
  .progress {gap:6px;font-size:12px}
  .action {font-size:12px;padding:5px 8px}
  .meta {display:block;margin:2px 0 0}
  #filters {display:grid;grid-template-columns:1fr 1fr 1.45fr 1.45fr;gap:2px;padding-bottom:12px}
  #filters button {font-size:12px;padding:8px 2px;min-height:42px}
  #filters span {margin:0}
  .snippet {align-items:start;flex-direction:column}
  .copy {width:100%}
}
"""
