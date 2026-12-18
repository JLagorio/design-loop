# Tracing Impact, Risk Ordering & Recovery Seams

Before naming files to edit inside a plan, map reverse dependencies and sibling workflow patterns using static engine tools rather than grepping blindly.

## 1. Run Mandatory Dependency & Peer Checks

Execute both read-only engine checks against every existing target file:

```sh
node "$SKILL/scripts/engine.mjs" impact --target "$FILE" --root "$PRODUCT" --json
node "$SKILL/scripts/engine.mjs" peers --target "$FILE" --root "$PRODUCT" --json
```

Inspect:
- **Reverse consumers (`impact`)**: Which callers, shared stores, or route wrappers depend on the component/module signature? Name any **protected files** whose external contract must remain unbroken.
- **Workflow & control drift (`peers`)**: Does the plan touch a screen flagged for `teammate-picker-drift`, `filter-reset-on-close`, `work-shape-matrix`, or `shared-control-bypass`? Consolidate toward the shared primitive rather than adding a 5th one-off control.

## 2. Four Production Failure Seams Every Plan Must Address

1. **Panel-close & re-entry persistence**: Explicitly plan where `activeId`, `filter`, scroll position, and initiating button focus live when a drawer/modal closes between item #6 and item #7.
2. **Concurrent collaborator mutations**: Specify what happens when user B completes or flags row #18 while user A has row #19 open (`Column` vs. `Row` synchronization). Read-then-write without version/timestamp verification corrupts audit logs.
3. **Partial writes & idempotent retry**: If sign-off persists a review status and attaches an audit comment in two steps, state how partial failure surfaces to the user and how retry avoids double-writing.
4. **Accessible & mobile fidelity (`dl-craft`)**: Name how `J/K/A/F/D` shortcuts avoid colliding with focused `<textarea>`/`<input>` elements and how `375px` layouts preserve lookalike filename suffixes.

## 3. Acceptance Matrix (No Vague `"Write Tests"` Lines)

Every task in the plan pairs exact **Trigger -> Observable Result -> Forbidden Side Effect -> Verification Command**:
- Ban vague bullets like *"Add unit tests for review flow"*.
- Require concrete test assertions (e.g., *"Opening item 6 with filter `'Needs sign-off'`, closing panel via `Escape`, asserts filter value remains `'Needs sign-off'` and focus returns to row 6 trigger"*).
- Also define the clean rollback boundary if a slice reveals a blocked backend contract mid-build.

```markdown
| Case | Trigger | Observable Result | Forbidden Side Effect | Command |
| --- | --- | --- | --- | --- |
| Filter survival | Open #6 filtered, Escape | Focus #6, filter kept | `setFilter('')` called | `node --test tests/review-filter.test.ts` |
| Stale collaborator | #18 signed remotely, A saves | Conflict banner shown | Silent overwrite | `node --test tests/concurrency.test.ts` |
| Mobile reflow | Viewport `375px` | Full filename suffix visible | Horizontal scroll / clipped CTA | `engine.mjs browser --widths 375` |
```

## 4. Protected Files & Sibling Consumer Guardrail

Always list every file or shared export whose interface must stay backward-compatible across unmigrated callers reported by `engine.mjs impact`, alongside exact rollback steps if Task 2 exposes an unexpected server schema mismatch.

## 5. Common Planning Blind Spots

- Omitting keyboard focus return from drawer closes (`handleClosePanel`) when converting a mockup into React state.
- Forgetting to include shared peer pickers (`teammate-picker-drift`) discovered in sibling routes.
