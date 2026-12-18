# Develop Ideas Before Picking One

Generate genuinely different structural mechanisms before converging on one design. Start from the real workday breakdown—never from surface styling tweaks or unexamined solution assumptions.

## 1. Separate Symptom From Mechanism

When only a symptom is reported, **investigate different explanations before narrowing**. For example, duplicate work on a review queue can stem from a silent auto-save without pending state, a panel close handler dropping an active filter, or two roles touching the same records in orthogonal directions.

- Look for **at least two distinct** mechanisms across plausible paths within the requested scope (and prefer three to four distinct structural directions on open interaction problems).
- Show which observable check separates the competing explanations.
- If source evidence only supports one explanation, name the missing check rather than fabricating extra theories.

## 2. Force Non-Obvious Structural Axes

The first two ideas most sessions produce are minor variations on the same layout. Reject cosmetic variations ("same drawer with rounded corners") and explore at least one axis from each pair:

| Structural Lever | Option A vs. Option B | What Changes for the User |
| --- | --- | --- |
| **Timing of commitment** | Inline immediate commit vs. Staged pending batch | Speed on happy path vs. safe recovery across interruptions |
| **Work shape alignment** | Column (finish one record across checks) vs. Row (finish one requirement across records) | Deep single-item context vs. high-throughput cross-record triage |
| **Visible context** | Split queue + detail vs. Single-item keyboard focus vs. Document-first artifact | Queue awareness vs. reduced visual clutter vs. lookalike filename verification |
| **Step elimination** | Keep explicit confirmation vs. Auto-advance with one-keystroke undo | Deliberate guard on high-risk actions vs. 20th-review ergonomics |

Try inversion (*what if the detail drawer disappeared completely?*), constraint removal (*what if offline drafts never synced until explicit sign-off?*), and neighboring-domain analogies (*code diff triage vs. inbox batching*).

## 3. Keep Mechanism Distinct From Architecture

Stay at **mechanism / product shape granularity** during brainstorming—do not derail ideation with premature table schemas, class names, or state-management libraries:

- **Good mechanism contrast**: *"Keep the queue filter pinned while a single-item review panel opens beside it"* vs. *"Replace the queue view with a document-first triage strip during sign-off."*
- **Wrong premature detail**: *"Dispatch a Redux thunk in `useAssessmentFilter` and add an `isPending` boolean column."*

Architectural translation happens later during planning once the human selects the product mechanism.

## 4. Worked Mechanism Comparison Example (Teammate Picker & Review Queue)

Instead of asking *"Should we redesign the review drawer?"*, frame concrete diverging mechanisms:
- **Mechanism A (Consolidated Shared Picker)**: Replace four inconsistent pickers (`teammate-picker-drift`) with one keyboard-accessible combobox while keeping the existing row table layout. Costs zero screen relearning; leaves multi-column evidence comparison dense on narrow screens.
- **Mechanism B (Split Queue + Persistent Inspector)**: Keep filtered item rows on the left (`19 of 20`), surface full artifact filenames and assignee picker on the right, and lock panel close so active filters stay pinned. Prevents `filter-reset-on-close`; trades horizontal space on `375px` mobile.
- **Mechanism C (Keyboard-First Single Decision Card)**: Step through filtered items one card at a time (`J/K/A/F/D`), reserving assignee picking for explicit flags. Fastest at review #20; hides peer lookalike filenames unless surfaced inline.

## 5. Evaluate Against Realistic Messy Data

For every surviving idea (`2–4` directions max):

1. Describe what a person actually sees and does differently at review `19 of 20` under phone interruption, missing artifacts, or lookalike filenames (`Q3-Export-v2.csv` vs. `Q3-Export-v2-final.csv`).
2. Identify the concrete failure mode or secondary-role cost each idea introduces.
3. Give a cheap, concrete way to test which option wins—preferring an interactive `engine.mjs trial` preview over hypothetical polling.

If the owner asked for ideas only, leave the option field open. If they asked for a recommendation too, transition into explicit comparison criteria before choosing. Never create unsolicited feature backlogs or speculative code edits.
