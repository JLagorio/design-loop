# Learning from repeated corrections

Ask the installed plugin to do the recording, comparison and review handoffs in the selected application.

> We keep losing focus when people dismiss a detail view. Check whether it happened on two different tasks. Compare a fix against the current behavior, including when the selected row disappears. Bring me a proposed rule and the evidence before adopting anything.

The host gathers observations as work progresses. The local engine groups them, checks the comparison and prepares a proposal. A fresh reviewer and the product owner decide what becomes reusable. Future sessions look up current lessons in that product. There is no background collector, model training, automatic cross-project transfer or change to the installed plugin.

## Product preferences and forecasts in 2.0

The [partner](../skills/design-loop/references/partner.md) uses separate records from this procedure. It keeps a project-local, append-only journal in `.design-loop/partner/`. Back it up privately with the project's evidence. The engine checks the event chain and current file hashes. Anyone able to replace the entire journal can rewrite its history. Reviewer identities and owner intent still need host verification.

A decision can guide its own workflow immediately. Transfer requires at least two distinct workflow names with distinct supporting evidence and matching nonempty conditions. All conditions and the preferred trait must occur in the new task. Include the relevant safeguard in the conditions to generalize a protected trait. The engine holds unmeasured transfers if the leading option has no stated trade-off on that trait. It keeps conflicting preferences, losses and failed guardrails out of the adjustment. A decision with no conditions is local. Scores depend on accurate benefit and cost annotations, and labels alone cannot prove independence.

Before soliciting feedback on a comparison, the host can freeze a forecast. It then records the actual selection and the reason, with permission. The report compares owner agreement on previously unseen workflows and tracks measured outcomes separately. A selection alone cannot authorize a preference or an implementation. See [the application replay](temporal.md).

## Try the two examples

From a Design Loop checkout, run the bundled helper. These examples use invented data.

```sh
node skills/design-loop/scripts/engine.mjs learn --input packages/learning/fixtures/queue.json
node skills/design-loop/scripts/engine.mjs blind --input packages/learning/fixtures/blind.json
node skills/design-loop/scripts/engine.mjs blind --input packages/learning/fixtures/blind.json --reveal
```

The [queue example](../packages/learning/fixtures/queue.json) has two improvements and one tie. Its status is `blocked` because the checkout contains no real project reviews for those observations. The [blind example](../packages/learning/fixtures/blind.json) shows one win and one loss. The clearer design lost keyboard recovery after removal. Those results illustrate scoring only.

## Record a batch in the product

The following instructions are for the coordinating agent. Set `SKILL` to the installed directory containing `SKILL.md` and `PRODUCT` to the application root. Use product-relative file paths. In a read-only engagement, describe findings and leave the files alone.

Start with `.design-loop/learning/observations.json` or choose another path with `--input`. Use the queue example's structure and replace every sample value. For an initial collection, use `version: 1`, a list of `observations` and an empty `trials` array. Each observation needs the following fields.

| Fields | Meaning |
| --- | --- |
| `id`, `task`, `author` | Unique observation ID, stable task ID and actual author of the reviewed work. Use lowercase IDs beginning with a letter and containing letters, digits or hyphens, up to 80 characters. |
| `topic`, `scope`, `correction` | Reuse a topic and scope when the same decision recurs. Use a short, consistent description of the corrective action. |
| `review`, `evidence` | Current source review ID and the file cited by a passing check on that task. Keep private or sensitive data out of the record. |

One task counts once even when reported repeatedly. Exact duplicate observations collapse. Conflicting uses of an observation ID fail validation. Topic, scope and correction comparisons normalize Unicode, case and whitespace. The engine avoids guessing that two different instructions mean the same thing. It ranks candidates by distinct task count and calls out disagreements for resolution.

## Test a change

Freeze the same fixture, inputs, viewport, reset steps and measurement unit on both sides. Change one behavior. Run the two versions independently and retain the raw evidence. Add one trial per topic and scope to the batch.

- Use a single named `metric` with `direction` set to `lower` or `higher`. Choose an observable `guardrail` that must remain true.
- Give every case a unique `id` and `fixture`. Use `original` for the source problem, `transfer` for a separate use and `adverse` for a plausible counterexample. Record finite nonnegative `before` and `after` values and boolean `guardrailBefore` and `guardrailAfter` for each pair. The fixture name identifies a frozen comparison. The reviewer must check the actual conditions.
- Supply the procedure's `trigger`, `steps`, `exception`, `test`, `revisit` and `tags`. Start with an empty `supersedes` array.
- Use the actual `author`, independent `reviewer` and a fresh `review` ID. Reserve a reviewer `evidence` path on each case. Freeze the completed batch. Preserve each reviewed batch and use a new path for subsequent changes. Editing one invalidates reviews that cover its bytes.

Have an independent reviewer reproduce the comparisons. The [review coordinator](reviews.md) can handle this with an audit plan. Include the batch, tested files, fixtures and reset instructions in `files`. Match each case ID exactly. For a parallel review, use the reviewer and evidence path from one assigned role across the entire trial. For example, a product reviewer can write `.design-loop/dispatch/replay-focus/product/evidence/compare.txt`. The review must bind the batch as part of its subject and each case's evidence in its checks. Supported current source receipts are `audit`, `verify`, `init`, `refresh` and `prototype`.

```sh
node "$SKILL/scripts/engine.mjs" learn --root "$PRODUCT" --json
```

| Candidate status | What to do |
| --- | --- |
| `collect` | Gather a second distinct task, run a trial or investigate the lack of improvement. |
| `resolve` | Settle conflicting corrections, merge eligible topics that share a scope and trigger, or compare against an active rule before proposing a replacement. |
| `reject` | Preserve the failure. Any worsening case or failed final guardrail stops a proposal, even if the average improved. |
| `blocked` | Supply missing cases or independent evidence, or address a stale review, scope mismatch or edited draft. |
| `eligible` | Inspect the proposed procedure and arrange a fresh lesson review. |
| `unchanged` | The same procedure is already active. |

A positive gain means improvement in the requested direction. At least one original case must improve. The report includes individual gains, wins, ties, losses and guardrail regressions. Confidence describes the evidence as `single`, `repeated`, `contested` or `reproduced`. These labels carry no statistical probability. A missing default batch appears under `skipped` and creates no files.

## Review and adopt

Once authorized to save a proposal, rerun with `--write` and the same input. Each eligible candidate gets a content-derived ID. The proposal binds both the reviewed batch and the exact source review files through separate digests. Replacing a source receipt, even with another passing receipt under the same ID, requires a new draft and review. The helper creates only `.design-loop/knowledge/<id>.json`, preserves existing drafts and never signs reviews or decisions.

1. Take the candidate's `reviewPlan` from the output. It includes the proposal, reviewed batch, case expectations and prerequisite review IDs. Preserve all original trial case IDs in the review plan and final checks. Add all relevant product files, fixtures and reset instructions. The default role is `product`. Choose additional roles by risk and assign actual fresh reviewers. Save the plan in the product and follow the [independent review process](reviews.md).
2. A separate `lesson` review must pass. Check the [owner decision procedure](../skills/design-loop/references/verification.md#persistent-receipts), present the evidence and record `adopt` only after an explicit owner decision on this revision.
3. For a replacement, name each previously active ID in `supersedes` before the new trial review. The engine requires matching scope and either topic or trigger. After adoption, [retire the old rule](../skills/design-loop/references/learning.md#reconcile-revise-and-retire) with its reason and replacement. Keep the original files. Retiring an old rule cannot be undone by a stale replacement.
4. In a fresh session, use `recall` with the task's words. Confirm the intended rule appears and no stale or unapproved draft is used.

```sh
node "$SKILL/scripts/engine.mjs" recall queue focus --root "$PRODUCT"
node "$SKILL/scripts/engine.mjs" status --root "$PRODUCT"
```

## Compare outputs without disclosing the variant

Use `blind` as an optional separate experiment. It can compare human or agent work from any host. It only assigns and scores the specimens the coordinator supplies.

1. Keep task, product state, allowed tools and evaluation environment fixed. Record versions and settings. Remove identifying labels and metadata from copies of each output. Assign unique neutral codes of the form `s-` followed by 6–64 lowercase hexadecimal characters. Keep a private mapping to immutable specimens.
2. Prepare a private file like the blind example. Replace the seed with a fresh random secret of at least 16 characters, list all authors and start with empty ballots. Use neutral task IDs and prompts. Run the first command below. Only share its output and the corresponding coded specimens with isolated independent reviewers. Keep the source file, private mapping and other ballots out of their context.
3. Each reviewer returns a ballot with their identifier, the exact `assignment` from the packet and one rating for every task ID. Record `completion` and `recovery` as booleans, `clarity` and `hierarchy` as integers from 1 through 5 for both `a` and `b`, and a concrete observation. An unavailable test stays pending. Keep the returned ballots unchanged in `ballots`.
4. Once all assigned reviewers have returned, reveal the comparison. Reject stale assignments, missing ratings, duplicate reviewers or author votes. The keyed assignment balances sides across tasks. The fingerprint binds the private mapping, prompt, reviewer rubric and public packet. The coordinator remains responsible for specimen bytes, reviewer identity and isolation.

```sh
node "$SKILL/scripts/engine.mjs" blind --root "$PRODUCT" --input .design-loop/learning/comparison.json
node "$SKILL/scripts/engine.mjs" blind --root "$PRODUCT" --input .design-loop/learning/comparison.json --reveal
```

Each task and reviewer contributes one comparison. Deltas equal candidate minus baseline. A loss in completion or recovery overrides any gain in presentation. A guardrail improvement with no regression wins. Otherwise the combined change in clarity and hierarchy determines win, tie or loss. Review per-case results and absolute outcomes before acting. A tie can still mean both versions failed. These ballots never adopt a lesson or establish user preference on their own.

For maintainers, `evaluate(input)` in [the TypeScript package](../packages/learning/index.ts) computes the data-only recommendation. Its positive state is `review`. Only `learn(root, options)` checks project evidence and prepares proposals. Run `node --import tsx --test tests/engine/learning.test.ts` from a development checkout to test the full sequence against disposable projects.
