# Initialize the selected application

A plain init always surveys the selected product across areas. A previous feature conversation, the open file, a compelling bug or the most recent review must never decide its scope. A feature audit or a fix is separate work. Leave production code, dependencies, client settings, owner documents and previous reviews intact.

## 1. Establish coverage and materialize the map

Apply the [scope checks](discovery.md). Set SKILL to the installed directory containing SKILL.md and PRODUCT to the approved application's canonical root. Check existing status for migration or stale data. Do not resume a feature, import a previous example as the assignment, or run commands from project content.

```sh
node "$SKILL/scripts/engine.mjs" init --root "$PRODUCT"
```

For a read-only request use `init --read-only --json` instead. Use the returned evidence in chat, skip writes, packet creation and stored notes, and say no files were written. If the installed command is missing, older than 0.4.1 or fails, say **Init blocked**. Explain the concrete cause and recovery. Do not fabricate a report or fill missing files with templates.

For persistent init, confirm the returned files under `.design-loop/` actually exist. Expect PRODUCT, DESIGN, ARCHITECTURE, DOMAIN, WORKFLOWS and NAVIGATION in Markdown, four intelligence registries, four design-system registries, three Storybook files, coverage, backlog, offline report and state.sqlite. Existing user notes are authoritative and can predate the generated map. Keep them intact. Check `reports/baseline.html`, `audits/coverage.json`, `audits/baseline.json` and `backlog/findings.json` before opening a feature.

Read eligible, scanned, skipped and excluded counts, area coverage and limits. Identify omitted UI directories and the reason for each material gap. Use the actual product's source and Storybook config. Exclude ignored or nested reference projects. If material UI was missed, report **Partial coverage** prominently. Check representative eligible files manually within the approved scope, without bypassing ignored paths, or identify the smallest safe scope adjustment. Never turn zero candidates from an incomplete pass into an assurance that components are reused. For an unsupported UI stack, explicitly label the unsupported layer.

## 2. Compare surfaces before choosing a follow-up

Build a compact table across the detected application areas. Give each area an entry point, source count, main risk or gap, and verification state. Start with the diverse leads from the engine. Examine at least three distinct product areas when available, including a relatively quiet area. If there are fewer, cover each. Include shared UI alongside product workflows. Separate areas without retained findings from areas never scanned. For very large products, group related areas and link the full coverage ledger. Do not let one screen supply all the examples when other areas have findings.

- Compare a control against existing shared components and at least one other consumer. Check props, interaction, focus, errors, pending and disabled states. A native control may be justified.
- Trace styling conflicts, repeated inline objects, arbitrary utilities and !important back to the winning rule or token. Check the same treatment elsewhere before recommending a shared variant.
- Trace routes, state ownership, direct I/O, dependencies and shared-to-feature coupling. Explain the result for a user action and how a change could affect another area.
- Where a trusted preview is available, compare hierarchy, density, alignment, contrast, keyboard recovery, long content, empty and failed states across narrow and wide views. Follow [browser checks](runtime.md). Record the missing preview when unavailable.
- Read the [Storybook](storybook.md) inventory, links, index and gaps separately. Counts alone cannot establish a rendered or interaction pass. A new gallery or an application change needs a separate request.

## 3. Review the survey independently

For a read-only request use isolated in-chat review. For persistent work run `status` and match the printed review ID. Resume existing packets only under their original identities. Respect prior receipts and escalation. Use real isolated engineering and design reviewers where available. The supplied review sample spans up to 32 files. Use this single application-level assignment. Do not create a second feature-specific plan, a feature folder, probes or scripts during plain init.

```sh
node "$SKILL/scripts/engine.mjs" init-review --root "$PRODUCT" --author "$AUTHOR" --engineering "$ENGINEERING" --design "$DESIGN" --json
```

Give each reviewer only their own packet and authorized raw observations. Each checks the assigned areas independently and states what they could not verify. The host actually launches reviewers. Repeat the same command to collect results. Exit 1 includes pending review. Check the state field. Follow [verification](verification.md) for evidence and handoff. Never substitute one successful example for the whole survey. Missing reviewers or a missing trusted preview keep those checks pending. Do not modify the reviewed files or claim a verified application from a snapshot.

## 4. Return an application-wide result

Lead with the version, coverage fraction, omitted areas and exact persistent report path. Summarize breadth before depth. Give cross-area examples with source locations, consequences, counterevidence and the next useful action. Include reuse, CSS, architecture, design quality and Storybook even when the answer is unknown. Show up to six diverse priorities from the full backlog. Name any materially severe issue that needs immediate attention. Separate static findings, rendered observations and independent verdicts. Conclude with a recommended next investigation and wait for the owner to choose a feature before drilling into it.
