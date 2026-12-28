# Phase 0: Triage Scope & Surface the Four Unsaid Questions

Never launch heavy multi-agent workflows for a clear single-file fix, and never rubber-stamp a multi-role workflow problem with a superficial brainstorm. Classify the tier from bounded reads and one quick context dump first.

## 1. Run `explore-context.mjs` (Read-Only)

Run the lightweight context gatherer before asking the user anything:

```sh
node "$SKILL_DIR/scripts/explore-context.mjs" --root "$PRODUCT" --target "$FILE" --query "terms"
```

This pulls active `.design-loop/decisions/*.md` (`Reuse / Challenge / Revisit`), detected Column-vs-Row `workShapes`, and static `peers` findings (`teammate-picker-drift`, `filter-reset-on-close`, `work-shape-matrix`) in a single safe JSON payload. If `issues` is not empty, the sections it names are `null` because they could not be read. Don't treat them as empty.

## 2. Select Scope Tier

| Signal | Lightweight | Standard | Deep |
| --- | --- | --- | --- |
| **Ambiguity** | Single clear question or narrow bug symptom | Competing interaction paths or dropped state | New workflow, competing user roles, or cross-feature change |
| **Domain / Roles** | One obvious user, one control | 1–2 screens + sidebar/drawer + persistent filter | Multiple roles (Column finisher vs. Row auditor), concurrency |
| **Actions Required** | Read target file + sibling caller; reply in chat | Run `explore-context.mjs` + compare 2–4 mechanisms | Full 4-specialist parallel dispatch + `Independent Challenger` + `dl-trial` |

When uncertain between two tiers, step up one tier for safety without padding prose.

## 3. Audit the Four Unsaid Workflow Questions

Before framing any solution on `Standard` or `Deep` tasks, inspect code and existing artifacts against all four workday dimensions:

1. **Starting point**: How do people arrive on review 20 of the day—after 19 prior items, with stale search/filter text, near-identical file names, and half-finished tabs?
2. **Interruption**: What breaks mid-task when a phone call pulls someone away for 10 minutes, when they close a detail panel between item 6 and item 7, or when a browser tab sleeps?
3. **Evidence**: What minimum proof must sit right beside the commit button so an exhausted reviewer does not click the wrong near-identical item (`v2.csv` vs. `v2-final.csv`)?
4. **Commitment**: What separates a draft from an irreversible team sign-off? Can a mistake be undone cleanly without overwriting a collaborator's concurrent update?

## 4. Worked Triage Examples

- **"Fix typo on Sign-off button label"**: `Lightweight` — verify target file (`AssessmentDetail.tsx`), patch directly or reply in chat; skip multi-specialist ceremony.
- **"Closing review panel clears the user's filter between item 6 and 7"**: `Standard` — `explore-context.mjs` confirms `filter-reset-on-close`, inspect sibling queue persistence, preserve active filter + add regression test.
- **"Redesign compliance sign-off for Assessment Leads and Retention Specialists"**: `Deep` — Column vs. Row tension + teammate pickers + concurrency -> full parallel 4-specialist team + Independent Challenger -> `dl-trial`.

## 5. Non-Blocking Routing Guardrail

Never stall waiting on exhaustive questionnaires. Anything settled in code, `.design-loop/decisions/*.md`, or tests is already answered—surface only genuine unresolved product trade-offs and continue independent source checks in parallel.

## 6. Clean Exit Signal (`mode:return-to-caller`)

When invoked internally by `@design-loop`, include a compact `Carrying forward` summary naming settled decisions, unresolved work-shape trade-offs, and target files so downstream `dl-trial` or `dl-plan` inherits verified context without re-scanning.
