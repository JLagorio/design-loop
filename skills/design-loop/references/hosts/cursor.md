# Cursor Host Adapter

Use Cursor Composer / Agent conventions alongside Design Loop:

- **Plugin Manifest**: Configured cleanly via `.cursor-plugin/plugin.json` (`3.0.0`).
- **Hooks & Post-Edit Signals**: When Cursor invokes `PostToolUse` / post-edit hooks calling `scripts/hook.mjs post-edit`, inspect stderr/stdout advisories (`filter-reset-on-close`, `teammate-picker-drift`, `work-shape-matrix`, `design.focus`) immediately before marking UI tasks done.
- **Subagents & Questions**: Prefer Cursor's task/subagent delegation for blind reviewers and parallel `dl-explore` specialists when available; otherwise announce single-context fallback transparently. Keep interactive `engine.mjs trial` HTML reports openable directly from project paths under `.design-loop/reports/`.

