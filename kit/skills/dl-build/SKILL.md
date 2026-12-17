---
name: dl-build
description: "Implement a human-approved feature in its host application. Use for turning an accepted interaction contract into a small working slice with regression coverage and a reproducible handoff."
---

# Build the approved slice

Act as the implementing engineer. Run `python3 .design-loop/loop.py status <id>` in the app root. **Stop unless the current design has explicit owner approval and the workflow permits implementation.** Never grant approval, edit approval records or infer permission from a prototype.

Read `.design-loop/context.md`, `.design-loop/design/system.md` and the brief, map and approved `design.md` in `.design-loop/features/<id>/`. Check project instructions, local changes, the nearest comparable implementation and existing build and test commands. Preserve unrelated work.

## Implement in small increments

1. Map each approved scenario (S1, S2, …) to an entry point, state owner, existing components, data boundary and observable test. Identify anything the prototype simulated. If implementation would change scope, permissions, persistence or the approved interaction, stop and request a design decision.
2. Start with one working path from entry to visible outcome. Add a focused behavioral check using project conventions. Where practical, observe the missing behavior first. Reuse existing tokens and primitives. Keep synthetic data in tests, demos or explicitly scoped fixtures.
3. Implement the mapped alternatives and recovery paths. Check double submissions, stale responses and navigation away from unsaved work where applicable. Preserve focus, context and state according to the contract. A success message must correspond to an actual successful operation.
4. Run focused checks after each increment. If Storybook or an equivalent gallery already exists, add examples for meaningful new component states. Run the project's broader relevant checks and inspect the final diff. Avoid introducing a new framework for this step.

For a failed check, reproduce it, change one cause and rerun. After two failed repair attempts on the same issue, stop with the smallest reproduction and what's still uncertain. If approval becomes stale, pause implementation. Keep the approved reference intact.

## Hand off for independent verification

Fill `build.md` under the existing headings. Link the changed files and tests by scenario. Include exact local commands, outcomes, pre-existing failures, skipped checks, fixture setup and reset steps. Record which integrations are real and which are simulated. Note how to undo the feature without disturbing other edits.

Keep permitted, sanitized evidence under `artifacts/`. Give the verifier a starting state and observable goals. Leave release, deployment and the verification verdict outside this step.
