# Project memory and resumption

Use project-relative paths. A current app, library or service can be a complete product. Do not create state in every package or scan adjacent repos. Installed skills and helpers stay with the client. Durable data belongs to the product. Read-only work makes no changes.

## Minimal and progressive

- After [executable init](initialize.md), if the findings warrant new notes, add a short `.design-loop/PRODUCT.md` and, when useful, `.design-loop/DESIGN.md`. Reuse an existing canonical file with a relative link and record only missing information. No boilerplate directories or duplicate truth. Record unresolved choices and source paths with revisions. Independently review material findings.
- For durable tasks, add `.design-loop/features/<id>/work.md` only as needed. Include goal, scope, current stage, changed sources, acceptance cases, prior decisions, evidence, uncertainties and one next action. Store artifacts under that feature. Add a dedicated map, options or design file only if it has its own review lifecycle. Keep stable reviewed files separate from changing progress notes.
- Store reviews, decisions and accepted procedures as described in verification.md and learning.md. Never store credentials, personal data, production extracts or full chat transcripts. Put sensitive captures in the product's approved evidence location. Commit only what the project allows. The plugin does not auto-commit.
- After a meaningful change, update only the affected task and links. The system grows through use. Track the areas explored and the ones that remain unknown. Preserve the owner's original intent when observations disagree.

## Resume and board

Run the installed engine’s `status` to check baseline freshness and outstanding dispatches. A current static snapshot does not indicate independent verification. Read the task, latest owner choice, accepted lessons, related tests and actual working diff. Verify digests with the bundled records helper when available. Group tasks by **blocked or stale**, **owner decision**, **active**, **independently verified**. Show one row per task with goal, stage, relevant decision, evidence freshness and next action. Expose uncertainty, not a completion percentage. If the user requests a persistent board, generate that table in `.design-loop/BOARD.md` with source links and a timestamp. Keep generated boards out of evidence hashes.

Resume a single unambiguous active task. For several, prioritize a requested ID, otherwise surface the competing decisions. Never infer a pass from an old checklist. When current material no longer matches a receipt, revisit the earliest affected step and its dependents. Report and preserve old results as history. Avoid restarting unrelated features.

## Existing v0.1 work

Read `.design-loop/context.md`, `design/system.md` and each relevant `features/<id>/state.json` in place. Read the goal, ordered records, option, approval notes and history. The old order is brief, map, options, choose, prototype, critique, design, approve, build, verify, learn. Open the relevant Markdown and artifacts. Treat missing, reordered, edited or uncorroborated records as uncertain. A v0.1 result alone is not independent verification.

Keep old files, state.json and legacy managed skill directories intact. Do not run an old installer or a script from a product to continue. Put v0.2 continuation notes beside old work, link prior choices and recheck their underlying references. Preserve an explicit, current owner decision when its scope and revision can be verified. Before build, obtain fresh independent review and bind the current design. Ask about a choice only if the decision is unclear or its substance changed. If old dl-* skills coexist, call the native Design Loop entry point explicitly. An upgrade or uninstall changes the client installation only.

To check a v0.1 task, use the installed helper `node "$SKILL/scripts/legacy.mjs" TASK-ID --root "$PRODUCT"`. It checks document, basis and attachment hashes and earlier gate revisions without loading product code. As in v0.1, completed tasks ignore later edits to shared context and system notes. Task documents and attachments remain checked. Exit 0 means the recorded inputs match, 1 names the earliest problem and 2 means the state is unreadable or unsupported. The newer records helper alone cannot inspect v0.1. If a check cannot be reproduced, keep the old result as history and verify the affected material anew.
