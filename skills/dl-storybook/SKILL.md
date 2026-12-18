---
name: dl-storybook
description: Set up, expand, or verify a complete Storybook component gallery with parallel discovery before edits, justified exclusion tracking, messy-data story states, and shared-state trial playgrounds.
argument-hint: "[--setup | audit | target component | --compile] [mode:return-to-caller]"
---

# Component Gallery Setup, Coverage & Trial Playgrounds

<SUBAGENT-STOP>
When dispatched on one of the three `storybook --setup` discovery packets (`foundation`, `shared`, `workflows`), analyze only your assigned components and return structured candidates without writing unrelated stories.
</SUBAGENT-STOP>

**Precedence Rule:** Requests to set up Storybook, initialize a gallery, or complete a partial starter gallery override generic init and generic feature builds. Keep targeted component requests scoped; never stop a full gallery setup at two showcase stories.

**Outcome:** A mapped coverage matrix (`shared`, `feature`, `exclusions`, `verified`), source-linked CSF3 stories with realistic messy states and interactive `play` functions, compiled & verified across desktop and mobile widths (`375px`, `1280px`).

**Done:** `engine.mjs storybook --setup --require-complete --root "$PRODUCT" --json` returns exit `0` (`setup.complete: true`) with independent `storybook` role verification passed, or explicit blockers disclosed cleanly.

## Execution Flow

| Phase | Required Read | What Only This File Supplies |
| --- | --- | --- |
| 0 · Parallel Discovery & Matrix | [coverage-matrix.md](references/coverage-matrix.md) | `storybook --setup`, `foundation / shared / workflows` dispatch, exclusions & `--require-complete` |
| 1 · Messy States & Playgrounds | [trial-playgrounds.md](references/trial-playgrounds.md) | Promoting 4-layout shared-state trials (`engine.mjs trial --storybook`) & CSP/runtime checks |

Use the installed `engine.mjs storybook` and `engine.mjs trial` commands safely (run `--compile` only on trusted approved checkouts).

