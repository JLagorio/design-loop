---
name: dl-trial
description: Build shared-state, messy-data interactive trials across four genuinely distinct structural layouts (comparison grid, split queue/evidence, one-decision focus, document-first) and comparative bake-offs before changing production code.
argument-hint: "[workflow, screen, or competing options to try] [mode:return-to-caller]"
---

# Interactive Messy-Data Trials & Bake-Offs

<SUBAGENT-STOP>
When dispatched as an isolated bake-off candidate or judge, execute only your assigned candidate or rubric brief. Do not spawn recursive agents or overwrite sibling trials.
</SUBAGENT-STOP>

**Do not fake the dimension being tested.** A workflow question about interruptions, filter continuity, or lookalike filenames is settled by *driving* real shared state—not by showing static mockups. A visual hierarchy or spacing question is settled by *seeing* real project tokens and dense messy content at viewport width. Only the user's perception settles the trial choice.

**Outcome:** The owner drove four structurally distinct layouts on the exact same messy data (`#19 of 20`), felt which details appeared or vanished mid-review, and chose a direction (recorded in the trial capsule) ready for `dl-plan`.

**Done:** An offline CSP-protected trial (`engine.mjs trial`) or in-project Storybook playground rendered with real messy states, the owner settled the direction, and choices are recorded cleanly without polluting production code.

**Headless refusal:** Trials require human judgment. Under headless or pipeline runs with no human present, stop and report that interactive trial selection requires a person rather than guessing a winner.

**`mode:return-to-caller`:** When invoked from `design-loop`, return `{ status, reportPath, storybookPath, winningLayout, adjustments, simulatedBoundaries }`.

## Execution Flow

| Phase | Required Read | What Only This File Supplies |
| --- | --- | --- |
| 0 · Scoping & Distinct Avenues | [scoping-and-avenues.md](references/scoping-and-avenues.md) | Seeing vs. driving split, 4 orthogonal layout principles, avoiding palette swaps |
| 1 · Messy-Data Stress Fixture | [messy-data-fidelity.md](references/messy-data-fidelity.md) | "Twentieth review of the day", lookalike filenames, call interruption, collaborator concurrency |
| 2 · Comparative Bake-Off | [bakeoff-judging.md](references/bakeoff-judging.md) | Unanchored multi-candidate comparison and blind judging before selecting hybrids |
| 3 · Decision Capsule & Write-Back | [capsule-and-writeback.md](references/capsule-and-writeback.md) | Updating `.design-loop/workspaces/<slug>/decisions.md` and handoff to `dl-plan` |

Helper assets: [templates/trial-spec.template.json](templates/trial-spec.template.json) and `scripts/make-trial-spec.mjs`.

