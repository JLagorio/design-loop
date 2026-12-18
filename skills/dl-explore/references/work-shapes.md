# Orthogonal Work Shapes: Column vs. Row Conflict Analysis

One of the highest-leverage failure modes in operational products occurs when two people share the same records while reading and editing in **orthogonal directions**. Optimizing blindly for one breaks the morning workflow of the other.

## 1. Recognizing Column vs. Row Shapes

Inspect `workShapes` from `explore-context.mjs` (or `engine.mjs partner` / `peers --target` `work-shape-matrix`):

| Dimension | Column Shape (Deep Single-Record View) | Row Shape (Horizontal Cross-Record View) |
| --- | --- | --- |
| **Typical Actor** | Lead / Coordinator / Account Owner | Functional Specialist / Auditor / Triage Reviewer |
| **Question Asked** | *"Is record #19 completely ready to sign off across all 8 checks?"* | *"Where does requirement B (e.g., Access or Retention) stand across all 20 records today?"* |
| **Source Signature** | Detail screen with `assessmentId` + multiple `*Section` views (`AccessSection`, `RetentionSection`) | Queue, Matrix, Table, or Grid mapping over items (`assessments.map(...)`) |
| **Failure When Forced** | Loses batch throughput; takes 20 drawer opens to fix 1 systematic exception | Loses item-wide context; hides dependent checks and missing-file notes |

## 2. Three Questions That Settle the Architecture

Whenever a Column view and a Row view operate on the same underlying records:

1. **Frequency vs. Exceptions**: Who uses their view 20+ times every morning vs. who checks in for exceptions or final batch sign-off? Design primary ergonomics for high-frequency daily work without locking out exceptions.
2. **State Synchronization**: When the Row specialist marks an exception on requirement B at 9:05 AM while the Column owner has record #19 open, how does the Column owner see that update without refreshing or overwriting?
3. **Teammate Assignment Parity**: Check `teammate-picker-drift`. Do both views assign owners/reviewers through the same shared picker and keyboard flow, or did four features invent four slightly different pickers?

## 3. Worked Resolution Matrix (Never Default to Generic Tabs)

| Scenario | Primary Surface Optimized | How Secondary Role Stays Unblocked |
| --- | --- | --- |
| **Daily Column Sign-off + Weekly Row Audit** | `List beside evidence` split view with persistent filter | Cross-row matrix shares state & stamps live collaborator badges into detail header |
| **High-Volume Exception Queue + Rare Deep Audits** | `Comparison grid` across all records with inline status toggles | Clicking row opens deep detail drawer **without** resetting queue filter on close |

Always surface explicit trade-offs clearly to the builder and validate both work shapes in `dl-trial` before implementation.

## 4. Worked Work-Shape Detection & Check Flow

1. Run `node skills/dl-explore/scripts/explore-context.mjs --root "$PRODUCT" --target "src/Assessments/AssessmentDetail.tsx"`.
2. Inspect `workShapes` (`AssessmentDetail.tsx` column view paired with `AssessmentRetentionMatrix.tsx` row view) and `peerFindings` (`work-shape-matrix`, `teammate-picker-drift`).
3. Confirm with Product Strategist & Staff Engineer which role fires more frequently per morning vs. handles exceptions, then surface both views side-by-side in `dl-trial` so neither role's core cue silently disappears.
4. Carry the chosen work-shape synchronization contract into `.design-loop/decisions/` with `challenge_when` listing role shift or concurrency triggers.

## 5. Common Mistakes on Column-vs-Row Products

- Adding a standalone `"Row Mode"` rewrite that orphans Column bookmark/deep links instead of sharing one underlying queue state.
- Silently dropping filters when returning from a single-record Column drawer to the Row queue.
- Implementing a completely separate assignee picker on the Row queue (`teammate-picker-drift`) rather than sharing one accessible component.
- Re-run `explore-context.mjs` whenever a new Column or Row screen is added so `workShapes` discovery reflects current routing edges.
- Preserve clear audit trails when two roles disagree so `dl-verify` validates both entry paths explicitly.
