---
name: dl-explore
description: Run unanchored Product, Research, Design, and Engineering perspectives with an Independent Challenger to frame work shapes, resolve fuzzy product problems, and converge on one reversible direction before building.
argument-hint: "[feature idea, workflow tension, or role problem] [mode:return-to-caller]"
---

# Explore Product Direction & Team Perspectives

<SUBAGENT-STOP>
When dispatched as an isolated specialist (`templates/specialist-brief.md`), execute only your role and `< 250-word` output contract. Do not invoke `dl-explore`.
</SUBAGENT-STOP>

**Outcome:** A concrete, evidence-grounded product framing—right-sized from one chat synthesis (`Lightweight`) to an interactive 4-role synthesis + Independent Challenger verdict (`Standard` / `Deep`)—so `dl-trial` or `dl-plan` can execute without guessing user roles, interruption boundaries, or exceptions.

**Done:** Either `Lightweight` work answered cleanly in chat with zero premature files, OR `Standard` / `Deep` exploration completed source grounding, Column-vs-Row work-shape checks, unanchored specialist + challenger synthesis, and presented **One Decision for the Builder**. Never edit application source files from this skill.

**`mode:return-to-caller`:** When invoked internally by `design-loop`, skip handoff menus and return `{ status, tier, workShapes, settledDecisions, recommendation, costToOtherRole, trialCommand }` directly to the caller.

## Execution Flow

Read only the reference named for your current step—never dump every playbook before triaging scope.

| Phase | Required Read | What Only This File Supplies |
| --- | --- | --- |
| 0 · Triage & 4 Unsaid Questions | [phase-0-triage.md](references/phase-0-triage.md) | `Lightweight / Standard / Deep` tier selection, tripwires, and the 4 unsaid workflow questions |
| 1 · Dialogue & Grounding | [dialogue-and-grounding.md](references/dialogue-and-grounding.md) | Look-Before-You-Ask rule, user vocabulary mirror, ~200-word first message, and opt-out draft |
| 2 · Work-Shape Tension | [work-shapes.md](references/work-shapes.md) | Orthogonal Column vs. Row detection, role frequency vs. exception handling |
| 3 · Team + Challenger | [team-perspectives.md](references/team-perspectives.md) | Parallel unanchored 4-specialist dispatch, `⚠️ Single-context run` fallback, Independent Challenger |
| 4 · Claim Verification | [claim-verification.md](references/claim-verification.md) | Fresh-context verification (`confirmed file:line \| refuted \| unverifiable`) during user think-time |

Helper assets: [templates/specialist-brief.md](templates/specialist-brief.md) and `scripts/explore-context.mjs`.

