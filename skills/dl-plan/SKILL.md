---
name: dl-plan
description: Translate a settled direction, trial winner, or bug diagnosis into an executable vertical-slice implementation plan with real-vs-simulated deltas, concurrency seams, peer reuse targets, and exact verification commands.
argument-hint: "[settled direction, trial report, or feature brief] [mode:return-to-caller]"
---

# Vertical-Slice Implementation Planning

<SUBAGENT-STOP>
When dispatched as an isolated plan reviewer (`references/plan-review-gate.md`), critique only the supplied plan and codebase seams against your checklist. Never edit product files.
</SUBAGENT-STOP>

Planning transforms product choices (`dl-explore` / `dl-trial`) into an executable engineering contract **before** coding begins—leaving zero ambiguity over state ownership, shared pickers, interruption survival, or verification commands.

**Outcome:** Either a clean **Direct** one-pass statement (only when trivially small, zero open decisions, single consumer) OR a complete vertical-slice plan built using [templates/implementation-plan.md](templates/implementation-plan.md) with `Carrying Forward`, `Simulated -> Production` mapping, and fresh-context plan challenge completed.

**Done (Discussion boundary):** Planning alone stops after presenting/saving the reviewed plan—zero edits to production source files. Under `mode:return-to-caller`, return `{ status, planPath, tasks, protectedFiles, verifyCommands }` to `design-loop` for `dl-build`.

## Execution Flow

| Phase | Required Read | What Only This File Supplies |
| --- | --- | --- |
| 0 · Direct vs. Slice Sizing | [vertical-slices.md](references/vertical-slices.md) | One-pass `Direct` exemption test, tracer-bullet vertical slicing, `Simulated -> Production` table |
| 1 · Seams & Risk Ordering | [risk-and-seams.md](references/risk-and-seams.md) | `engine.mjs impact` & `peers --target` checks, partial-write & concurrency locks, rollback seams |
| 2 · Plan Contract & Challenge | [plan-review-gate.md](references/plan-review-gate.md) | Fresh-context challenge before delivery checking omitted callers, `filter-reset-on-close`, and weak assertions |

Plan contract template: [templates/implementation-plan.md](templates/implementation-plan.md).

