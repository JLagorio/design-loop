# Anti-Rationalization Table for UI & Workflow Delivery

Fast coding models rationalize shortcuts under time or token pressure. Reject every rationalization below on sight before returning a task complete.

| Excuse / Thought | Reality & Non-Negotiable Action |
| --- | --- |
| *"It's just a quick panel tweak, I can skip running `peers --target`."* | Quick UI tweaks routinely introduce a 4th/5th inconsistent teammate picker or `filter-reset-on-close`. Run `peers --target` (`craft-audit.mjs`) on every edited UI file. |
| *"The prototype worked in isolation, so production state probably works too."* | Trial fixtures simulate concurrency and drafts in memory. Every trial shortcut must wire cleanly to real production owners, recovery banners, and keyboard shortcuts (`J/K/A/F/D`). |
| *"Closing the modal clears `filter` so the user starts fresh next time."* | Clearing active filters on panel close breaks workflows between item #6 and item #7 and pushes users back to paper notes. Preserve filter/selection across close unless an explicit *Clear filters* control is clicked. |
| *"I'll inspect the DOM structure by reading TSX and infer accessibility looks fine."* | JSX source text cannot verify computed contrast, keyboard focus trap, or `375px` text truncation on lookalike filenames (`-final.csv`). Run tests and rendered checks or mark the check unverified. |
| *"Let me also refactor this neighboring route while I'm nearby."* | Unrequested edits inflate blast radius and bypass acceptance scope. Log discovered neighbor debt to `.design-loop/decisions/` or report separately; keep task diffs focused. |
| *"Self-review caught everything, no fresh task reviewer needed."* | The implementer author cannot see what assumptions they omitted. Always hand the raw diff and acceptance scenarios to `templates/task-reviewer-prompt.md` (or `dl-verify`). |
| *"Mocking the persistence hook lets the UI tests run fast."* | Purely mocked unit tests miss real storage race conditions, partial writes, and Column/Row cache invalidation. Pair component checks with real handler/integration verification or mark integration unverified. |
| *"The owner approved layout B in `dl-trial`, so keyboard shortcuts are optional."* | Prototype parity requires preserving validated `J/K/A/F/D` shortcuts and lookalike suffix visibility in production unless explicitly dropped by owner decision. |

## Mandatory Pre-Done Check Before Returning From Any Task

Before emitting `DONE`, verify all five questions strictly against fresh tool outputs in this session:
1. Did `tsc` / typecheck and targeted tests run **after** your final edit (not before)?
2. Did `scripts/craft-audit.mjs --root "$PRODUCT" --target "$FILE"` report an empty `issues` list, `focusIssues: 0`, `contrastIssues: 0`, and zero unaddressed `filter-reset-on-close` findings?
3. Did you check `git diff` line by line to confirm zero stray edits, console logs, or swallowed catch blocks?
4. Are all temporary trial HTML paths or workspace ledgers isolated cleanly inside `.design-loop/`?
5. If anything could not be run, did you report it explicitly as pending/blocked rather than inferring a pass?

## Quick Evidence Check Commands

Run these read-only verification checks before handing back a finished UI or workflow task:

```sh
# 1. Confirm peer/workflow drift and craft floor cleanly on touched UI files
node skills/dl-craft/scripts/craft-audit.mjs --root "$PRODUCT" --target "$FILE"
# 2. Check diff strictly covers scoped plan files with no stray edits or swallowed catches
git status --short && git diff --stat
# 3. Record verified pass count into compaction-proof ledger
node skills/dl-build/scripts/dl-workspace.mjs complete --root "$PRODUCT" --task "$SLUG" --note "Verified tests & craft-audit"
```

Never soften an assertion, delete a failing regression, or wrap an async failure in an empty catch block to force green output.

## Diff Hygiene Self-Check

- Confirm no debug logging, hardcoded local paths, or unrequested edits to unrelated components leaked into `git diff`.
- Verify all newly introduced helpers or styles reuse existing repo tokens and utilities before asking the task reviewer to audit.
- Confirm `.design-loop/` scratch artifacts stay gitignored or inside the task's workspace directory cleanly.
- Never summarize *"all checks passed"* if browser captures or end-to-end runs were skipped—name the exact unrun commands explicitly.
- Verify no leftover temporary `.bak`, debug scripts, or ad-hoc logs remain inside tracked directories before invoking review.
