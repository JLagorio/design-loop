# Claude Code Host Adapter

Use native Claude Code tools alongside Design Loop engine scripts and hooks:

- **Skill Invocation**: Both single-tag `/design-loop` and modular `/dl-explore`, `/dl-trial`, `/dl-craft`, `/dl-plan`, `/dl-build`, `/dl-verify`, `/dl-compound`, `/dl-init`, and `/dl-storybook` work cleanly.
- **Subagent Dispatch**: Use the `Agent` tool (`subagent_type`) to launch isolated, unanchored workers from `skills/design-loop/agents/*.md` or `dl-*/templates/*prompt*.md`. Pass `model` deliberately for reasoning vs. fast verifiers; pass raw scope and constraints—never your conclusion.
- **User Questions**: Use `AskUserQuestion` ONLY when a real unresolved trade-off changes what gets built (one consequential decision at a time).
- **Lifecycle Hooks**: Registered automatically via `hooks/hooks.json` running `skills/design-loop/scripts/hook.mjs` (`session-start` and `post-edit`). If `post-edit` says a file was not fully checked, run the command it prints before calling the UI done.
- **Browser / Visual Inspection**: Prefer `engine.mjs browser` or Playwright when evaluating rendered builds and keyboard flows at `375px` and `1280px`.
