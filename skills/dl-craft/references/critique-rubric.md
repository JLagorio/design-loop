# Design & UX Critique Rubric (`dl-craft`)

When asked to critique an existing route, component library, or build, evaluate strictly from observed behavior (`file:line` + rendered checks) without auto-editing files unless delivery was requested.

## 1. Automated Pre-Check

Run `scripts/craft-audit.mjs` on every scoped target file first so mechanical defects surface cleanly before human heuristic scoring:
- Contrast violations (`design.contrast`), focus suppression (`design.focus`), non-semantic clickables (`design.clickable`), arbitrary spacing/type/radius drift, `filter-reset-on-close`, `teammate-picker-drift`, and `work-shape-matrix`.
- A non-empty `issues` list means a check did not run. Its counts are `null`, not zero. Fix the cause and rerun, or report the check as blocked.

## 2. Five Heuristic Dimensions

| Dimension | Failing Sign (`High` / `Blocker`) | Passing Bar |
| --- | --- | --- |
| **Workday Continuity** | Filter drops on close (`#6 -> #7`), draft wiped on view change, focus lost to `<body>` | Filter, active position, draft text, and focus survive round trips cleanly |
| **Evidence Disambiguation** | Lookalike filenames truncated before `-final.csv`; approval enabled on missing upload | Full suffix visible; missing/stale states clearly block or gate commitment |
| **Role Symmetry** | Orthogonal Row updates invisible inside Column detail view; inconsistent pickers | Shared state & explicit stale/collaborator banners across both shapes |
| **Visual Hierarchy & Slop** | Pushes core work down under decorative hero/KPI cards; `< 4.5:1` muted copy | Scannable in < 2s; clean `60–75ch` measure; `tabular-nums` alignment |
| **Keyboard & Responsive** | Unreachable controls without pointer; overlapping or clipped actions at `375px` | Full keyboard completion; clean reflow across `375px` and `1280px` |

## 3. Critique Output Format

Return actionable findings sorted by user severity (`Blocker -> Major -> Polish`), citing exact `file:line` or rendered viewport width, concrete user consequence at review #20, and the smallest fix direction. Never emit fake numerical weighted averages (`87/100`).

```markdown
### Findings (Sorted by Severity)
1. **[Blocker] `AssessmentDetail.tsx:7` (`filter-reset-on-close`)**: Closing the review drawer resets `filter` to `''`, wiping queue scope between item #6 and #7. Fix: preserve `filter` on close and keep `Reset filters` as an explicit toolbar button.
2. **[Major] `RetentionSection.tsx:2`**: Teammate assignment uses a custom `<div role="radiogroup">` lacking Escape/arrow behavior instead of the shared combobox (`AccessSection.tsx:2`). Fix: consolidate on `ui/TeammateCombobox`.
3. **[Polish] `styles.css:4`**: Focus outline removed without `:focus-visible` ring (`design.focus`). Fix: add `outline: 2px solid var(--dl-accent); outline-offset: 2px`.
```

## 4. Separation From Unsolicited Code Changes

When called purely to review/critique, stop cleanly after presenting the ranked findings and proposed direction. Do not apply speculative edits until authorized (`dl-plan` / `dl-build`).

## 5. Pre-Report Calibration Check

Verify every finding against three gates before sending to the owner:
- Can you point directly to a `file:line`, CSS declaration, or viewport behavior you inspected in this session?
- Does the critique note what works cleanly alongside what breaks, rather than dumping a laundry list of stylistic preferences?
- Is the recommended fix scoped to preserve adjacent routes, user filters, and existing shared controls?

## 6. Post-Critique Handoff Options

Offer clean, non-binding next moves based on severity:
- **Fixable craft flaws (`focus`, contrast, measure)**: Offer `dl-plan` / `dl-build` patch once the owner approves scope.
- **Structural workflow disagreement**: Route into `dl-trial` so stakeholders drive the competing alternative directly.
