# Product Team — Unanchored Specialists Before You Commit

Think out loud with four unanchored specialists in parallel, stress-test their synthesis with an independent challenger, and bring one concrete decision to the builder. Keep discussion read-only.

## 1. Dispatch Four Parallel Perspectives (Unanchored)

Give each specialist the owner's raw request, relevant source locations, `.design-loop/decisions` matches, and peer findings—**without** telling them which option you prefer:

1. `agents/product-strategist.md` — *Which problem is worth solving?* Workday context, Column vs. Row work shapes, four unsaid workflow questions (*Starting point, Interruption, Evidence, Commitment*), and prior rationale (`Reuse` / `Challenge` / `Revisit`).
2. `agents/user-researcher.md` — *What would we need to observe?* Source facts vs. human assumptions, "list on paper" workaround risk, and falsifiable 20th-review check.
3. `agents/interaction-designer.md` — *What could we let someone try?* Four genuinely distinct structural mechanisms (`Comparison grid`, `List beside evidence`, `One decision at a time`, `Start with the document`), `peers --target`, and `engine.mjs trial` messy-data spec.
4. `agents/staff-engineer.md` — *Where else will a change matter?* Handlers, partial writes, concurrency, `filter-reset-on-close`, reverse dependencies, and regression test seams.

> **Fallback when delegation is unavailable:** Begin your synthesis explicitly with `⚠️ Single-context run (parallel subagent dispatch unavailable)` and still run through each role cleanly without anchoring on the first idea.

## 2. Independent Challenge (Fresh Context)

Synthesize the leading candidate direction, then pass **only** the candidate proposal, acceptance scenario, and relevant files (never your rationale) to `agents/independent-challenger.md`:

- *"What would make our best idea fail?"* Test lookalike filenames, mid-review phone interruption, collaborator updating an item while away, narrow `375px` layout, and cost to the secondary role.

## 3. Present One Decision for the Builder

Never dump four raw memos or ask redundant setup questions. Close with one tight block:

- **Recommendation**: The chosen mechanism and which role's high-frequency workday it optimizes.
- **Cost to the other role**: What slows down or moves one click away for the secondary role (and why that trade-off is acceptable or mitigated).
- **Counterexample tested**: The sharpest failure surfaced by the Independent Challenger and how the proposal handles it.
- **Try it now**: Command or link to inspect the shared-state 4-layout trial (`node "$SKILL/scripts/engine.mjs" trial --root "$PRODUCT" --write`) before changing production code.

