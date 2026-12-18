# Initialize or continue the whole Storybook gallery

Treat setup as coverage of **reusable components and meaningful feature patterns** in the selected product. Start now. A booting server, passing build or handful of examples is an integration checkpoint. A specific sample, single-story request or audit stays with the [scoped procedure](storybook.md). For discussion only, run discovery and present the plan and next decision in chat. Skip all writes, installs, build commands and later delivery steps.

## 1. Dispatch before editing

Resolve the approved package and installed skill. State the intended investigation briefly. Run the installed read-only command. Inspect the compact result first. Use `--json` and select fields locally to work through large inventories.

```sh
node "$SKILL/scripts/engine.mjs" storybook --setup --root "$PRODUCT"
```

**Actually dispatch the three discovery assignments now** using isolated host agents when permitted. The command prepares work. It cannot launch agents. Send each the package, user goal, constraints and its own `setup.dispatch` brief. Require read-only evidence with file and line, a counterexample, an owner choice if needed and a check that distinguishes the options. Do not share the other agents' conclusions. Announce who is working on what. Use available slots in waves. If delegation is unavailable, say so, investigate the roles yourself and mark independent work pending. Never invent participants.

- **Foundation** checks renderer, lockfile, project conventions, current gallery, tokens, themes, assets, aliases, providers and mocks. Check for local Playwright or playwright-core, Chromium and axe-core before proposing dependency changes.
- **Coverage** traces shared components and feature patterns to their consumers. Look beyond exported primitives. Include composite actions, overlays, lists, forms, risky flows and manually authored states.
- **Interaction** compares alternate implementations and tests for inconsistent keyboard behavior, focus, semantics, feedback, destructive actions, accessibility and recovery.

Use [peer discovery](peers.md) on each distinct interaction or visual pattern as its batch comes up. Meanwhile check the current workflow board, prior approved decisions, relevant docs and actual consumer paths. Read [execution](execution.md) before persistent work and [Storybook](storybook.md) for inventory and verification. Check `setup.counts`, `setup.patterns`, `setup.batches` and scan limits. Do not treat static alerts as established defects. If the command fails, diagnose the error and continue manual investigation. Never silently fall back to a starter gallery.

## 2. Bring decisions to the owner throughout

Reconcile the reports **before changing dependencies or establishing a standard**. Show the evidence, including competing behavior or unresolved risks. Present counts of candidate targets, linked files, manual work and proposed exclusions. Recommend the smallest reversible choice and explain the cost of the alternative. Ask **one consequential question at a time** in chat. Do not hand the owner a checklist or ask questions answered by the repository. For each answer update the plan, state what changed and continue. An unanswered question holds only dependent work. Silence never approves an exclusion.

- **Foundation and scope.** Resolve material choices of owning package, incompatible tooling, providers and mock boundaries. Identify what is shared, feature-specific or best exercised through a parent. Keep every candidate accounted for. Name and explain proposed exclusions, grouped where the same reason applies. Ask the owner to decide before removing anything from scope.
- **Patterns and behavior.** Surface verified conflicts as they emerge. For example, if two similar menus disagree about wrapping focus, show both behaviors and where the difference matters. Ask which to preserve, unify or document as an exception. Never silently standardize an inconsistency by copying it into stories.
- **Every batch.** Report new evidence, actual coverage, remaining work and the next choice. Flag an accessibility failure immediately with the affected theme, state and consumer. Offer a safe fixture correction or a separate product change as applicable. Do not hide failures, weaken tests, change production UI or accept a baseline without authority. When no choice is open, keep moving.

## 3. Freeze and execute the coverage plan

For authorized persistent setup, add `--write` once to create `.design-loop/storybook/setup.json`. The host fills this matrix, never the user. Preserve existing records. Resume with `--setup` after each batch. Keep `version`, `scope`, `decisions[].resolution`, `exclude`/`omit` reasons, and row fields (`file#Component`, story `file`, exact Storybook `id`, observable `expected`) matching [Storybook](storybook.md#2-define-coverage-before-building). Reconcile all known consumers, expected state transitions and failures before writing stories. Add missing cases beyond inferred prop names. Use distinct observable assertions. Record decisions, approved exceptions and real agent reports. Include every file in `setup.reviewFiles` plus planned additions, manifests, lockfiles and configuration. Freeze the returned `setup.reviewCases` in the approved Storybook workflow. Do not substitute sample checks.

Set up the appropriate framework and tooling using the existing package manager, aliases, styling, themes, fonts, approved mocks and scripts. Preserve registry settings, credentials and unrelated changes. Verify a representative control and complex feature early, then **continue through every batch**. Assign disjoint files to parallel workers where available. One integrator owns configuration, dependencies and the matrix. Give each worker required cases, real consumer, constraints and forbidden effects. Review diffs, prove meaningful state differences and rerun the checks. A generator blocker means a custom fixture, provider or parent story needs investigation. It never removes the target.

## 4. Verify before stopping

Use fresh reviewers who did not author the work. Rebuild from clean output, check exact IDs, play assertions, keyboard and focus, accessibility, themes, narrow and wide layouts, and compare real consumer behavior separately. Collect both independent rounds under [execution](execution.md). Then run the installed command on the trusted package.

```sh
node "$SKILL/scripts/engine.mjs" storybook --setup --compile --require-complete --root "$PRODUCT"
```

Inspect `setup.attention` and the full browser findings. Replay a keyboard sequence without a rescuing click. Check the actual focus destination after activation, removal, cancellation and recovery in both the application and gallery. When stories finish with identical viewports, prove the distinct behavior with assertions or report the coverage gap. Reviewers must fail cases that silently miss agreed outcomes, even with green plays and axe.

Only `setup.complete` closes the agreed scope. Exit 1 means partial. Keep working through unblocked cases. Where a decision, unavailable tool, missing review or reproducible failure blocks progress, report exactly what remains and the next decision. Reopen affected rows when evidence changes. Separate mapped, played, accessibility-checked and independently verified work. Always list exclusions and unresolved product issues.
