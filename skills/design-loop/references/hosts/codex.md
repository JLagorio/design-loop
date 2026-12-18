# Codex Host Adapter

Use OpenAI Codex conventions cleanly with Design Loop:

- **Manifest Hygiene**: Keep root `plugin.json` free of external `$schema` keys and keep `SKILL.md` cleanly below 7,600 CRLF bytes so Codex never clips closing skill instructions.
- **Skill Syntax**: Refer to modular skills using `$dl-explore`, `$dl-trial`, `$dl-craft`, `$dl-plan`, `$dl-build`, `$dl-verify`, `$dl-compound`, `$dl-init`, `$dl-storybook`, or `$design-loop`.
- **Parallel Subagents**: When native agent delegation is supported in the current Codex session, spawn unanchored parallel specialists with isolated prompts; otherwise begin your response with `⚠️ Single-context run (parallel subagent dispatch unavailable)` and verify each perspective explicitly.
- **Command Execution**: Always invoke Node directly (`node "$SKILL/scripts/engine.mjs" ...` / `node "$SKILL/scripts/guide.mjs" --phase ...`) inside the workspace root; prefer explicit flags over shell variable chains where sandbox prefix rules apply.

