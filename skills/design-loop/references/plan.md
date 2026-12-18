# Make the Next Change Executable

Convert validated choices into an unambiguous, vertical-slice implementation plan with exact file paths, seams, risk-first sequencing, and verification commands.

## 1. Check for Direct Exemption vs. Vertical-Slice Plan

Skip heavy plan ceremonies only when **every** condition for a Direct pass holds:
- Change fits cleanly in a single coherent edit with no unsettled product behavior, authority change, or workflow fork.
- Exact target files and verification test command are clear from inspection.

Otherwise write a complete vertical-slice plan while keeping discussion read-only unless building was explicitly requested. If resuming an active workflow, inspect `.design-loop/workspaces/` and workflow state before proposing new steps.

## 2. Map Simulated Decisions to Production Code

Never leave prototype tricks or silent omissions implicit. Include an explicit delta table when promoting a trial (`engine.mjs trial`) or strategy into code:

- **Carrying forward**: Cite active `.design-loop/decisions/*.md` choices (`Reuse` / `Challenge` findings) and user selections verbatim.
- **Simulated -> Production mapping**: Name each hardcoded/mocked state in the trial (lookalike list, simulated collaborator update, in-memory drafts) and bind it to the real store/API owner and failure recovery path.
- **In-scope reuse**: Cite `peers --target` and `impact` outputs naming the exact shared primitive, hook, or token to reuse—never create a 5th sibling teammate picker or un-tokenized override.

## 3. Sequence Risk-First Slices

Order tasks so risky assumptions fail earliest:

1. **Task 0 (Risky seam / reproduction)**: Write or verify the failing regression test first (e.g., item 6 close preserves filter for item 7; concurrent collaborator edit preserves conflict warning) and verify dependencies/commands run cleanly in this checkout.
2. **Vertical tracer slices**: Implement complete narrow paths from UI trigger -> state owner -> persistence -> recovery/error state -> focus return, rather than isolated un-wired utility layers.
3. **Name proposed new files explicitly** and list protected files/invariants that must remain unchanged.

## 4. Specify Executable Verification & Plan Challenge

For each critical acceptance case, define:
- **Trigger** (user action or condition at `file:line`),
- **Observable result** (DOM/state/persistence outcome),
- **Forbidden side effect** (e.g., dropped filter, overwritten collaborator sign-off, focus trap),
- **Verification mode** (unit/integration test, `dl-verify` blind packet, `engine.mjs browser` widths `375` & `1280`, or pending unrun check).

Before presenting a substantial plan, run a fresh-context challenge (or `dl-plan` reviewer check) specifically looking for omitted reverse-dependency callers, `teammate-picker-drift`, `filter-reset-on-close`, or untested recovery branches. Replace weak assertions, summarize only verified checks (never claim proposed tests passed), and respect read-only boundaries.

## 5. Plan Completeness Checklist Before Hand-Off

Confirm every item below passes before marking a plan ready for `dl-build`:
1. Every changed UI file was checked with `peers --target` (no unresolved `teammate-picker-drift`, `filter-reset-on-close`, or ignored shared control).
2. Every active `.design-loop/decisions/*.md` match is explicitly listed under `Carrying forward:` (with `Challenge` / `Revisit` assumptions addressed).
3. Simulated trial shortcuts (`drafts`, collaborator toggle, missing upload) map explicitly to real state owners and error recovery paths.
4. Verification commands include exact unit/integration test paths, keyboard checks, and `375px` / `1280px` viewport checks rather than generic *"verify manually"* placeholders.
5. Rollback boundary isolates new behavior cleanly behind existing interfaces so reverting Task 2 leaves Task 1 tests and adjacent queues intact.
