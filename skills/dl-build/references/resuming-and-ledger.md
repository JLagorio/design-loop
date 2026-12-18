# Compaction-Proof Workspace Ledger & Resumption Protocol

Long execution runs lose conversation context across compactions. Relying purely on chat memory causes agents to re-implement completed tasks, re-introduce `filter-reset-on-close`, or lose active workflow rulings.

## 1. Initialize One Workspace Per Task / Plan

At execution start, create the plan's isolated workspace ledger inside `.design-loop/workspaces/<slug>/`:

```sh
node "$SKILL_DIR/scripts/dl-workspace.mjs" init --root "$PRODUCT" --task "<slug>" --note "Goal: <one line>"
```

Never mix two plans in one workspace directory, and never edit another feature's ledger.

## 2. What Belongs in `progress.md`

Record concise, append-only facts via `dl-workspace.mjs` after every task boundary:
- **Rulings (`ruling`)**: Minor ambiguities settled mid-build (*"`Ruling: Reused ui/TeammateCombobox instead of adding local <select> — preserves keyboard search — minor visual width adjustment if embedded in narrow cell`"*).
- **Completed Slices (`complete`)**: Task ID, exact files modified, tests executed (`N passed`), and craft-audit status (`ok: true`).
- **Blocked / Escalated Notes**: Exact failing test or dependency blocker so a resumed session never retries the same dead end blindly.

## 3. Resuming After Compaction or Interruption

When resuming an existing task (`dl-workspace.mjs status --root "$PRODUCT" --task "<slug>"`):
1. Trust `.design-loop/workspaces/<slug>/progress.md`, `git status`, and `git log -n 10` **ahead of recalled chat memory**.
2. Inspect `.design-loop/decisions/*.md` (`Revisit` flags) in case edited files drifted from an earlier rationale hash.
3. Also check `engine.mjs workflow --task "<slug>" --root "$PRODUCT"` when a guarded engine workflow ledger (`workflow/`) is active.
4. Pick up cleanly at the next uncompleted slice without repeating verified completed tasks.

## 4. Worked Ledger Commands & Output

```sh
node "$SKILL_DIR/scripts/dl-workspace.mjs" ruling --root "$PRODUCT" --task "split-review" --note "Ruling: Reused ui/TeammateCombobox — preserves keyboard navigation — minor margin adjust in detail header"
node "$SKILL_DIR/scripts/dl-workspace.mjs" complete --root "$PRODUCT" --task "split-review" --note "Task 1 done: regression test passes (3/3), craft-audit ok:true"
```

Never fabricate ledger entries or mark tasks complete without citing exact verified test counts and files changed.

## 5. Compaction Recovery Checklist

When picking up a paused branch in a fresh context window:
1. Read `.design-loop/workspaces/<slug>/progress.md` in full to inspect all completed tasks and active rulings.
2. Run `git log -n 5 --oneline` and `git diff --stat` to confirm disk state agrees with the latest ledger entry.
3. Run `node skills/design-loop/scripts/hook.mjs session-start --root "$PRODUCT"` to surface any `REVISIT` source drift on cited decisions.
- Re-verify `status --root "$PRODUCT" --task "<slug>"` after every hand-off or model switch so two concurrent sessions never duplicate completed tasks.
- Archive or close the ledger cleanly once `dl-verify` emits verified final receipts and `dl-compound` finishes.
