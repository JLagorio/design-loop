# Design Loop

**3.0.0 · Product discovery, shared-state design trials, rationale memory and frontend audits for Codex, Claude Code, Gemini CLI, Cursor and Antigravity.**

Install once in your coding client. Open an application and tag Design Loop with your request. For a full product survey, run **Design Loop init**. The bundled engine inspects the selected checkout, generates an offline report with source locations and prepares a review plan. The agent checks the most consequential assumptions with you, compares workflows and design alternatives, and challenges its recommendation with separate reviewers. A feature deep dive is a separate request. Existing application code and owner notes stay in place.

The engine uses an existing Node runtime (22.18+ on the 22 line or 24.11+). There is no Python installer, app dependency, hosted service, or package install in the target repository.

[See what init produces](docs/init.md) · [Release history](docs/roadmap.md) · [Verification](docs/verification.md) · [Native client checks](docs/clients.md) · [Storybook](docs/browser.md) · [Learning](docs/learning-engine.md)

## Install

Use the native plugin manager in a profile that can access this repository. Local installation from an approved checkout is covered in the [operator guide](docs/working-guide.md).

| Client | Native installation | First request inside the client |
| --- | --- | --- |
| Codex CLI | `codex plugin marketplace add JLagorio/design-loop` then `codex plugin add design-loop@design-loop` | `$design-loop:design-loop init` |
| Claude Code | `claude plugin install design-loop --marketplace JLagorio/design-loop` | `/design-loop init` |
| Gemini CLI | `gemini extensions install https://github.com/JLagorio/design-loop` | `/design-loop:design-loop init` in an interactive session |
| Antigravity CLI | `agy plugin install https://github.com/JLagorio/design-loop` | Select Design Loop from the skill picker, then request initialization. See [verification scope](docs/verification.md). |

Use a fresh session in the **target application**. The Codex and Gemini names are intentionally qualified. If Claude has a command collision, use `/design-loop:design-loop`. Native clients may prompt for trust. Select only an approved source.

## Ask in your own words

Use one tag. You can start with a question before running init. Try this in Codex.

> $design-loop:design-loop Compare reviewing items in the queue with reviewing them on the detail page. I lean toward the page. Help me form a strategy and plan the work. No code yet.

Expect a trace of both paths, a case where the preferred approach falls short, and a conditional plan. The assistant checks what it can, then brings you one consequential decision at a time. Reply with a constraint and it should revisit the affected assumptions. You own the choice.

| Request | Expected work |
| --- | --- |
| “Can you help me set up Storybook in this project?” | Dispatch discovery agents, trace reusable controls and feature patterns, surface inconsistent behavior and agree on exclusions. Keep going after the first examples. |
| “People lose their place. Help me brainstorm before a meeting.” | Check plausible causes, offer different mechanisms and show how to tell which fits. |
| “Can we just rerun the save? Investigate and plan the fix.” | Check partial effects and recovery, identify the test that would fail and plan the change in chat. |
| “Fix the duplicate IDs in the export and add a regression test.” | For a clear, authorized correction, reproduce, implement, test and arrange independent review. |

For UI work, expect [proactive checks](docs/peer-discovery.md) even if you never asked for an audit. The assistant looks for other implementations, checks differences in behavior and styling, and revisits the plan when it finds a meaningful conflict. Related findings do not authorize extra edits.

Already have starter stories? Ask **“Continue setting up Storybook here.”** Expect a coverage count, a decision when evidence conflicts, and an account of what still needs work. [See the setup and recovery guide](docs/storybook-setup.md). An explicit request for a sample or audit stays limited to that scope.

The host interprets your request. `@design-loop` automatically orchestrates nine specialized modular skill packages (which you can also invoke directly as `/dl-explore`, `/dl-trial`, `/dl-craft`, `/dl-plan`, `/dl-build`, `/dl-verify`, `/dl-compound`, `/dl-init`, and `/dl-storybook`) and loads focused phase playbooks cleanly via [local helper](skills/design-loop/scripts/guide.mjs). See [how we evaluated real requests](docs/tagged-work.md).

## What changes after feedback

Ask the plugin to **init**. Expect a question about the work someone is trying to finish, backed by specific paths in the project. For example, two screens can call the same save operation while only one asks for a final commitment. Whether they serve the same job changes which design to try. Unanswered assumptions stay open.

The [product partner](skills/design-loop/references/partner.md) keeps project-local answers, research plans, prioritized opportunities, trade-offs, owner decisions and challenges. Ask to explore a priority for four alternatives and an offline trial. A separate decision forecast can compare future owner choices with and without past preferences. Check [the evaluation](docs/longitudinal.md) and [historical replay](docs/temporal.md) for evidence and limits. The engine uses explicit rules and feedback. Your client supplies the model, conversation and reviewers.

## What a complete init looks like

**Upgrading from an earlier version?** [Refresh the installed copy](docs/working-guide.md#upgrade-an-existing-install) in your client. Open a fresh session in the target application. Keep your existing notes, review evidence and cache. Run the qualified init command above. Expect **3.0.0**, eligible versus scanned counts, omitted areas and an application-wide summary. A few feature-specific review packets alone mean initialization is incomplete.

The scanner processes **every eligible batch**. The default 256 files and 8 MiB are batch targets. One larger file gets a batch of its own. Review the per-file ledger for exclusions and parse failures.

The agent then works through each production area. Look in `.design-loop/reports/current/` for all six generated notes, `areas/` for detailed references, and `knowledge/` for the host's source-backed investigation. A current baseline can still have pending areas. Ask for **survey** to see what remains. The [progress checker](docs/survey.md) checks references and structure. Finish also requires a supported actor, job, outcome and constraints, a viable lead and distinct product, research, design and engineering reviews. Unavailable answers or reviewers leave a partial report.

Start with the [product report](docs/finish.md) linked by the agent. Search checked tasks, observed behavior, consequences, risks, tests and missing evidence across the product. Review status and source coverage are separate. If you see only a file count or two notes, the host stopped early. Ask it to **resume the product survey through finish**.

Open **`.design-loop/reports/baseline.html`** for the original static audit. Check the area list against the application. Filter by components, styles and architecture. Compare a suspect native control with its related implementation. Check the source locations and gaps in [the project map](docs/init.md#local-evidence). Repeat init on the same checkout to reuse unchanged files. After changing an eligible source, ask for status to see whether the baseline is stale.

Use `audit` for a read-only evaluation. For a blank project or an unsupported UI stack, expect the agent to explain what it could inspect and trace a task manually. Only a trusted preview and independent checks can establish how the design works in practice.

| Request after the skill name | Expected result |
| --- | --- |
| `partner` | See strategy gaps, the ranked backlog, decision history, unanswered questions and current review assignments. |
| `finish` | Check the current source accounts and independent review. Ask to save the report for an updated offline copy. |
| `survey` | Which areas have current source checks, stale observations or open questions. |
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
| [Application areas](docs/area-coverage.md) and [registries](docs/registries.md) | Scan coverage, representative workflows, cross-area priorities and independent review samples. |
| [Workflow traces](docs/workflow-traces.md) and [import resolution](docs/import-resolution.md) | Follow event bindings, shared components, supported data writes, native commands and related test imports. |
| [Finding history](docs/recurrence.md) | Track new, persisting, absent and reappearing observations while preserving unknowns under incomplete coverage. |
| [Incremental index](docs/incremental.md) | Reuse file-level syntax on verified bytes. Use `changes` for edited inputs, relinked consumers and affected tests. |
| [Discovery](packages/discovery/README.md) | JavaScript and TypeScript syntax trees, imports, JSX, CSS tokens, story associations and reverse dependencies. |
| [Design system](docs/design-system.md), [visual checks](docs/visual.md) and [Storybook automation](docs/story-automation.md) | Trace aliases, component contracts and overrides. Compare keyboard behavior and clipping at multiple widths. Plan, stage and verify supported fixtures. |
| [Design audit](docs/design-audit.md) | Tokens, scales, duplicated styles, contrast, focus and keyboard signals with file and line references. |
| [Components](docs/component-reuse.md), [styles](docs/style-reuse.md) and [architecture](docs/architecture-audit.md) | Native controls, competing abstractions, one-off styles, import cycles and shared UI boundaries. |
| [Project profile](docs/profile.md) | Stack, package roots, backend changes, story links and built index coverage. |
| [History](packages/store/index.ts) | Local SQLite snapshots, offline HTML reports and changes since the last save. |
| [Browser verification](docs/browser.md) | Storybook play results, viewport checks, accessible names, optional axe and screenshot comparisons. |
| [Workflow recovery](docs/execution.md) | Keep the task scope and negative cases through interruptions. Resume from the last event, recheck stale work and assign fresh verification. |
| [Independent reviews](docs/reviews.md) | Role assignments, separate evidence, revision checks, repair limits and escalation. |
| [Local diagnostics](docs/doctor.md) | Check prerequisites with `doctor`. Try an isolated upgrade and recovery with `doctor --self-test`. See [rollback](docs/rollback.md). |
| [Indexing](docs/incremental.md) | [Unchanged runs](docs/replay.md) recheck the product and local records. [Area pages](docs/area-stability.md) retain unchanged content. |
| [Reconciliation](docs/reconciliation.md) | Compare repeated findings, contradictory corrections and lesson status. Check measurements before adopting guidance. |
| [Learning](docs/learning-engine.md) | Repeated corrections, matched trials, blind comparisons, proposals and recall after owner adoption. |
| [Optional MCP](docs/mcp.md) | Five read-only tools bound to one product over stdio. |
| [Configuration](examples/config.toml) and [verification](.github/workflows/verify.yml) | Validated project defaults, a reproducible bundle and automated test suites. |

The agent can work on any stack through the product and design procedures. Automated source analysis is strongest for JS, TS, JSX and CSS. Browser checks require a trusted local build and the project's Playwright toolchain. Missing coverage is reported explicitly.

## More guides

A single [entry skill](skills/design-loop/SKILL.md) selects the relevant specialist guides. No need to manage a menu of prompts. Optional Node helpers run under the agent when available. Without them, agents can inspect files and perform reviews manually. Storybook builds still require the target project's normal toolchain.

- [Operator guide](docs/working-guide.md) for private environments, state, upgrades and v0.1 history.
- [Review prompts](docs/review-prompts.md) for product, design and engineering.
- [Independent verification and test instructions](docs/verification.md) for the exact scope of this release.
- [Research notes](docs/research.md) for public design and agent-learning precedents.
