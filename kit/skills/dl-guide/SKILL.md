---
name: dl-guide
description: Run or resume the Design Loop workflow for a product feature across exploration, prototyping, review, implementation and verification. Use when asked what comes next or to coordinate several features.
---

# Guide one feature to its next decision

Work from the host repository root. Follow its instructions. Use local project files as memory. Never inherit context from an unrelated project or transmit project material. Read `.design-loop/context.md`, `.design-loop/design/system.md` and run `python3 .design-loop/loop.py status`. If this is a fresh installation, run dl-setup and dl-system first. Use `python3 .design-loop/loop.py new <id> --goal "One observable outcome"` for new work. IDs are short lowercase words separated by hyphens.

Honor the requested scope. For a single stage, deliver that result and stop. For an end-to-end request, repeat the following cycle until blocked, a decision is due or the feature is complete.

1. Run `python3 .design-loop/loop.py status <id>` and inspect the actual documents and latest decision. When paused, resolve the oldest stale input first. Reopen a recorded step with `python3 .design-loop/loop.py reopen <id> <step> --why "Specific problem"`. This retires that step and downstream decisions, leaving files and the decision history intact.
2. Read the corresponding skill in `.design-loop/kit/skills/dl-<name>/SKILL.md`. Adopt one role at a time. Work in `.design-loop/features/<id>/`, keeping all template headings. Record S1 success, S2 interruption and S3 adverse behavior explicitly wherever scenarios are used. Carry any additional scenarios throughout.
3. Before calling advance, inspect the result against the task and the stage's exit criteria. Attach local evidence with one `--evidence` per file, relative to this feature's `artifacts/`. Include every review-critical file, such as the sketches used to choose a direction. Prefer self-contained, versioned files. Never replace an approved reference with a capture of the implementation.
4. Use the next command shown by status for non-owner stages only. Use `--result pass` only after the checks actually pass. If blocked, record what is missing and stop. If a check fails, reopen the earliest step responsible with a specific reproduction. After two unsuccessful repair cycles for one issue, present the remaining decision and evidence.

| Stage | Skill or owner | Advance when |
| --- | --- | --- |
| brief | dl-frame | A recognizable job has measurable scenarios. |
| map | dl-map | Every critical path and return can be traced. |
| options | dl-explore | Four structural options have comparable trade-offs. |
| choose | Owner | Stop and present options, recommendation and revision command. |
| prototype | dl-prototype | The chosen interaction runs on synthetic data. Attach the prototype. |
| critique | dl-critique | Critical paths passed a separate review. |
| design | dl-design | Attach the high-fidelity reference and specify every critical transition. |
| approve | Owner | Stop and present the reference, exceptions and revision command. |
| build | dl-build | The approved task works in the real app. |
| verify | dl-verify | Attach real verification evidence. All required checks passed. |
| learn | dl-learn | Record reusable lessons, limits and the next observation. |

**Never choose or approve on the owner's behalf.** The owner runs those commands. If the owner rejects a direction, reopen options. A solution that changes the approved behavior goes back to design. A coding defect goes back to build. Distinguish a runnable prototype from implementation. Never deploy automatically.

For parallel work, keep one implementation active and one or two future tasks in exploration. Use separate feature IDs. If using worktrees, keep each feature's state with its changes and coordinate edits to shared files. Run `python3 .design-loop/loop.py board` to refresh the offline review snapshot. Close with the next decision and the single most important uncertainty.
