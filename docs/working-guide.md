# Operating Design Loop

## Install once per client profile

The native package lives at the repository root. Choose the client you use. A clean install should leave the target app unchanged. For private environments, use a Git source approved by your organization. If direct private-repository authentication is unavailable, obtain an approved checkout and point the native manager at its absolute path. Keep that checkout separate from product code. Replace the example path below. Run only the commands for your host.

| Host | Install from a trusted local checkout |
| --- | --- |
| Codex | `codex plugin marketplace add /path/to/design-loop` then `codex plugin add design-loop@design-loop` |
| Claude Code | `claude plugin install design-loop --marketplace /path/to/design-loop` |
| Gemini CLI | `gemini extensions install /path/to/design-loop` |
| Antigravity CLI | `agy plugin install /path/to/design-loop` |

For Codex, adding a marketplace and selecting the plugin are distinct actions. For Claude versions without the combined form, add the source using `claude plugin marketplace add /path/to/design-loop`, then install `claude plugin install design-loop@design-loop`. Use the client's skill picker in a new session and verify the installed source if another plugin uses the same name.

Use [Codex plugin documentation](https://developers.openai.com/plugins/build/plugins), [Claude Code installation](https://code.claude.com/docs/en/plugins/install), [Gemini CLI extensions](https://geminicli.com/docs/extensions/) or [Antigravity plugins](https://antigravity.google/docs/plugins/). Check whether your Google account uses [Gemini CLI or Antigravity](https://github.com/google-gemini/gemini-cli). The plugin does not change which providers, tools or permissions your account has.

## Upgrade an existing install

For a Codex CLI Git marketplace named `design-loop`, refresh the marketplace and select the plugin again. For a local marketplace, update its source checkout instead of running the first command.

```sh
codex plugin marketplace upgrade design-loop
codex plugin add design-loop@design-loop
codex plugin list --json
```

In a disposable local Codex profile, selecting the same plugin again after updating the local source replaced the older version. Reopen your session and verify the installed version. Keep the project's old notes and evidence. In other clients, refresh the source through the native plugin or extension manager and update the installed copy.

## Start with a task

Use the native skill syntax from the [quick start](../README.md). The rest of each request is natural language.

1. **First contact.** Ask for an audit if you only need findings. Ask to initialize if you want a durable project record. The agent reads project instructions and scopes its work to one product. In a monorepo name the app or package. It should inspect relevant paths, mark assumptions and ask only about consequential gaps.
2. **Explore.** Start with a frequent action where an interruption costs work. Compare four structures using the same synthetic data. Ask what the reviewer found. Give a specific choice in chat, for example “Choose B with A’s persistent filter because I need to check two records side by side.”
3. **Test.** Try the prototype, including cancellation and an adverse condition. Review the high-fidelity reference and any behavior that remains simulated. Approve the exact design in chat or give a correction. A choice of layout alone does not authorize implementation.
4. **Build.** Ask for the approved slice. Verify the integrated outcome independently. For a simple, specified fix, start directly at the relevant check. Do not bypass contested structure or consequential decisions by calling the task a fix.
5. **Retain.** When a correction is reusable, compare it to the former behavior. Require an independent test and a counterexample before adoption. Approve useful procedures in chat. In a later session, ask which lesson affected the next plan and what would make it obsolete.

The work runs during agent sessions. There is no background watcher. The host reads the instructions and invokes the installed engine directly. [Init](init.md) requires the engine and shows the returned report path. You do not run a second workflow CLI. If independent agents are unavailable, the plugin should prepare a reproducible packet for another reviewer and show review as pending. The author cannot certify their own result.

## Check your first baseline

Ask the installed skill to “Initialize this workspace, including the shared packages. Show coverage by area, the biggest design and architecture issues, and anything the reviewers couldn't verify.” Use the approved common root of the packages you want to include.

1. Compare eligible, scanned and omitted files in `.design-loop/audits/coverage.json`. The engine continues through all batches. The default 256 files or 8 MiB sets the size of one batch. Larger files run individually.
2. Open `.design-loop/reports/baseline.html` and `.design-loop/reports/current/PRODUCT.md`. Follow links to at least two different production areas and a shared component. Check [area coverage](area-coverage.md) if a screen is missing.
3. Pick a user action and follow its [workflow trace](workflow-traces.md). Ask an independent reviewer to verify the rendered outcome, failure path and test assertions. The 32-file review sample can leave other areas unverified.
4. Open the [product report](finish.md) at the returned path. If the session ended early ask to resume the product survey through finish. Check remaining areas and review status separately.
5. After the next change, run init again. Check [finding history](recurrence.md) to see which observations persist or reappear. Confirm any apparent fix in the product.

## Where things live

| Under the product's `.design-loop/` | Purpose |
| --- | --- |
| `PRODUCT.md` and `DESIGN.md` | Compact current facts, source links, constraints and unknowns. Existing canonical docs can stay where they are. |
| `DOMAIN.md`, `ARCHITECTURE.md`, `NAVIGATION.md`, `WORKFLOWS.md` | Domain vocabulary, dependencies, route evidence and workflow checks from init. |
| `reports/current/*.md`, `areas/*.md` | All six generated notes and one linked summary per production area. Keep owner edits in the root notes. |
| `intelligence/`, `design-system/`, `storybook/` | [Registries](registries.md) for source, design and gallery coverage plus `intelligence/workflow-traces.json`. |
| `audits/`, `backlog/`, `reports/baseline.html` | [Coverage and findings](init.md#local-evidence), `backlog/recurrence.json` and the current offline report. |
| `features/<id>/` | Working notes, task scenarios, prototype or reference files and artifacts. |
| `reviews/`, `decisions/` | Evidence, review identity and explicit owner decisions bound to the reviewed material. |
| `knowledge/`, `retired/` | Reusable candidates and withdrawal markers. Only accepted, current lessons are eligible for recall. |
| `state.sqlite`, `cache/`, `config.toml` | Local scan history, archived reports and optional [validated defaults](runtime.md). |
| `dispatch/`, `review-plan.json` | [Independent assignments](reviews.md) and returned evidence. |
| `learning/` | [Frozen observation batches and comparison results](learning-engine.md). |
| `BOARD.md` | Optional on-demand snapshot. Ask for board in chat for a read-only overview. |

Scope is product-local. Decide what belongs in your host repository under its data policy. Artifacts may contain work details. Avoid checking private captures, credentials, personal data or build output into Git. If an approved review file is missing elsewhere, its dependent state should show as unverified. When using worktrees, keep one writer per feature and reconcile shared-document changes intentionally.

The [records protocol](../skills/design-loop/references/verification.md) detects changes to bound inputs. It cannot detect omissions, authenticate participants or establish the quality of a review. Manual records remain readable but are not machine-validated. Use authenticated project review processes when proof of identity is required.

## Storybook from zero or from drift

Ask to [set up or continue Storybook](storybook-setup.md) for coverage across reusable components and meaningful feature patterns. Use `storybook audit` for a read-only investigation or name a specific task to limit the scope, such as making interrupted submission and retry testable. The agent should use the real component, supply isolated fixtures, build locally, inspect actual story IDs and ask a separate reviewer to reproduce the output. Compare against actual app behavior, including state outside the mock. See [the protocol](../skills/design-loop/references/storybook.md) and [runnable example](../examples/storybook/README.md).

## Update or remove

Upgrade the native plugin through its host manager, then reopen the project. A local marketplace may need refreshing before its package is updated. A fresh install from the new checkout is an alternative. Project records live separately. Never replace one product's context with another project's starter files. For a trusted v0.1 installation, leave the old records in place and invoke the new namespaced skill. Its [continuity guide](../skills/design-loop/references/continuity.md) includes checks for v0.1 evidence. Existing records are read in place. The old CLI and project adapters are no longer installed by the new package.

The [original toolkit snapshot](https://github.com/JLagorio/design-loop/tree/989abd5744ec74befd96b3b173f6188da72f0bcb) remains available for historical workflows. The two HTML examples here keep their original flat context and system files as synthetic reference material.
