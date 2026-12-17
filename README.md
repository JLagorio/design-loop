# Design Loop

**A private product design plugin for Codex, Claude Code, Gemini CLI and Antigravity.** Install it once in each client you use. Open an application and ask it to learn the product, evaluate a workflow, prototype alternatives or build a verified slice.

**0.3.0 · Private beta** — The plugin ships a compiled TypeScript engine. Your application keeps its own evidence, decisions and lessons. No Python installer, per-project package install, always-on service or separate agent framework is required.

Ask it to **“Trace this button through the app, show what changed since the last review, and test its Storybook states on mobile.”** It can follow a source dependency, explain who uses it, flag a changed token, run the actual story in Chromium and ask a separate reviewer to reproduce the issue. Each step reports what it could verify.

[How it works](docs/runtime.md) · [Independent verification](docs/verification.md) · [Storybook and browser checks](docs/browser.md) · [Learning](docs/learning-engine.md)

## Install

Use the native plugin manager in a profile that can read this private repository. These GitHub commands require access to the repository on that machine. Local installation from an approved checkout is covered in the [operator guide](docs/working-guide.md).

| Client | Native installation | First request inside the client |
| --- | --- | --- |
| Codex CLI | `codex plugin marketplace add JLagorio/design-loop` then `codex plugin add design-loop@design-loop` | `$design-loop:design-loop init` |
| Claude Code | `claude plugin install design-loop --marketplace JLagorio/design-loop` | `/design-loop init` |
| Gemini CLI | `gemini extensions install https://github.com/JLagorio/design-loop` | `/design-loop:design-loop init` in an interactive session |
| Antigravity CLI | `agy plugin install https://github.com/JLagorio/design-loop` | Select Design Loop from the skill picker, then request initialization. See [verification scope](docs/verification.md). |

Use a fresh session in the **target application**. The Codex and Gemini names are intentionally qualified. If Claude has a command collision, use `/design-loop:design-loop`. Native clients may prompt for trust. Select only an approved source.

## First five minutes

Give the agent this request with your client's Design Loop command. You can keep working in natural language after that.

> Initialize this product. Trace one important task through its actual implementation, including an interruption. Ask only what the project cannot answer. Save a compact product map and current design conventions. Independently check the findings. Recommend the first improvement and leave production code alone.

For a blank project, tell it who has the problem and describe an actual task. For a read-only evaluation, start with **audit** instead of init. Repeating initialization should reuse existing records.

| Request after the skill name | Expected result |
| --- | --- |
| `audit how people recover a failed save` | Prioritized findings, evidence and unknowns. No edits. |
| `explore a faster way to assign work` | Four distinct structures on the same scenarios. A recommendation and an owner decision. |
| `design the selected approach` | A runnable trial, critique, high-fidelity reference and approval request. |
| `storybook audit` | Source inventory, built index when available, missing states, risks and evidence limits. |
| `storybook build the most consequential missing states` | Real stories in your project, deterministic fixtures, interaction tests and an independent rebuild. |
| `build the approved workflow` | A scoped implementation, real application checks and independent review. |
| `verify the last change` | Reproduction and regression checks. No change to the expected baseline. |
| `learn from the correction we just made` | A tested, scoped procedure proposed for future work. |
| `resume` or `board` | The next authorized action or an overview of blockers, active work and decisions. |

## How the product gets better

Suppose an edit dialog resets a queue filter. Design Loop captures the correction, checks it against another task and an exception, then proposes a local rule. A separate reviewer tests the result. You decide whether to adopt it in chat. A later session checks the underlying evidence before reusing that rule. Changed references, revoked decisions and retired procedures drop out of automatic recall.

The plugin never rewrites itself or silently transfers customer or company knowledge between projects. The model remains the one you selected in your client. Agent access and data handling depend on that client and your environment. The bundled helpers read local files and have no external service dependency.

## Explore the examples

- [Field Notes](examples/field-notes/options.html) compares four mobile wireframes across three scenarios. Open the HTML file locally and switch the interruption state.
- [Repair desk](examples/repair-desk/prototype.html) is an interactive prototype. Search Nikon, choose the rush repair, try Cancel, Confirm and Undo.
- [Storybook](examples/storybook/README.md) isolates the repair assignment component into seven states. Includes a real Storybook build, browser checks, axe-core and visual comparisons. The example's developer dependencies are separate from plugin installation.

## Inside the plugin

| Layer | What runs |
| --- | --- |
| [Native entry point](skills/design-loop/SKILL.md) and [CLI](apps/cli/index.ts) | One skill per client selects the workflow and calls the shipped engine. |
| [Discovery](packages/discovery/README.md) | JavaScript and TypeScript syntax trees, imports, JSX, CSS tokens, story associations and reverse dependencies. |
| [Design audit](docs/design-audit.md) | Tokens, scales, duplicated styles, contrast, focus and keyboard signals with file and line references. |
| [History](packages/store/index.ts) | Local SQLite snapshots, offline HTML reports and changes since the last save. |
| [Browser verification](docs/browser.md) | Storybook play results, viewport checks, accessible names, optional axe and screenshot comparisons. |
| [Independent reviews](docs/reviews.md) | Role assignments, separate evidence, revision checks, repair limits and escalation. |
| [Learning](docs/learning-engine.md) | Repeated corrections, matched trials, blind comparisons, proposals and recall after owner adoption. |
| [Optional MCP](docs/mcp.md) | Five read-only tools bound to one product over stdio. |
| [Configuration](examples/config.toml) and [verification](.github/workflows/verify.yml) | Validated project defaults, a reproducible bundle and automated test suites. |

The agent can work on any stack through the product and design procedures. Automated source analysis is strongest for JS, TS, JSX and CSS. Browser checks require a trusted local build and the project's Playwright toolchain. Missing coverage is reported explicitly.

## More guides

A single [entry skill](skills/design-loop/SKILL.md) selects the relevant specialist guides. No need to manage a menu of prompts. Optional Node helpers run under the agent when available. Without them, agents can inspect files and perform reviews manually. Storybook builds still require the target project's normal toolchain.

- [Operator guide](docs/working-guide.md) for private environments, state, upgrades and v0.1 history.
- [Review prompts](docs/review-prompts.md) for product, design and engineering.
- [Independent verification and test instructions](docs/verification.md) for the exact scope of this beta.
- [Research notes](docs/research.md) for public design and agent-learning precedents.
