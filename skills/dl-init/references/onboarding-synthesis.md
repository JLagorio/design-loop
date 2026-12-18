# Onboarding Synthesis, Work Shapes & Closing `finish`

Do not overwhelm a team returning from `init` with a wall of 200 static lint items. Lead with what connects workflows, roles, and real defects, then close the independent review gate cleanly.

## 1. Highlight Work-Shape Conflicts & Real Friction First

Examine `partner.workShapes`, `teammate-picker-drift`, and top cross-workflow issues from `partner --root "$PRODUCT" --json`:
- If `workShapes.length >= 1` (e.g., `AssessmentDetail` column vs. `AssessmentRetentionMatrix` row), surface that orthogonal tension right away so the owner sees why two teams experience the same screen differently.
- Present **at most one consequential strategy or product question** at a time while independent area checks continue cleanly in the background.

## 2. Independent Init Review (`init-review`)

Once areas reach `source-checked` (or explicitly `unresolved`), verify blind coverage with distinct independent reviewers (`engineering` and `design`, distinct from `author`):

```sh
node "$SKILL/scripts/engine.mjs" init-review --author owner-a --engineering eng-b --design des-c --root "$PRODUCT" --json
```

Hand each role its generated packet cleanly (`dl-verify`)—withholding your own summary—and collect verified receipts via `engine.mjs review --write`.

## 3. Close Out Through `finish`

Always verify completeness explicitly before reporting an init complete:

```sh
node "$SKILL/scripts/engine.mjs" finish --write --require-complete --root "$PRODUCT" --json
```

- **Exit 1** indicates remaining pending areas, uncollected reviews, or unresolved blockers—list those honestly alongside partial progress.
- **Exit 0** confirms complete verified onboarding: lead with `.design-loop/reports/product.html` link, coverage totals, orthogonal work shapes found, top cross-area findings, limits, and the recommended next slice (`dl-explore` or `dl-trial`).

## 4. Worked Synthesis Message Shape

Keep onboarding summaries scannable in under 200 words:
- **Coverage & Report**: `.design-loop/reports/product.html` (`N` eligible sources across `M` areas, `0` skipped or exact limits noted).
- **Highest-Leverage Structural Tension**: Orthogonal Column vs. Row pair or repeated picker cluster discovered across areas.
- **One Decision to Kick Off**: Single consequential trade-off or `dl-trial` candidate rather than a 15-item generic backlog dump.

## 5. Preserving Owner Notes & Read-Only Mode

Always leave owner-authored `.design-loop/PRODUCT.md` and `DESIGN.md` untouched while keeping read-only audits strictly in chat without writing local cache artifacts.

## 6. Post-Onboarding Next Route Recommendation

Choose the cleanest single next step after `finish` exits `0`:
- If orthogonal `workShapes` exist: recommend `dl-explore` + `dl-trial` on that high-frequency workflow first.
- If `teammate-picker-drift` or `filter-reset-on-close` appeared cleanly in top findings: recommend `dl-plan` for a narrow stabilization slice.
