# Intake: Single-Tag Routing Across Design Loop Skills

When tagged via `@design-loop` or `/design-loop`, the user never has to know which internal module to invoke. Classify the request from its real shape, bounded inline reads, and active workspace state, then orchestrate the right specialized `dl-*` skills automatically in sequence.

## 1. Classification Precedence

Evaluate in strict top-to-bottom order and take the **first** matching route:

1. **Storybook Gallery Setup**: User asks to set up Storybook, initialize a component gallery, or continue an incomplete starter gallery.
   - Route to `dl-storybook` (appending read-only constraint if discussion only). Never hijack into product init.
2. **Whole-Product Onboarding / Init / Survey**: User asks to initialize, audit the entire app, or complete pending survey areas.
   - Route to `dl-init` (keeping `--read-only` if requested without writes).
3. **UI Craft, Critique, Polish, Hardening, or Design System Inspection**: Request focuses on layout craft, visual hierarchy, accessibility, contrast, spacing, UX copy clarity, anti-slop cleanup, or token extraction.
   - Route to `dl-craft` (always enforcing the [craft floor](craft-floor.md) before any UI edit).
4. **Interactive Messy-Data Trial / Bake-Off**: Request asks to compare distinct UI mechanisms side-by-side, prototype an interaction, or test layouts before committing code.
   - Route to `dl-trial` (producing a 4-layout shared-state HTML or Storybook trial on realistic messy items).
5. **Product Discovery, Brainstorming, Strategy, or Work-Shape Conflict**: Product direction is unsettled, requirements are fuzzy, two roles work across Column vs. Row in orthogonal ways, or parallel specialist input is needed.
   - Route to `dl-explore` (`--phase team` when multi-perspective dispatch applies).
6. **Bug Diagnosis or Narrow Pre-Specified Minor Fix**: Concrete failing symptom, dropped filter on close, partial write race, or a clearly specified minor correction with no authority/workflow change.
   - Run `diagnose.md` first. Reassess after root cause: any shift in authority, workflow, or destructive consequences routes back to `dl-explore` / `dl-trial` + design approval before building.
7. **Implementation Plan or Approved Feature Build**: Request asks for an implementation plan (`dl-plan`) or explicitly asks to build/implement an approved direction (`dl-plan` -> `dl-build` -> `dl-verify` -> `dl-compound`).
   - Discussion/planning stops cleanly in chat with zero file edits. Authorized builds execute vertical slices cleanly under compaction-proof ledgers and close with blind multi-role verification (`dl-verify`) and counterfactual compounding (`dl-compound`).

## 2. Mode & Carrier Envelope (`mode:return-to-caller`)

When `@design-loop` chains multiple `dl-*` skills internally:
- Pass prior outputs explicitly as data: `{ resolvedRoot, targetFiles, settledDecisions, activeWorkShapes, chosenLayout }`.
- Child skills invoked with `mode:return-to-caller` return control and structured results cleanly to `@design-loop` instead of printing recursive navigation menus.
- A non-code request (`brainstorm`, `compare`, `strategy`, `critique`, `audit`, `trial`) ends with that result in chat (or saved preview report if explicitly requested) and never branches into unrequested code edits.

## 3. Continuous Execution & Escalation

Do not stall between safe read-only steps. Keep clear independent checks moving in parallel, bring back **one consequential decision at a time** when human input genuinely changes the product direction, and invoke host-appropriate tools via `references/hosts/*.md`.

