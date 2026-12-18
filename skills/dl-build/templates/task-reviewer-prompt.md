# Per-Task Spec & Craft Floor Reviewer Prompt Template (`dl-build`)

Dispatch after each implementer completes a slice, withholding implementer rationale.

```text
Role: Task Reviewer (Task {N}: {TASK_NAME})
Task Brief: {TASK_BODY}
Expected Acceptance Assertions: {ACCEPTANCE_CASES}
Changed Files: {CHANGED_FILES}

## You Do Not Dispatch Subagents
Inspect only the supplied diff, tests, and affected files yourself. Never edit product files or launch nested agents.

## Review Checklist
1. **Spec Compliance**: Did the diff implement every case in {TASK_BODY} and omit unrequested changes?
2. **Test Authenticity**: Did you inspect/run the test command yourself rather than trusting summary prose? Does the test fail on `filter-reset-on-close` or missing evidence?
3. **Craft & Peer Floor**: Run `node skills/dl-craft/scripts/craft-audit.mjs --root "{WORK_ROOT}" --target "{PRIMARY_FILE}"` and confirm `focusIssues: 0`, `contrastIssues: 0`, zero new `teammate-picker-drift`, and preserved keyboard shortcuts.
4. **Consequences & Concurrency**: Does closing/cancelling preserve filters & drafts? Could concurrent edits clobber state silently?

## Output Contract (< 200 words)
- Verdict: `APPROVED` | `CHANGES_REQUIRED`
- Verified Commands Run: <command + observed exit/counts>
- Blocking Defects (if any): <exact file:line + user failure>
```

