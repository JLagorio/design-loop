# Tagged work implementation plan

**Goal** — One Design Loop tag should lead to the investigation, collaboration and delivery requested in ordinary language.

**Architecture** — Host interpretation, deterministic composition of installed procedures, fresh agent trials. The local helper consumes fixed names, never user prose or product data.

**Tech stack** — Markdown and Node ESM with node:test. [Design and source comparison](../../tagged-work.md).

## Global constraints

Preserve the single installed skill, Node 22.18+ or 24.11+, read-only discussions, existing init and independent approval checks. No new dependencies or external calls. Keep product examples out of runtime logic.

## Review focus

- Mixed comparison, strategy and planning must reach each requested outcome.
- A tentative preference must remain revisable on the next turn.
- A request for a plan about a fix must leave the product untouched.
- A clear fix must proceed without an unrelated interview.
- A missing or untrusted procedure must never redirect the helper into product files.

## 1. Compose scoped procedures

- [x] Run the frozen skill on comparison, debugging, open-ended and mixed prompts. Keep outcomes even when already strong.
- [x] Add tests/guide.test.mjs for order, scope, invalid input, installation and missing references. Run node --test tests/guide.test.mjs against the baseline and confirm the helper is absent.
- [x] Add skills/design-loop/scripts/guide.mjs and references for investigation, brainstorming, comparison, strategy, diagnosis and planning. Emit installed procedure text in canonical order. Select delivery only with an explicit mode. Check the same tests pass.
- [x] Update SKILL.md and references/routing.md to select procedures by intended outcome. Check scoped and full-product entry points separately.

## 2. Exercise actual behavior

- [x] Extend tests/hosts/init.mjs to check the installed helper and add repeatable behavioral probes. Replay identical prompts in fresh agents, then change an assumption. Include a clear task.
- [x] Run npm run check and the isolated Codex activation and pilot against a copy. Record results and limits, including independent review, in docs/tagged-work.md. Update README.md with natural requests.
