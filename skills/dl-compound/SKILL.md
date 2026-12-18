---
name: dl-compound
description: Graduate durable lessons from verified work into consolidated code, regression tests, or rationale-first decisions (.design-loop/decisions/*.md), or audit existing decisions for Revisit drift and Challenge shifts.
argument-hint: "[capture context, decision ID, or mode:refresh] [mode:non-interactive]"
---

# Compounding Lessons & Rationale Decision Memory

<SUBAGENT-STOP>
When running an isolated refresh check (`references/refresh-and-hygiene.md`), inspect only the scoped decision files and cited lines. Do not rewrite unrelated application code.
</SUBAGENT-STOP>

Every verified session should leave future conversations smarter—without bloating `.design-loop/` with noisy summaries of routine work.

## 1. Choose the Job: Capture vs. Refresh

- **Refresh (`mode:refresh`, `"clean up decisions"`, or health audit)**: Read [refresh-and-hygiene.md](references/refresh-and-hygiene.md) and run `scripts/compound-health.mjs` across `.design-loop/decisions/*.md` to resolve drifted `Revisit` citations, check `Challenge` assumptions, and retire superseded records.
- **Capture (default after verified work)**: Follow the counterfactual durability bar below, one distinct lesson per run.

<!-- dl-durable-bar:start -->
**Counterfactual Durability Gate:** Only record or graduate a lesson if a fresh engineer or agent working purely from the current codebase next week would still be likely to make the wrong structural choice or repeat substantial rediscovery without it. Completion effort and diff size alone do not qualify.
<!-- dl-durable-bar:end -->

**`mode:non-interactive`:** Ask no questions; emit either `Compounding complete` (naming files updated) or `Compounding skipped` (with the counterfactual reason).

## Execution Flow

| Phase | Required Read | What Only This File Supplies |
| --- | --- | --- |
| 0 · Graduation Form (Code -> Test -> Decision) | [graduation-form.md](references/graduation-form.md) | 3-rung graduation ladder, single-decision transfer rule, `engine.mjs decisions` schema |
| 1 · Decision Hygiene & Refresh | [refresh-and-hygiene.md](references/refresh-and-hygiene.md) | Auditing `Reuse / Challenge / Revisit`, resolving drifted line hashes, `supersedes` retirement |

Templates & Script: [templates/decision-input.template.json](templates/decision-input.template.json) and `scripts/compound-health.mjs`.

