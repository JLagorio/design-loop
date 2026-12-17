# Local learning and measured experiments

Open `.design-loop/learning/recommendations.json` after a persistent init. Every refresh evaluates local source observations, independent receipts, the default correction batch and stored lessons. A suggestion can justify an experiment. It grants no permission to edit the application, install dependencies, transfer guidance or adopt a rule.

Ask the agent to “reconcile what we’ve learned, show recurring patterns, and suggest one experiment that could disprove the leading recommendation.” For a manual check, set `SKILL` to the installed skill directory and `PRODUCT` to the selected application root.

```sh
node "$SKILL/scripts/engine.mjs" reconcile --root "$PRODUCT" --json
```

The report is live. A changed application or damaged managed view requires another init. Changing a review, decision or correction can change this report without changing the product. Only persistent init refreshes the managed file. Use `--input FILE` for a particular product-relative correction batch.

## Interpret the signals

| Field | Meaning |
| --- | --- |
| `patterns` | One suggestion per production rule. Each retains counts, source locations by area, a concrete original check, a transfer site when available, and an adverse test. |
| `transitions` | Changes since the last comparable baseline, including vanished rules. A positive net means more observations. Unknown coverage or engine changes withhold the net. |
| `observedAgain` | The same category, rule, file and line were present on consecutive comparable scans, but coverage could not establish the underlying behavior. Repeatedly opening the same revision adds no support. |
| `reviewedSubjects` | Current independent receipts whose subjects include affected files. The reviewer might have checked a different behavior. |
| `dispatch` | Outstanding assignments by state, including blocked checks. These cannot confirm a recommendation. |
| `corrections` | Distinct reviewed task counts, disagreements, experiment results and procedure readiness. The managed view omits correction and review prose. |
| `knowledge` | Procedures awaiting review or decision, active rules, conflicting instructions, stale evidence, invalid entries and retirements. |

Cross-file frequency, historical recurrence and independently reproduced corrections are different signals. The report recommends experiments from the first two. A procedure needs the third. For source-linked corrections, use the exact rule name as the observation topic and the area ID as scope. Include the affected source in the independent task review. The default batch is `.design-loop/learning/observations.json`. Keep accepted batches immutable. An unrelated custom topic remains eligible for a separate trial.

## Record a measured comparison

Use the [learning batch](learning-engine.md) observation fields, two independent source tasks and a procedure with an explicit exception. Use `version: 2` at the **batch** level. The host supplies the trial fields from the [queue example](../packages/learning/fixtures/queue.json) with the following changes.

1. Set `control` and `variant` to two distinct product-relative files. Freeze the actual procedures or build manifests, including the artifact hashes and the single changed behavior. Include both files, every fixture and the batch in the independent trial review's subject.
2. Choose a `metric` of `actions`, `duration-ms` or `wrong-outcomes` and `direction` of `lower`. Count a keyboard chord as one action if both arms use that convention. Duration is elapsed time from the first event to the last. Wrong outcomes count mismatched intermediate outcomes and an incorrect final outcome.
3. Supply cases containing only `id`, `kind`, `fixture` and `evidence`. Use one or more cases each of `original`, `transfer` and `adverse`. Give every scenario a distinct ID and a dedicated event log. An example case follows.

```json
{"id":"dismiss","kind":"original","fixture":"checks/dismiss.json","evidence":".design-loop/dispatch/replay-focus/product/evidence/dismiss.json"}
```

A fixture inside the reviewed subject freezes the starting condition and expected outcome. Use short identifiers beginning with a lowercase letter and containing lowercase letters, digits and hyphens. Describe the actual reset procedure and intended effects in the reviewed materials.

```json
{"version":1,"scenario":"dismiss-origin","width":375,"reset":"filtered-list","expected":"origin","forbidden":["unexpected-save"]}
```

A separate reviewer must collect both event streams, using the same fixture and environment. Each case's check must cite that event log. Hash exact file bytes with SHA-256 and encode the digest as lowercase hexadecimal. The abbreviated labels below stand for real digests. Never invent a trace, hand-enter a score, or record typed content, customer data or a screenshot in the event stream.

```json
{
  "version":1,
  "case":"dismiss",
  "fixtureSha256":"SHA256_OF_FIXTURE",
  "control":{
    "sha256":"SHA256_OF_CONTROL",
    "width":375,
    "reset":"filtered-list",
    "events":[
      {"kind":"start","at":0},
      {"kind":"action","at":40,"id":"dismiss"},
      {"kind":"outcome","at":60,"id":"heading"},
      {"kind":"action","at":90,"id":"tab"},
      {"kind":"finish","at":120,"id":"origin"}
    ]
  },
  "variant":{
    "sha256":"SHA256_OF_VARIANT",
    "width":375,
    "reset":"filtered-list",
    "events":[
      {"kind":"start","at":0},
      {"kind":"action","at":40,"id":"dismiss"},
      {"kind":"finish","at":60,"id":"origin"}
    ]
  }
}
```

Use nondecreasing integer milliseconds. Each stream needs a start, at least one user action and a finish. Include each relevant intermediate effect or outcome as an event with `kind` of `effect` or `outcome`. A forbidden ID anywhere after start or the wrong final outcome fails the guardrail. In the example, two actions become one and both finish at the origin. A forbidden save before the final focus event would reject the change despite the faster recovery.

## Review and decide

Run `reconcile` without writes first. A ready experiment must improve an original case, preserve every final guardrail, show no worsening case and have independent, current evidence. The engine re-hashes the batch, reviews, subjects and event logs. It cannot authenticate identities or prove capture completeness. Inspect omitted events, reset fidelity and any claimed benefit manually.

```sh
node "$SKILL/scripts/engine.mjs" reconcile --root "$PRODUCT" --input .design-loop/learning/trial-02.json --write --json
```

With permission to save a draft, this creates only new eligible procedure files under `.design-loop/knowledge/`. Each plan includes the batch, original case IDs, paired artifact paths and prerequisite review IDs. Assign a fresh reviewer through the [review coordinator](reviews.md). Present the evidence for an explicit owner decision and record `adopt` only for the exact reviewed revision. Measured lessons require an owner distinct from the lesson author and reviewers. Check `recall` in a fresh session. Do not copy procedures into another project.

The legacy `learn` command still supports version 1 reviewed judgments, labeled `reviewer-judgment`. These values are self-reported. `reconcile --write` requires version 2 measured input. In either case the agent must preserve evidence, respect withdrawals and resolve contradictions before reuse. No command signs a review or decision on the owner's behalf.
