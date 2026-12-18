# Bounded Repair Cap & Fixed-Budget Experiment Loop

Unbounded retry loops burn context, mask root causes, and silently degrade neighboring behavior. Enforce hard ceilings on both bug repairs and iterative refinement.

## 1. Two-Attempt Repair Cap (No Blind Third Guesses)

When a task test fails, `dl-craft` flags a violation (`design.focus`, `filter-reset-on-close`), or a per-task reviewer rejects a diff:

1. **Preserve the failure reproduction**: Do not loosen test assertions, mock away the failing integration, or silence a lint/static check.
2. **Attempt 1 (Isolate & fix one root cause)**: Run `diagnose.md` trace, locate first divergence, apply the narrowest fix, and rerun the failing case + primary scenario + nearest neighbor test.
3. **Attempt 2 (Alternative root hypothesis)**: Only if Attempt 1 fails, state why Attempt 1 missed the mechanism, test a distinct cause, and rerun.
4. **Stop after Attempt 2**: Log `BLOCKED` in `progress.md`, preserve the smallest reproducible failing test, and hand the exact conflict back to the planning model or owner rather than thrashing on Attempt 3+.

## 2. Controlled Experiment Loop (`results.tsv` Pattern)

When iterating on a measurable quality metric (e.g., Story `play` assertions, axe violation count, keyboard step count, or CSS duplication):
- Keep edits strictly on one coherent experiment branch or single target metric.
- Record every completed iteration row cleanly in `.design-loop/workspaces/<slug>/results.tsv`:
  `iteration | metric_value | status (keep/discard) | description`
- **Keep** only changes that strictly improve or maintain the target metric without introducing `dl-craft` violations, `peers` drift, or broken neighbor workflows.
- **Discard** neutral bloat or noisy refactors immediately rather than accumulating speculative helpers.

```sh
node "$SKILL_DIR/scripts/dl-workspace.mjs" experiment --root "$PRODUCT" --task "split-review" --metric "0 a11y warnings" --status "keep" --note "Restored :focus-visible ring and aria-live shift banner"
```

## 3. Minimum Escalation Packet When Repair Cap Hits

If Attempt 2 still fails, stop editing and record a clean escalation block containing:
1. Exact failing command and assertion output (verbatim tail),
2. Two distinct causes tried and why each failed,
3. Smallest self-contained fixture reproducing the failure, and
4. Exact unresolved conflict requiring a plan or owner decision.

## 4. Worked `results.tsv` Log Example

Keep experiment rows strictly factual so subsequent reviewers can audit what changed and why each trial won or got reverted:

```tsv
timestamp	metric	status	description
2026-12-18T01:00:00Z	3 a11y warnings	baseline	Initial AssessmentDetail modal before focus/craft fixes
2026-12-18T01:05:00Z	1 a11y warnings	keep	Added :focus-visible ring and restored row trigger focus on Escape
2026-12-18T01:09:00Z	2 a11y warnings	discard	Tooltip label swap broke keyboard contrast; reverted cleanly
2026-12-18T01:14:00Z	0 a11y warnings	keep	Preserved active filter across Escape close + added live shift banner
```
