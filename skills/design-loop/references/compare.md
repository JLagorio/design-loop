# Compare on Equal Terms

Hold competing directions to the exact same realistic starting state and failure criteria before recommending a winner. Never rig criteria to justify an initial favorite.

## 1. Lock Criteria & Baseline Before Judging

Name both the incumbent path (as control) and every proposed candidate in plain product terms. Define evaluation criteria **before** scoring or building:

1. **Primary workday frequency**: What happens across 20 consecutive reviews, not just item 1 on an empty sandbox screen.
2. **Place & interruption survival**: What stays intact when the user closes a panel between item 6 and item 7, takes a 5-minute call, or returns after a collaborator edits a row.
3. **Disambiguation at decision time**: How clearly lookalike filenames (`v2.csv` vs. `v2-final.csv`), missing uploads, and partial failures read without extra clicks.
4. **Role symmetry (`Column` vs. `Row`)**: If one role finishes one record down a column while another audits one requirement across rows, record how each layout affects both roles.

Inspect every side independently from entry through completion and return. Flag simulated steps explicitly. Never read beyond authorized owner materials when comparing external references.

## 2. Seeing vs. Driving: Choose the Right Evidence Mode

Match the comparison medium to the decision being settled:

- **Settled by driving (flows, keyboard speed, interruption, filter state)**: Do not evaluate screenshots or static boxes. Drive a shared-state trial (`node "$SKILL/scripts/engine.mjs" trial --root "$PRODUCT"`) across all four archetypes (`Comparison grid`, `List beside evidence`, `One decision at a time`, `Start with the document`) on identical messy records so switching views preserves active selection, filter, and draft notes while surfacing what cues appear or disappear.
- **Settled by seeing (density, typographic scanning, narrow `375px` hierarchy)**: Check real viewport captures at full fidelity against [craft floor](craft-floor.md).

A hybrid option is invalid unless it explicitly resolves the conflict between its combined parts (e.g., showing how inline table actions avoid crowding evidence previews on narrow viewports).

## 3. Stress-Test the Apparent Winner

Run an adversarial counterexample pass on the leading option before synthesis:

- What becomes unreachable, slower, or hidden compared to the incumbent flow?
- Where could a partial save, stale collaborator state, or `filter-reset-on-close` regression trick someone into signing off the wrong item?
- If the owner expressed an early instinct, test the strongest evidence *against* that instinct first.

## 4. Path A / Path B Synthesis & Return

When moving from raw comparison to synthesis, match confirmation weight to the stakes:

| Synthesis Path | When It Applies | What You Present Before Proceeding |
| --- | --- | --- |
| **Path A (Direct Summary)** | Pure trade-off comparison requested, OR single low-ambiguity refinement with settled constraints | Evidence matrix, decisive winner/cost, and next verify check—no extra confirmation gate |
| **Path B (Full Synthesis + Decision Gate)** | Material workflow shift, Column vs. Row impact, or unsettled primary role | `Carrying forward` settled choices, explicit cost to the secondary role, strongest Challenger failure case, and `engine.mjs trial` command |

- **Pure comparison requested**: Stop at a crisp, evidence-backed trade-off matrix showing where each option wins, where it breaks, and what unknown would flip the verdict. Avoid invented numerical scores (`4.3/5`).
- **Recommendation requested**: Name the single decisive criterion driving your pick, disclose the cost paid by the secondary role, and present one clear verification step (`dl-trial`) so the builder can feel the trade-off directly before changing production code.

## 5. Common Comparison Pitfalls to Avoid

- **Asymmetric baselines**: Testing candidate B on clean 3-item mock data while judging candidate A on messy production complaints.
- **Unresolved hybrids**: Saying *"combine the density of Grid with the clarity of Focus"* without proving how narrow viewports fit both.
- **Invisible disappearance**: Failing to record what context vanishes (e.g., lookalike neighbor rows) when switching into a focused view.
