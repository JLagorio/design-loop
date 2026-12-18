---
name: dl-init
description: Perform progressive whole-product onboarding via engine init, surface orthogonal Column-vs-Row work shapes, write source-checked area accounts, and close with independent review and finish checks without survey fatigue.
argument-hint: "[--read-only | finish | survey] [mode:return-to-caller]"
---

# Whole-Product Progressive Onboarding & Area Discovery

<SUBAGENT-STOP>
When investigating a sampled production area or running `init-review`, evaluate ONLY your assigned area files and cases cleanly. Do not mutate sibling area pages or skip citation checks.
</SUBAGENT-STOP>

Never ambush owners with exhaustive 30-question onboarding forms on day one, and never inherit stale feature assumptions on a full product init. Map the whole product statically first, inspect areas progressively, and bring one high-leverage work-shape or quality decision at a time.

**Outcome:** Complete source-backed application graph, design tokens, workflow traces, Column-vs-Row `workShapes`, verified `.design-loop/knowledge/<area>.md` accounts, and an offline product report (`finish --write --require-complete`).

**Done:** Exit code `0` from `engine.mjs finish --write --require-complete --json` (or clean chat synthesis when `--read-only` was requested). Never fabricate coverage from partial batches.

## Execution Flow

| Phase | Required Read | What Only This File Supplies |
| --- | --- | --- |
| 0 · Area Source-Checking | [area-investigation.md](references/area-investigation.md) | `engine.mjs init`, parallel area worker format, strict bullet citations (`- Baseline`, `- Source`, `- Test`) |
| 1 · Onboarding & Work Shapes | [onboarding-synthesis.md](references/onboarding-synthesis.md) | Surfacing `workShapes`, presenting 1 high-leverage decision, `init-review`, and `finish` |

Shared engine scripts live in the bundle's `engine.mjs` (`init`, `survey`, `partner`, `init-review`, `finish`).

