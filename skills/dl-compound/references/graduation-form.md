# Three-Rung Graduation Ladder & Rationale Decision Format

Prose notes are the *lowest* form of durable memory—because prose drifts while types, shared components, and tests fail fast in CI. Always push knowledge as high up the ladder as it cleanly fits.

## 1. Graduate Up the Ladder First

1. **Rung 1 — Code & Type System**:
   - Did we discover `teammate-picker-drift` (4 pickers doing the same job)? Consolidate into one shared typed component in `src/ui/` so future callers naturally import it.
   - Did a missing state cause an accidental approval? Make invalid states unrepresentable in TypeScript.
2. **Rung 2 — Regression Test or Storybook `play` Assertion**:
   - Did we fix `filter-reset-on-close` between item #6 and item #7, or lookalike truncation? Lock a focused regression test (or Story `play`) asserting the invariant continuously.
3. **Rung 3 — Rationale-First Decision (`.design-loop/decisions/<id>.md`)**:
   - Record *why* we picked a direction over a credible rival, *who* pays the cost (Column vs. Row role), and *when* future work must **Challenge** or **Revisit** it. Code can show *how*; only rationale memory preserves *why*.

## 2. Single-Decision Transfer (Zero Wait Thresholds)

Design Loop transfers `.design-loop/decisions/*.md` guidance immediately on **1 decision** (`>= 1`). Using `templates/decision-input.template.json`, author concise plain-language fields:
- `choice` & `why`: Clear mechanism and workday trade-off.
- `actors` & `assumptions`: Exact roles & operating premises (`"Single reviewer signs off sequentially"`).
- `applies_when`: Structural query terms (`["assessment", "queue", "review"]`) without copying private source strings.
- `challenge_when`: Conditions invalidating the premise (`["Multiple collaborators update assessments concurrently"]`).
- `revisit_when`: Structural triggers (`["Filter persistence or panel close handler changes"]`).
- `evidence`: 1-based `{ file, line }` source citations hashed automatically by `engine.mjs decisions`.

## 3. Atomic Write & Clean Supersession

Commit the decision cleanly via engine CLI (never hand-editing hashes):

```sh
node "$SKILL/scripts/engine.mjs" decisions --input decision.json --write --root "$PRODUCT"
```

When replacing an older choice, list its ID in `supersedes` so `engine.mjs` retires the stale record automatically without conflicting active guidance.

## 4. Counterfactual Pass vs. Skip Examples

| Situation | Counterfactual Test | Right Graduation Move |
| --- | --- | --- |
| Fixed off-by-one CSS padding typo | Would an unbriefed agent next week repeat this without prose? **No.** | Commit the CSS fix; skip writing a `.design-loop/decisions/` entry |
| Consolidated 4 drifted pickers + pinned Column vs. Row filter state | Could a fresh session accidentally re-introduce a local picker or undo split view? **Yes.** | Shared component (Rung 1) + Playwright/unit test (Rung 2) + `.design-loop/decisions/*.md` explaining *why* + `challenge_when` (Rung 3) |

## 5. Keeping Rationale Concise

Limit `choice` and `why` fields in `.design-loop/decisions/*.md` to concrete single sentences so `hook.mjs session-start` fits all active reminders comfortably within `< 250` words.
- Always attach at least one live code `file:line` reference inside `evidence` so future sessions detect stale line drift automatically.
- Keep `applies_when` aligned with domain nouns (`assessment`, `queue`, `review`) rather than generic UI component names (`modal`, `div`).
