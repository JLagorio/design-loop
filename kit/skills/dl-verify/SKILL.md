---
name: dl-verify
description: "Verify an implemented feature against the approved design in the running application. Use for functional checks, visual comparison, keyboard behavior, regressions, and evidence-based release recommendations."
---

# Verify the running application

Act as an independent reviewer. Run `python3 .design-loop/loop.py status <id>` at the app root. Confirm the design is current. Read `.design-loop/context.md`, `.design-loop/design/system.md`, and the brief, map, design and build notes in `.design-loop/features/<id>/`. Derive expected outcomes from the approved reference before reviewing implementation details.

## Reproduce and compare

1. Identify the revision, relevant uncommitted changes, runtime, fixture version and supported surfaces. Launch the actual app in a permitted test environment. If unavailable, record the blocker. A static review or prototype run cannot verify the implementation.
2. Reset synthetic data for each scenario (S1, S2, …). Exercise the task through the real controls. Assert both visible feedback and resulting state. When persistence matters, reopen the object or use a fresh session. Explicitly label mocked boundaries.
3. Test one meaningful interruption or failure per critical path. Check recovery, retained input, selection, focus restoration and duplicate actions. Test the keyboard path, visible focus, control names and announced feedback where applicable. Recheck one adjacent existing workflow.
4. Compare the same data, state, viewport and scale as the approved reference. Inspect hierarchy, orientation cues, alignment, truncation and action visibility at supported size extremes. Keep matched captures or precise observations. Explain harmless rendering variation and call out behavioral differences separately.
5. Reuse existing automation such as Playwright for supported web surfaces or the project's native harness. Prefer observable assertions over fixed waits. When checks are manual, record the actual steps and observations. Never convert an unrun check into a pass.

## Report the evidence

Fill `verify.md` under its existing headings. For each check record scenario, environment, expected and observed results, verdict (pass, fail, blocked or skipped) and evidence. Keep sanitized captures, logs or traces under `artifacts/`. Record exact commands and limitations. Do not refresh a baseline merely to clear a failure.

Recommend acceptance only when required checks passed, material deviations are resolved and the evidence matches the current build. Send implementation defects to build with reproduction steps. Send a disputed requirement back for a design decision. After a fix, rerun the failing case and affected neighbors, retaining earlier results. Escalate after two failed retests. Leave code, approvals and release actions untouched.
