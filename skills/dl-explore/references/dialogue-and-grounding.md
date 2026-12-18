# Dialogue, Source Grounding & Non-Anchoring Rules

Good discovery saves the user from explaining what their repository already proves, while never hallucinating human habits from static TypeScript/JSX files.

## 1. Look Before You Ask

Before sending your first message on an existing codebase:
1. Read the entry component/route and trace actions (`onClick`, `onSubmit`, close handlers) to the state store and persistence target (`file:line`).
2. Check sibling pickers/panels for existing conventions (`explore-context.mjs` reports `teammate-picker-drift`, `filter-reset-on-close`, and `shared-control-bypass`).
3. Check `.design-loop/decisions/*.md` so previously settled choices are carried forward via **Reuse**, flagged if assumptions shifted (**Challenge**), or re-checked if cited lines drifted (**Revisit**).

Never ask the owner where a file lives or what a handler currently clears when reading 3 files settles it in seconds.

## 2. Mirror the User's Vocabulary

- If the user wrote in **product language** (*"when someone checks payroll access before signing off"*), reply in product terms—name pages, workflows, and consequences as a person experiences them rather than dumping raw filenames or hook identifiers.
- If the user used **code symbols** (*"`AssessmentDetail` clears `filter` in `handleClosePanel`"*), anchor each source observation concisely with `(file:line)`.

## 3. First-Message Shape (~200 Words)

Keep your opening synthesis sharp enough to correct in 15 seconds:

1. **Echo & ground**: Restate the goal and workday moment in plain words, plus the 2–3 repo facts that actually change what we can build (e.g., an existing `filter-reset-on-close` bug or an already-shipped sibling picker).
2. **Surface one high-leverage fork**: Ask the single question whose answer changes the structural direction most—explicitly showing **what Option A buys vs. what Option B costs**.
3. **Opt-out concrete proposal (when not asked for pure open brainstorming)**: Close with *"If I were designing this myself, I would..."* sketching the concrete workday experience and offering to spin up a shared-state `dl-trial` preview or take corrections directly.

## 4. Mechanism Granularity vs. Implementation Leak

Keep dialogue on **product mechanism** (*"Keep the queue filter pinned when opening item detail in a split pane"* vs. *"Replace the grid with one-at-a-time keyboard triage"*). Defer file renames, hook refactoring, and CSS class structures to `dl-plan` after the mechanism wins.

| Right Level (Mechanism) | Wrong Early Leak (Architecture) |
| --- | --- |
| *"Keep queue position and active filter pinned when previewing evidence"* | *"Lift `filter` into URL query param via React Router `useSearchParams`"* |
| *"Require explicit override reason when expected log is missing"* | *"Add nullable `override_note` VARCHAR column in migration 014"* |

Stop dialogue immediately when only one mechanism is viable, the user confirms your direction, or the user asks you to skip questions and generate a trial or build.

## 5. Anti-Patterns During Exploratory Dialogue

- **Survey fatigue**: Asking four separate meta-questions about user personas, edge cases, and database layout in round one before reading existing source code.
- **Technical jargon mismatch**: Quoting raw Zustand action names to a founder who asked about *"why reviewers lose their place on item #7"*.
- **Silent assumption lock-in**: Guessing whether the Column lead or Row specialist works more often without checking `.design-loop/decisions/` or asking the one discriminating question.
- **Unanchored self-debates**: Inventing two strawman alternatives that minorly tweak button placement instead of contrasting genuinely distinct structural workflows.
- Always link back cleanly to observed evidence (`file:line`) when proposing concrete trade-offs so engineering feasibility stays anchored in reality.
- Never bundle unrelated cleanups into an exploratory product discussion.
