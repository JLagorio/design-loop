# Trial Capsule, Decision Recording & Write-Back to Planning

Trials are throwaway experiments, not shipped features—unless their decisions survive cleanly into planning and implementation without losing context across sessions.

## 1. Maintain the Trial Capsule (`.design-loop/workspaces/<slug>/decisions.md`)

Do not recreate `engine.mjs trial` inside `.design-loop/` decisions verbatim; keep a lean capsule pointing to the artifact and recording only what changes `dl-plan`:

- **Artifact path & token source**: `.design-loop/reports/trial-<slug>-<hash>.html` (plus Storybook path if generated).
- **Selected direction & date**: Explicit owner choice (`Grid` / `Split` / `Focus` / `Document`, plus any layout or shortcut adjustments attached during walkthrough).
- **Confirmed behaviors to carry forward**: e.g., *"Keep filter active when detail panel closes between #6 and #7"*, *"Keep `J/K/A/F/D` shortcuts in production"*, *"Render full filename suffix without mid-truncation"*.
- **Rejected options & why**: Record why the runner-up failed during messy-data driving (e.g., *"Focus card hid peer lookalike filename comparison on `#17` vs `#19`"*).

## 2. Simulated -> Production Boundary Handoff

Never pass trial mock arrays into `dl-plan` as real application contracts. Explicitly enumerate every **Simulated in Trial** behavior so `dl-plan` binds each one cleanly:
- Simulated `"Collaborator Updates #18"` -> real optimistic lock / version check + stale-row banner in production store.
- Pre-populated `drafts['rev-19']` -> real dirty-state draft persistence surviving panel close & navigation.
- Missing artifact fixture -> real backend null/empty upload guard disabling `Approve` (or requiring explicit exception note).

## 3. Clean Exit Rules

- **Direct trial request (`dl-trial` alone)**: Present the `.design-loop/reports/trial-*.html` link (and Storybook path if created), recap the settled choice in `decisions.md`, and offer `dl-plan` next without mutating production files.
- **`mode:return-to-caller` (`design-loop`)**: Return the settled choice, cost trade-offs, and simulated boundary list so `dl-plan` builds immediately with zero repeated questions.

## 4. Capsule Entry Example (`.design-loop/workspaces/<slug>/decisions.md`)

```markdown
# Trial Capsule — Assessment Review (#19/20)
- Artifact: .design-loop/reports/trial-assessment-review-8a1f2c90.html
- Owner Selection: Split (List beside evidence) + J/K/A/F/D shortcuts
- Carrying Forward: Keep filter pinned on close (#6 -> #7); render full filename suffixes
- Simulated Boundaries to Wire:
  1. state.drafts[id] -> persistent local + server draft buffer
  2. collaboratorUpdated -> ETag/version check + stale warning on #18
  3. missing artifact check -> gate Sign-off until exception log attached
```

## 5. Multi-Round Trial Discipline

- Read existing `decisions.md` before building a second refinement round so previously settled shortcuts or labels are preserved instead of re-debated.
- If user feedback during the trial invalidates the underlying feature premise, stop iterating layout tweaks and escalate back to `dl-explore`.
- Always record concrete keyboard expectations (`J/K/A/F/D`, Escape focus return) cleanly in `decisions.md` before entering `dl-plan`.
- Double-check that all simulated toggles (`interrupted`, `collaboratorUpdated`) map explicitly into production acceptance tests before leaving `dl-trial`.
- Confirm the capsule path stays inside `.design-loop/workspaces/<slug>/` without polluting tracked source directories.
