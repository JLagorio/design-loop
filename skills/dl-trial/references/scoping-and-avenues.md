# Scoping & Designing Four Genuinely Distinct Avenues

A choice between four minor tweaks of the same drawer wastes the user's time and manufactures false confidence. Each layout avenue in a trial must test a different organizing principle.

## 1. Classify What Needs Proof: Driving vs. Seeing

Decide first what could invalidate the team's direction:
- **Settled by driving (workflow & state continuity)**: Triage throughput at item `19 of 20`, keyboard shortcut speed (`J/K/A/F/D`), filter survival on close, interrupted draft preservation, and concurrent collaborator awareness. Always use shared-state interactive `engine.mjs trial`.
- **Settled by seeing (hierarchy, tokens, narrow viewports)**: Whether long filenames wrap cleanly without hiding `-final.csv`, whether action groups read clearly at `375px` mobile vs. `1280px` desktop, and whether contrast clears the floor in `dl-craft`. Never build only an abstract box diagram for a visual question.

## 2. The Four Required Structural Principles

Write a one-sentence organizing principle for each avenue *before* running `make-trial-spec.mjs`. If two collapse into the same sentence, replace one:

1. **A · Comparison Grid**: Organize horizontally across items so the user spots differences in status, lookalike evidence filenames, and owners across rows at once. Emphasizes breadth; hides long-form artifact reading.
2. **B · List Beside Evidence**: Organize as persistent master queue on the left anchored beside deep evidence and draft note on the right. Preserves location + filter continuously; constrains horizontal width on narrow laptops.
3. **C · One Decision at a Time**: Organize sequentially around a single focused decision card with fast keyboard shortcuts (`J`/`K` next/prev, `A`/`F`/`D` decide) and zero neighboring row noise. Maximizes focus speed; hides peer lookalike rows and cross-record patterns.
4. **D · Start With the Document**: Lead directly with the evidence artifact or missing-upload warning as the canvas centerpiece, keeping review actions anchored in the margin. Eliminates wrong-file rubber-stamping; trades away batch queue orientation.

## 3. Shared-State Switching Invariant

All four layouts **must share one reactive state object** (`activeId`, `filter`, `decisions`, `drafts`, `interrupted`, `collaboratorUpdated`):
- Switching `Split -> Focus -> Grid -> Document` mid-review at item #19 **never** resets the filter, drops a half-typed draft note, or jumps back to item #1.
- Switching layouts must visibly update a `#view-shift` live region explaining what cues newly appeared and which cues disappeared so the owner directly experiences the cost of each geometry.

## 4. Generating the Shared-State Trial & Storybook Playground

Run `make-trial-spec.mjs` from the project root to apply local CSS custom properties and write the offline CSP-locked HTML trial (and optional Storybook playground):

```sh
node "$SKILL_DIR/scripts/make-trial-spec.mjs" --root "$PRODUCT" --slug "review-flow" --storybook "src/stories" --build
```

Verify that switching tabs `A <-> B <-> C <-> D` preserves `#19 of 20`, active filter `"Needs sign-off"`, and partial draft text before presenting the link to the owner.

## 5. Invalid Avenue Red Flags

- Two avenues differ only by background shade, card border radius, or drawer animation speed.
- The "focused" card hides lookalike evidence suffixes while keeping full approval buttons enabled.
- Filter dropdowns disappear cleanly on one tab and reappear reset to `"All"` when switching back.
- Keyboard shortcuts in Focus capture keystrokes while typing inside the draft note `<textarea>`.
- Mobile collapse below `760px` hides active queue position (`#19 of 20`) or the collaborator warning banner.
- Two avenues reuse identical master-detail DOM structure with only header color or card padding differences.
- Confirm each generated trial applies accessible contrast (`>= 4.5:1`) on warning banners, pills, and focused keyboard outlines across tabs.
- Verify custom `--input` trial specs preserve unique record `id` values and valid `evidenceStatus` enums (`present`, `lookalike`, `missing`).
