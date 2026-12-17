---
name: dl-frame
description: Turn a feature request, screen idea, or vague design complaint into a testable task brief before mapping the workflow. Use when the intended actor, decision, scope, or outcome is unclear.
---

# Frame one user task

From the app root, run `python3 .design-loop/loop.py status <id>` with the feature ID substituted. Read `.design-loop/context.md` and the existing `.design-loop/features/<id>/brief.md`. Follow the current stage and preserve the template headings and prior decisions.

## Gather enough context to start

1. Restate the request in the user's own vocabulary. Identify who acts, what just happened, what they need to decide or change, and what they do next. A requested component is a hypothesis about how to help.
2. Check available product notes, representative views, tests or workflows for evidence. Cite local paths or attribute a statement to its source. Separate observed behavior, user requirements and assumptions. With a fresh project, label proposed behavior explicitly.
3. Clarify only a gap that would change the primary task or its success condition. Ask the smallest useful question and give a concrete default. Carry reversible details as assumptions. Keep app-specific facts in this project's files.

## Write the brief

Fit these elements into the existing fields. Add a compact table if needed.

- **Task** — “When [trigger], [actor] needs to [verb + object] so [observable outcome].” Include the starting context, constraints and the boundary of this change.
- **Evidence** — State why this is hard today, what is unknown and what evidence would change your recommendation. Never claim a measured baseline without a source.
- **Scenarios** — Give each a stable ID. Start with S1 for the primary task, S2 for an interruption and S3 for an adverse condition such as a failed write or denial. For each, specify a synthetic starting condition, a task prompt free of UI hints, and an observable pass condition. Include how to recognize unintended changes.
- **Scope** — Name what stays unchanged, which existing conventions to reuse and what to defer. Keep one primary outcome per brief.

## Check and stop

Read S1 from the perspective of someone unfamiliar with the product. Could they recognize success without knowing the planned interface? Would a plausible failure actually fail the test? Revise once if either answer is unclear. Surface any remaining blocking ambiguity with its consequence. Summarize the task and scenarios, then follow the next action shown by status. Leave layout choices for exploration.
