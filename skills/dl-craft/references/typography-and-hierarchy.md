# Typography, Hierarchy & Messy Filename Resilience

Good interface typography lets an exhausted reviewer answer *"Which item am I looking at, what needs my decision, and what breaks if I click now?"* in less than two seconds without reading tooltips.

## 1. First-Glance Visual Hierarchy

Ensure three distinct reading weights exist on every `Operate` and `Read` surface:
1. **Primary Subject / Action (`1` clear focal anchor)**: Item title/position (`#19 of 20`) and the next required decision.
2. **Evidence & Disambiguating Metadata**: Exact artifact filename, timestamp, owner, and missing/warning state.
3. **Secondary Actions & Context**: Filter pills, defer/skip options, and historical notes clearly recessed below primary controls.

Avoid weak scale deltas (`15px` vs `14px` body); pair intentional weight, tracking, or `>= 1.25x` size separation between section headers and body copy.

## 2. Readable Measure (`60–75ch`)

Long prose columns spanning full desktop widths exhaust eye tracking and cause skipped clauses during repetitive review work:
- Constrain multi-line descriptions, banners, warning explanations, and draft textareas to **`max-width: 65ch` – `75ch`** (typically `68ch`).
- Left-align multi-line copy and form inputs inside `Operate` tools; avoid centered multi-line paragraphs outside narrow marketing heroes.

## 3. Mandatory `tabular-nums` on Quantitative Scans

Always apply `font-variant-numeric: tabular-nums` (or utility class `tabular-nums`) to:
- Queue counters and progress indicators (`19 of 20`, `4 / 12` remaining)
- Dates, timestamps, retry durations, percentages, and monetary/row tables
- Badges displaying numerical counts so changing from `8` to `9` or `19` to `20` never shifts neighbor buttons sideways.

## 4. Messy Filename & Long-Copy Rules

Never apply blind single-line `text-overflow: ellipsis` on domain artifacts where distinguishing tokens sit at the **end**:
- Examples: `Q3-Payroll-Access-Export-v2.csv` vs. `Q3-Payroll-Access-Export-v2-final.csv`, or `AssessmentDetail-2026-Q3-backup.pdf`.
- Wrap full filenames (`overflow-wrap: anywhere` / `word-break: break-word`) OR use middle truncation keeping the final 16+ characters + extension permanently visible.
- Test extreme values (2-word short note, 240-character exception comment, 0-item empty filtered queue) before declaring a component done.

## 5. Worked CSS Reference Defaults

Use explicit structural rules matching this floor when the project CSS lacks utility primitives:

```css
.review-prose { max-width: 68ch; line-height: 1.5; }
.queue-counter, .timestamp-cell { font-variant-numeric: tabular-nums; }
.artifact-name { overflow-wrap: anywhere; font-family: ui-monospace, monospace; }
```

## 6. Typographic Failure Modes Caught in Review

- Dashboard numbers jiggling buttons left/right as queue position moves from `9` to `10`.
- Full-bleed banners stretching `140ch` across `1440px` monitors so eyes lose line tracking.
- Truncating `Q3-Payroll-Access-Export-v2-final.csv` into `Q3-Payroll-Access-Ex...` so it reads identically to `v2.csv`.
