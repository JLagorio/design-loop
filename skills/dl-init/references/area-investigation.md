# Progressive Area Investigation & Source Citations (`dl-init`)

A baseline scan indexes files fast, but understanding real user risk requires checking every production area beyond the initial review sample—while preserving any existing owner notes under `.design-loop/PRODUCT.md` or `.design-loop/DESIGN.md`.

## 1. Run Canonical Engine Init

Execute `init` cleanly from the canonical product root (use `--read-only --json` if the owner requested chat-only exploration):

```sh
node "$SKILL/scripts/engine.mjs" init --root "$PRODUCT" --json
```

Inspect returned:
- `coverageDetail` (`scannedFiles` vs. `eligibleFiles`, omitted paths, batch limits)
- `areas` & `top` findings
- `partner.workShapes` (orthogonal Column vs. Row surfaces sharing records)

## 2. Investigate Pending Areas via `survey`

Never batch giant opaque prompts. Query the pending queue cleanly in small increments:

```sh
node "$SKILL/scripts/engine.mjs" survey --next 4 --root "$PRODUCT" --json
```

Dispatch parallel read-only investigators across pending production areas so each `.design-loop/knowledge/<area-key>.md` contains exact source-verified bullets required by `survey`:
- `- Baseline <64-char-digest>`
- `- State source-checked` (or `unresolved` when blocked)
- `- Source \`path/to/file.tsx:42\`` (citing at least one local indexed source in the area)
- `- Task ...` / `- Behavior ...` / `- Consequence ...` / `- Risk ...`
- `- Test \`path/to/file.test.ts:10\` ...` or `- Gap ...` (plus `- Unknown ...` and `- Next ...` if `unresolved`).

Repeat `survey --json` after each batch until `counts.pending === 0`.

## 3. Guardrails Against Placeholders & Shortcuts

- Never emit `TODO`, `TBD`, `N/A`, `placeholder`, or copy-pasted identical sentences across different fields (`survey.ts` rejects repeated/placeholder prose).
- Preserve existing owner-authored markdown files (`PRODUCT.md`, `DESIGN.md`); read `.design-loop/reports/current/*` if comparing against engine-generated editions.

## 4. Worked `.design-loop/knowledge/<area>.md` Entry

```markdown
- Baseline <64-char-init-digest>
- State source-checked
- Source `src/Assessments/AssessmentDetail.tsx:7`
- Task Complete quarterly payroll access sign-off without losing filtered queue context
- Behavior Panel closes via handleClosePanel which resets filter state to empty string
- Consequence Reviewers lose queue filtering between item #6 and #7 on interruptions
- Risk Concurrent Row specialist edits in AssessmentRetentionMatrix are not surfaced in detail header
- Test `tests/engine/workflow-peers.test.ts:22` Asserts filter-reset-on-close and work-shape-matrix triggers
```
