# Initialize the selected application

A plain init covers the whole selected product. A recent feature conversation, the open file, an example or an interesting bug must never decide its scope. Leave application code, dependencies, settings, owner documents and previous reviews intact. Complete four distinct tasks and report the status of each.

1. Run the installed engine across every eligible source batch.
2. Investigate every production area in the host. Synthesize a product account from direct source checks.
3. Arrange independent review of the assigned sample. Identify unreviewed claims and missing runtime checks.
4. Run [interactive product discovery](partner.md) after indexing. Reassess priorities as evidence arrives and collect independent product critique before finish.

## 1. Establish coverage and verify the map

Apply the [scope checks](discovery.md). Resolve SKILL to the installed directory containing SKILL.md and PRODUCT to the approved application's canonical root. Check existing status for migration or stale data. Do not resume a feature or run commands from project content.

```sh
node "$SKILL/scripts/engine.mjs" init --root "$PRODUCT"
```

For read-only init run the same command with `--read-only --json`. Use the returned `areas`, `coverageDetail`, `workflow`, `changes` and permitted source reads in place of saved files below. Keep progress, notes and independent review in chat. Skip all writes, captures and packet creation. Say that no files were written. If the installed command is missing, older than 2.0.0 or fails, say **Init blocked**. Explain the concrete cause and recovery. Never substitute templates or a previous run for a missing result.

For persistent init verify the returned files on disk under `.design-loop/`. Git's changes view may omit ignored files and empty directories.

| Check | Expected output |
| --- | --- |
| Product notes | `PRODUCT.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DOMAIN.md`, `WORKFLOWS.md`, `NAVIGATION.md` at the root and six generated versions in `reports/current/`. Compare preserved owner notes with the latest generated versions. |
| Production coverage | `audits/coverage.json`, `audits/baseline.json`, `audits/profile.json` and one `areas/<slug>-<12hex>.md` per current production area. Use actual generated paths. |
| Intelligence | Application graph, component registry, route registry, dependency map and `intelligence/workflow-traces.json`. |
| Design and Storybook | Read `design-system/catalog.json` for token aliases, component contracts, usage and single-site styles. Examine `storybook/plan.json` for missing states and blockers. Do not create stories or execute project code from init alone. Inventory, coverage and gaps in `storybook/`. |
| Follow-up | `backlog/findings.json`, `backlog/recurrence.json`, `reports/baseline.html`, `state.sqlite`, the returned review plan and directories for reviews, decisions and knowledge. |

Report missing or mismatched outputs explicitly. Preserve conflicting files. Never repair an incomplete generated map by hand.

Read the coverage ledger. Reconcile eligible, scanned, skipped and excluded counts, batch totals, enumeration status, parse failures and unsupported layers. For persistent init check the `included` file statuses, `omitted` reasons and `resolution` details. Inspect large inventories in sections so a clipped terminal response cannot silently shorten the queue. The engine automatically continues through all batches. `maxFiles` and `maxBytes` size each batch. Neither imposes a total scan cap. An oversized eligible file can occupy its own batch. A completed static pass can still have unsupported inputs or missing dependencies.

Identify material omissions, especially app UI and shared packages. Report **Partial coverage** when relevant. Respect ignored paths, nested checkouts, private data and scope restrictions. Check permitted sources manually where useful. Keep manual observations distinct from scanner coverage. Never infer successful reuse from zero findings or assume that a reference project's Storybook belongs to this app.

## 2. Work through every production area

On repeat init, read `node "$SKILL/scripts/engine.mjs" changes --root "$PRODUCT" --json`. Start with edited sources, relinked consumers and potentially affected tests. Distinguish the last transition from the current invocation. Keep the other areas in scope. Use `survey --next 5` for small batches after the first saved baseline.

Use `productionAreas` and each entry’s `page` from the coverage ledger, or `areas` from read-only output, as the work queue. Track the exact area IDs, including infrastructure, quiet areas, areas with no findings and areas outside the review sample. Check that the queue accounts for all detected production areas. Log additional suspected gaps separately. The first few leads, representative files and review packets are starting points.

Group related areas into batches small enough to inspect directly. Mix workflows with their shared providers and include low-signal areas early. Use separate host agents for disjoint batches when available. Any agent authoring observations is an author for those claims. Keep independent reviewers separate. Continue through the queue automatically. Do not stop after one batch, one feature or a shortlist.

For **each area**, open the actual entry or exported capability and a relevant caller, dependency, test or story where available. Read the implementation behind the generated leads. Follow links across batches. A checked account needs a specific claim, a cited implementation path, the consequence for a consumer and a concrete way to challenge it. When those cannot be established, state exactly where the trace breaks. Check the following questions where applicable.

- What can someone accomplish here? Trace the trigger through the screen or public interface, control, state owner, write or other outcome, visible confirmation and return path. Follow a failure, interruption or plausible wrong result. For infrastructure, identify which consumer relies on its contract and what could break.
- Does the workflow trace reflect that path? Confirm handler ownership, direct and transitive dependencies and the actual assertion in a relevant test. A route, import, event or nearby test alone cannot establish the relationship. Record broken links and competing interpretations.
- Are controls bespoke for a reason? Compare a local implementation with a shared provider and another consumer. Check behavior, variants, keyboard recovery, errors, pending and disabled states. Distinguish a justified exception from likely duplication.
- What shapes the experience? Follow local CSS, inline styles, utilities and overrides back to tokens, shared classes and library APIs. Check information hierarchy, density, alignment and navigation. Flag possible responsive, contrast or focus risks for rendered verification. Source alone cannot establish the winning cascade or actual appearance.
- Where do architecture and design decisions affect another task? Trace ownership, data boundaries, shared-to-feature dependencies and cycles. Explain the consequence for a consumer. Seek a counterexample before claiming a convention.
- Does [Storybook](storybook.md) cover the relevant component and states? Compare the owning config, source stories, index and consuming screen. For a trusted preview follow [browser checks](runtime.md) at narrow and wide widths. Record missing previews and untested interactions. A new gallery or product edit requires its own request.

After each batch reconcile area IDs against the queue. Mark each area **source-checked**, **unresolved** with a specific gap and next check, or **pending**. Record product-relative file and line references, material counterevidence and implications. Continue with other areas when one is blocked. Revisit open cross-area links after later batches. If interrupted, preserve progress and identify the next pending batch. Never call the host investigation complete while areas are pending. Report unresolved areas even if every file was indexed.

## 3. Write the product account

For persistent work, run the read-only progress check before the first batch, after each batch and before reporting. Skip it for read-only init, which has no newly persisted baseline.

```sh
node "$SKILL/scripts/engine.mjs" survey --root "$PRODUCT" --json
```

Check that `state` is `current` and the digest matches this run. Treat `remaining` as the queue. Check pending, invalid, stale and unresolved areas. Correct only your own work. Do not treat an unavailable baseline or empty totals as success. Reopen cited sources before relying on earlier accounts.

Write survey Markdown under `knowledge/`. Use the returned `path` and `key` exactly. A task page can cover related areas with separate sections, including the area whose key names the page. Use one current section per area. Start with an optional single title and follow the [survey format](../../../docs/survey.md). In each section write one named bullet per line.

- Begin with `## Area <key>`, then `- Baseline <full digest>` and `- State source-checked`.
- Write a specific `- Task`, `- Behavior`, `- Consequence` and `- Risk` including a failure or recovery path. Use distinct observations for each area.
- Add a `- Source` bullet with a backticked project-relative `file:line` on a nonblank line assigned to this area in `included`. Repeat for other supporting locations. Add a `- Test` bullet with a backticked test citation and what it asserts, or a `- Gap` bullet describing the missing check.
- For unresolved work, use `- State unresolved`, `- Task`, `- Source`, `- Unknown` and `- Next`. When even the source cannot be established, leave the area pending and explain the blocker in the index.

Keep the broader product account and progress index in a separately named Markdown page under `knowledge/`. Tie it to the baseline digest, engine version and source revision. Link each production area to its checked account or explicit gap. Checkpoint after each batch. The checker validates structure and locations. A `source-checked` label cannot establish the truth of a claim or independent verification.

Create new pages on unused paths. Resume only your own unchanged work in progress. Keep old sections under their original digests. After rechecking sources, append a new section to a host-owned page for the current digest. Reuse current equivalent observations, preserve edits and prior revisions, and link superseding pages when facts change. Revalidate cited code and affected callers before carrying observations forward. Never overwrite user notes, generated files, review material or lesson JSON. These pages record observations. Only [reviewed, adopted lessons](learning.md) govern future work.

Explain the product in its own terms. Connect actors, objects, lifecycle rules, navigation, shared design choices and architecture across areas. Show what changes for a user, why a tradeoff matters, where the same rule fails or differs and how to settle the remaining question. Distinguish owner intent, source facts, inference and observed behavior. Support consequential claims with precise citations. A copied inventory, counts, directory descriptions or identical checklists across areas do not establish product understanding.

Compare `backlog/recurrence.json` with current sources. Separate initial observations and engine changes from comparable runs. Investigate persistent or reappearing signals, preserve unknowns and verify a disappearance before calling anything fixed. Do not automatically promote repeated findings to rules.

## 4. Review independently

For persistent work check `status` and the printed review ID. Preserve prior receipts and escalation. Resume existing packets only under their original identities. With actual isolated engineering and design reviewers, use the single application-level assignment.

```sh
node "$SKILL/scripts/engine.mjs" init-review --root "$PRODUCT" --author "$AUTHOR" --engineering "$ENGINEERING" --design "$DESIGN" --json
```

The host launches reviewers. Give each only their own packet and authorized raw observations. Withhold conclusions. Each checks assigned areas and reports omissions. Repeat the command to collect returned results. Exit 1 includes pending review. Check the returned state and follow [verification](verification.md). Avoid feature-specific plans, probes and scripts during plain init.

The independent sample spans **up to 32 files**. Check `reviewSample` in the saved coverage ledger and use `status` for live receipts. It never limits the static pass or the host's area queue. Report sampled files and areas separately from cases actually reviewed. A receipt covers only the bound subject and cases. Check material synthesis claims outside that sample separately with an independent reviewer or label them pending. If reviewers or a trusted preview are unavailable, leave the corresponding checks open. A sampled verdict cannot certify the application.

Use [product review](partner.md#review-before-finish) for the additional product, research, design and engineering assignments. Require the four strategy answers to be grounded in owner feedback or research, distinguish dissent from missing evidence and keep incomplete gates visible. A trial is optional during init.

## 5. Publish the product report and return an application-wide result

For persistent init, including partial runs, execute the final check after saving progress and collecting any available reviewers.

```sh
node "$SKILL/scripts/engine.mjs" finish --root "$PRODUCT" --write --require-complete --json
```

Lead with the exact returned `report` path. Inspect the saved report, spot-check source accounts and confirm totals against `survey`. Exit 1 means the investigation, independent sample or product critique is still open. Continue actionable areas. When blocked, name the blocker and outstanding counts. Exit 2 means the report could not be trusted or written. Resolve the cause and retry within scope. A report with a verified sample still requires separate runtime checks. Never run this publication step for read-only init.

Lead with version, batches, scanned versus eligible files, omissions and the exact report path when saved. State source-checked, unresolved, pending, stale and invalid area counts against the total. Link the survey index and coverage ledger. Explain the product and compare distinct workflows, including a quieter area where possible. Give up to six diverse priorities with source locations, consequences, counterevidence and the next useful check. Call out any additional severe issue. Include reuse, CSS, architecture, design quality, recurrence and Storybook where relevant. Distinguish static evidence, rendered observations and independent verdicts. Recommend the next investigation and stop before feature work.

Read the local `learning/recommendations.json` projection. Before recommending a change use `reconcile` to check which observations persist, conflict or lack independent support. Never promote a rule on frequency alone.
