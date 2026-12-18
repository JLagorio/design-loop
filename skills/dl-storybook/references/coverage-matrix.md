# Storybook Coverage Matrix, Parallel Discovery & Verification

A starter story for `Button` does not equal a component gallery. Gallery setup tracks every eligible component cleanly until covered, intentionally excluded, or verified at rendered runtime.

## 1. Run Non-Executing Setup Discovery First

Run static gallery discovery before writing stories or running project build scripts:

```sh
node "$SKILL/scripts/engine.mjs" storybook --setup --root "$PRODUCT" --json
```

Inspect:
- `counts`: `targets`, `likely shared`, `feature candidates`, `withSource`, `unlinked`, `mapped`, `excluded`, `verified`
- `openQuestions`: Consequential scope/provider/theme questions (bring **one question at a time** to the owner)
- `dispatch`: Three parallel independent discovery roles (`foundation`, `shared`, `workflows`).

## 2. Parallel Discovery Before Mass Authoring

Dispatch `foundation`, `shared`, and `workflows` in parallel using `packages/storybook` setup packets:
- **`foundation`**: Design tokens, CSS custom properties, typography/spacing scales, decorators/themes needed for realistic rendering.
- **`shared`**: Reusable primitives (`ui/`, shared pickers) checking `teammate-picker-drift` and `shared-control-bypass` before duplicating controls.
- **`workflows`**: Screen/feature candidates checking real consumer state, error/empty states, lookalike filenames, and missing upload banners.

Preserve manual owner exclusions explicitly via setup matrix input (`--input`) so discarded scaffolding never triggers fake coverage gaps.

## 3. CSF3 Stories, Interactive `play` & `--require-complete`

- Author CSF3 stories with realistic messy arguments (long filenames, missing evidence state, active filters, disabled reasons)—avoid dummy `Lorem ipsum` or `Click me` mocks.
- Include deterministic `play` functions exercising focus return, filter retention, and keyboard shortcuts (`J`/`K`/`Escape`).
- Run `--compile` only inside trusted approved checkouts, run `engine.mjs browser` (`--widths 375,1280 --axe`), and close only when `storybook --setup --require-complete --json` exits `0`.

## 4. Worked Matrix Exclusion vs. Feature Mapping Example

```json
{
  "mappings": [
    { "target": "src/ui/TeammateCombobox.tsx", "category": "shared", "story": "src/ui/TeammateCombobox.stories.tsx" },
    { "target": "src/Assessments/AssessmentDetail.tsx", "category": "feature", "story": "src/Assessments/AssessmentDetail.stories.tsx" }
  ],
  "exclusions": [
    { "target": "src/legacy/OldPrintShim.tsx", "reason": "Deprecated print wrapper scheduled for deletion" }
  ]
}
```

Never mark gallery setup verified while unmapped production components remain open without an explicit story or recorded exclusion.
