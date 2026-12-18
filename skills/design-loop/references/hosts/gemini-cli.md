# Gemini CLI Host Adapter

Use Gemini CLI extension conventions alongside Design Loop:

- **Extension Manifest**: Configured via `gemini-extension.json` (`3.0.0`).
- **MCP Integration**: Register or run `node "$SKILL/scripts/engine.mjs" mcp --root "$PRODUCT"` for read-only structured queries (`scan`, `impact`, `design`, `recall`, `status`). Note that `recall` automatically returns both active lessons and `.design-loop/decisions/*.md` rationale matches (`Reuse / Challenge / Revisit`).
- **Progressive Loading**: Load single focused playbooks via `node "$SKILL/scripts/guide.mjs" --phase <team|prototype|craft|plan|build|verify|compound>` instead of reading every reference file into one turn.

