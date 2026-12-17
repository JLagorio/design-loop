# Design Loop

**A private product design plugin for Codex, Claude Code, Gemini CLI and Antigravity.** Install it once in each client you use. Open an application and ask it to learn the product, evaluate a workflow, prototype alternatives or build a verified slice.

The plugin carries the method. Your application keeps its own evidence, decisions and lessons. The installer from v0.1 is gone. No Python, project bootstrap script, always-on server or separate agent framework is required.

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

## What is inside

A single [entry skill](skills/design-loop/SKILL.md) selects the relevant specialist guides. No need to manage a menu of prompts. Optional Node helpers run under the agent when available. Without them, agents can inspect files and perform reviews manually. Storybook builds still require the target project's normal toolchain.

- [Operator guide](docs/working-guide.md) for private environments, state, upgrades and v0.1 history.
- [Review prompts](docs/review-prompts.md) for product, design and engineering.
- [Independent verification and test instructions](docs/verification.md) for the exact scope of this beta.
- [Research notes](docs/research.md) for public design and agent-learning precedents.
