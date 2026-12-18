# Vertical-Slice Structuring & Simulated-to-Production Deltas

Plans fail when they decompose horizontally ("Task 1: build DB helpers, Task 2: build 4 UI components, Task 3: wire together on Friday") or silently carry mockup shortcuts from an interactive trial into production.

## 1. Check Direct One-Pass Exemption First

Skip full plan files only when **all four** hold:
- Change fits cleanly in one localized edit with zero schema, authority, or workflow shifts.
- Zero sibling `teammate-picker-drift`, `filter-reset-on-close`, or Column/Row synchronization impacts exist.
- No trial (`dl-trial`) or settled `.design-loop/decisions/*.md` constraints need cross-session tracking.
- A single clear command verifies the behavior immediately.

Otherwise author a full vertical-slice plan following `templates/implementation-plan.md`.

## 2. Carry Forward Settled Decisions Explicitly

Query `.design-loop/decisions/` first (`engine.mjs decisions --query ...`):
- List active **Reuse** constraints verbatim in `Carrying Forward:` so downstream `dl-build` subagents never override an owner choice for convenience.
- Flag any **Challenge** or **Revisit** item explicitly so Task 0 resolves or tests it before building around old assumptions.

## 3. Map Every Trial Simulation to Production Reality

When implementing a winner from `dl-trial` (`Comparison grid` / `List beside evidence` / `One decision at a time` / `Document-first`), add a strict **Simulated -> Production Delta** table:

| Trial Simulation (`engine.mjs trial`) | Required Production Owner | Recovery & Edge Behavior |
| --- | --- | --- |
| In-memory `state.filter` | URL search params or store slice | Close/cancel keeps active filter untouched; only explicit Clear resets |
| Preloaded `drafts[id]` map | Unsaved draft state keyed by item ID + revision | Survives call pause, view switch, and accidental escape |
| Toggle `"Collaborator Updates #18"` | Version/ETag check + server subscription/poll | Blocks blind overwrite; displays stale-item conflict banner |
| Static `evidenceStatus: 'missing'` | Server artifact metadata validation | Disables clean Sign-off button or requires audited exception note |

## 4. Tracer-Bullet Task Ordering

Break work into end-to-end slices that each stay buildable, testable, and revertible cleanly—putting the highest-risk integration seam or failing regression test **first**, not last:

```markdown
- Slice 1 (Riskiest seam): Failing regression test proving panel close resets filter on #6 -> #7, fixed in shared state store + focus return.
- Slice 2 (Peer consolidation): Migrate 4 inconsistent teammate pickers onto shared TeammateCombobox without breaking caller props.
- Slice 3 (Concurrency & missing upload): Version-check guard on sign-off + disabled Approve gate on missing evidence + J/K/A/F/D bindings.
```

Each slice finishes with runnable test verification and a clean commit seam rather than leaving dangling un-tested UI or orphaned backend helpers.

## 5. Pre-Hand-Off Sanity Verification

Confirm `engine.mjs decisions --query ... --root "$PRODUCT"` returned no unhandled `Challenge` or `Revisit` conflicts and that every task file path exists (or is explicitly listed under *New Files*) before passing the plan into `dl-build`.
