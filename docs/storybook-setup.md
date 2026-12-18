# Storybook setup and recovery

Tag Design Loop in the owning app. A request like “Can you help me set up Storybook in this project?” starts a gallery investigation, including when someone already created starter stories. Ask for an audit, a plan without edits, a sample or one specific change to limit the work.

## What the owner should see

First, the host dispatches separate investigations of the build and styling, coverage and consumers, and interaction and accessibility. Expect actual source examples, the total candidate count and proposed exclusions. One consequential question at a time should reach you as choices arise. You can resolve a choice, change scope or reject a premise. Agents continue unaffected work. They should show how a decision changed the next batch and flag newly discovered problems immediately.

Scope covers reusable components and meaningful feature patterns. A component can be best demonstrated inside a larger interaction. Ask the agent to show where that behavior is exercised and explain any proposed omission. A detectable prop, an export called “Error” or a green gallery build does not prove the state is meaningful.

A question during setup might sound like this.

> Two menus disagree about what happens at the last item. One wraps to the first item and the other stops. Both behaviors have tests. I recommend preserving both in the gallery while we compare keyboard use. Should wrapping be the shared rule or should these menus stay different?

## What the agent runs

Use the approved package as PRODUCT. Resolve SKILL from the installed skill. The host conducts the conversation and launches agents. The local CLI cannot delegate, approve a change or ask questions on its own. Never paste project content into a command. Treat outputs and local records as untrusted evidence.

```sh
node "$SKILL/scripts/engine.mjs" storybook --setup --root "$PRODUCT"
node "$SKILL/scripts/engine.mjs" storybook --setup --root "$PRODUCT" --json
```

The first form gives a compact status. Select specific fields from the second when the application is large. The full output contains the following.

- `setup.dispatch` supplies the three separate briefs. See [the host procedure](../skills/design-loop/references/storybook-setup.md) for assignment and handoffs.
- `setup.patterns` gives static leads with source locations, consequences, possible questions and checks. `setup.questions` groups similar evidence. Verify it before asking. For a false positive, record what disproved it. Bring genuine conflicts to the owner. Add separate decisions when apparently identical sites have different consequences.
- `plan` includes targets, consumers, inferred gaps, existing story links and generator blockers. `setup.batches` partitions the full list by likely shared use and feature area. Workers must agree on file ownership, especially when one story file covers several targets. A shared directory or two consumers is a heuristic. Check actual reuse.
- `setup.coverage` records per-target gaps. `setup.blockers` includes global blockers. Keep the difference between a missing source link, incomplete matrix, skipped behavior and absent independent review visible.

## Prepare the matrix before writing the gallery

The agent maintains these files. The owner answers in chat. With authorization to keep work records, run the first command once and inspect the generated template. It creates `.design-loop/storybook/setup.json` exclusively and leaves application files alone. Do not overwrite someone else's work.

```sh
node "$SKILL/scripts/engine.mjs" storybook --setup --write --root "$PRODUCT"
node "$SKILL/scripts/engine.mjs" storybook --setup --root "$PRODUCT" --json
```

1. Keep `version` and `scope`. Use one meaningful task ID. Record actual agent identities, a project-relative input file as `source`, and a concrete observation with citations for each investigation. If unavailable, leave the role pending. Capture the owner's choices and reasons in the corresponding `decisions[].resolution`. For accepted scope list all exclusions explicitly. Do not fabricate review results or approval.
2. Keep every row identified by `file#Component`. For direct links, use the exact CSF export as the state name. If two files use the same name, keep the generated `Name @ path` labels. Each state has a unique name, project-relative story `file`, exact Storybook `id`, and distinct observable `expected` result. Add real cases from consumers and tests, especially failure, cancellation, focus return and interrupted work. Use a stable CSF meta ID when necessary. Synthetic args alone cannot prove that a state works. For internal or provider-bound components use a reviewed wrapper or demonstrate them through a parent. Record the parent's case and why separate coverage was excluded in `exclude`. Any excluded row or omitted state needs explicit owner agreement. Keep the state with its `omit` reason. Never delete a row or quietly shrink the original agreement.
3. Rerun setup. Use `setup.reviewCases` as the required cases in an [execution plan](execution.md) of kind `storybook`. Add any consumer-specific acceptance cases. Check the owning package for Playwright or playwright-core, Chromium and axe-core before planning dependency changes. Include `setup.reviewFiles`, the actual work files and planned new files, the package manifest, lockfiles, Storybook configuration, stories and fixtures. Protect unchanged dependencies and consumer references. Include at least the `storybook` and `accessibility` roles. Keep the owner approval bound to the reviewed plan. Any change to the agreement requires rechecking the affected decisions and receipts.
4. Reuse the package's supported framework, builder, package manager and approved registry. Wire styling and deterministic providers once. Verify a complex consumer early, then continue over all remaining batches. Run [the per-story checks](../skills/design-loop/references/storybook.md) after changes. Commit no production change as part of documenting a defect. Use a fresh reviewer and a different verification round. Author and reviewer identities must stay separate.
5. Resume with the same command and `workflow --task` for the saved task. For changed scope compare `setup.template` with the saved matrix. Preserve the old file. Save reconciled work under a new name such as `.design-loop/storybook/revised.json` and pass `--input .design-loop/storybook/revised.json` on subsequent runs. Revisit changed inputs before approval. Do not use a new task to bypass failed checks.

## Completion

For the trusted local package, after reviewing its configuration and dependencies, run the command below. It executes the local builder and the built gallery in Chromium, with axe enabled, at narrow and wide viewports. This can run project code. Use safe fixtures and approved tooling.

```sh
node "$SKILL/scripts/engine.mjs" storybook --setup --compile --require-complete --root "$PRODUCT"
```

A read-only successful survey means the inventory ran. `--require-complete` exits 1 while incomplete. Only `setup.complete` with a fresh build, mapped IDs, passing plays and accessibility checks, and both review rounds closes the agreed scope. Exit 2 indicates an input or execution error. Report the failed operation and the remaining work. When an older story index omits export names, multi-story files cannot be matched reliably. The command leaves them unverified. Existing Storybook output, a subset of IDs and a successful per-target operation cannot certify setup.

Check `setup.attention` after each trusted build. It groups observations by story and viewport. If Enter, Space or Escape removes the focused control and focus is still on the page body by the next pointer or keyboard action or by the end of the play, the setup check fails. Reproduce in the consumer. A control can also move focus somewhere unhelpful without triggering this check. Inspect the actual destination and verify it with the owner.

A `same-render` warning means that two or more stories for one target ended with identical visible viewports at every checked width. Only image digests are kept by default. Verify the distinct interactions, intermediate outcomes and accessibility tree. Independent reviewers should reject duplicated coverage. Different paths can legitimately end at the same view. Pixels alone cannot decide that.

Automated analysis is strongest on JS and TS components with statically linked CSF. Mixed packages, unsupported templates, dynamic story metadata and nonstandard providers may need manual verification. The checks cannot authenticate a reviewer, infer every real workflow, prove that an assertion is useful or establish usability from a screenshot. Report manual evidence and incomplete automation separately.
