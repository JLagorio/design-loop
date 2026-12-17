# Parallel independent reviews

Ask Design Loop to coordinate the review in your current project.

> Check retry after a failed save. Have separate product and engineering reviewers reproduce the interruption and the recovery in parallel. Preserve their evidence in the project. Tell me which cases passed and what remains untested.

The host agent scopes the task, prepares packets, delegates to isolated reviewers and collects their results. The same helper works across clients. It uses local files and never launches a model, changes product code or grants approval. For a read-only audit, keep the review in the conversation and follow the [manual verification procedure](../skills/design-loop/references/verification.md).

## Prepare the assignments

The following steps are for the coordinating agent. Set `SKILL` to the installed directory containing `SKILL.md` and `PRODUCT` to the canonical application root. Store a plan at `.design-loop/review-plan.json` or use `--input` with another project-relative path. Adapt the [sample plan](../packages/reviews/fixtures/retry.json) to the actual work.

```json
{
  "version": 1,
  "id": "retry-audit-r1",
  "task": "retry",
  "kind": "audit",
  "author": "author-a",
  "goal": "Check whether retrying a failed save preserves the draft.",
  "files": ["app/editor.ts", "test/retry.json"],
  "cases": [
    {"id": "S1", "expected": "The draft survives the first failed save."},
    {"id": "S2", "expected": "Retry saves the original draft once."}
  ],
  "roles": ["product", "engineering"],
  "reviewers": {"product": "observer-b", "engineering": "observer-c"},
  "attempt": 0,
  "dependsOn": []
}
```

- Replace sample identities with distinct, real reviewer or agent identifiers. Each role gets one participant independent of the author and other reviewers. Where a client allocates IDs on launch, start empty isolated sessions first and retain those IDs.
- Use a stable task ID and a fresh review ID for each revision. Both use lowercase letters, digits and hyphens with an initial letter. Include all relevant working files, fixtures, setup instructions and agreed references. Keep private data, author conclusions and previous reviews outside this list.
- Select roles according to risk. Every role checks every listed case. Use separate plans for unrelated scopes. Pick a [review kind and prerequisites](../skills/design-loop/references/verification.md#persistent-receipts) appropriate to this work. Put direct prerequisite IDs in `dependsOn`. The coordinator checks their gates and binds their review and required decision files automatically.

| Role | Independent check |
| --- | --- |
| `product` | User intent, interruption, recovery and consequences |
| `engineering` | Implementation, failure handling and regression |
| `design` | Visual hierarchy, layout, feedback and representative sizes |
| `accessibility` | Keyboard path, focus, announcements, labels and zoom |
| `storybook` | Fresh build, index, canvas, interactions and consumer parity under the [gallery protocol](../skills/design-loop/references/storybook.md) |

For `verify`, copy every case ID and the exact expected outcome from **each** same-task `fix`, `build` or `storybook` receipt in `dependsOn`. Every role must cover that complete set. Reordering and adding cases is fine. Replacing “Retry saves the original draft once” with “The button appears” blocks dispatch even if the case ID stays unchanged. If the product owner changes the intended outcome, record that agreement and review the revised implementation under a fresh ID before verifying it. The same rule applies when reading existing receipts. Older receipts stay on disk and incomplete verification appears as `paused`.

Preview the plan and inspect the returned assignments. When project writes are authorized, persist the packets.

```sh
node "$SKILL/scripts/engine.mjs" review --root "$PRODUCT" --json
node "$SKILL/scripts/engine.mjs" review --root "$PRODUCT" --write --json
```

The expected initial state is `pending`. The command exits 1 for any unverified state, including a successfully prepared packet. Read the JSON even on exit 1. The helper hashes exact file bytes, including uncommitted edits. It records the assignment revision in `.design-loop/dispatch/<id>/manifest.json` and creates `<role>/packet.json` beneath that directory. Repeating the command leaves identical outputs untouched. A changed revision requires a new ID.

## Delegate in the host

1. Use the client's native parallel agent facility when available. Start one fresh context per required role, without conversation history or the author's proposed outcome. Otherwise, use separate human reviewers or isolated sessions. If independence is unavailable, leave the review pending.
2. Send only that role's packet, the return format below, permitted environment details and access to the scoped material. Never send the whole report, plan or another participant's work. Restrict each reviewer to its own evidence and result directory for writes. Use disposable isolated workspaces for permitted builds.
3. Each participant checks the packet's `subject.files` before and after reproduction. Run the installed snapshot helper with those exact paths. The digest must match `subject.digest`. If it changes, stop and request a new review. Derive expectations from the requirements and attempt to disprove the claim.
4. Ask each reviewer to record actual steps, environment, limitations and observations, with sanitized evidence under their packet's `evidenceDir`. For an unavailable test, record the blocker in that directory. Create a separate evidence snapshot using the exact retained paths. Keep the host's reviewer attribution with each handoff.

For the example product reviewer the two snapshot commands would be

```sh
node "$SKILL/scripts/records.mjs" snapshot app/editor.ts test/retry.json --root "$PRODUCT"
node "$SKILL/scripts/records.mjs" snapshot .design-loop/dispatch/retry-audit-r1/product/evidence/run.txt --root "$PRODUCT"
```

Each reviewer supplies one result at their packet's `resultPath`. Replace every placeholder using that reviewer's observations and snapshots. If a reviewer returns files through the host, preserve their bytes and attribution without completing any missing fields on their behalf.

```json
{
  "id": "retry-audit-r1",
  "role": "product",
  "reviewer": "observer-b",
  "revision": "<packet revision>",
  "subjectDigest": "<rechecked working file digest>",
  "at": "<UTC timestamp ending in Z>",
  "method": "<actual environment and reproduction steps>",
  "checks": [
    {
      "case": "S1",
      "observed": "<actual observation>",
      "evidence": ".design-loop/dispatch/retry-audit-r1/product/evidence/run.txt",
      "result": "<pass, fail or blocked>"
    },
    {
      "case": "S2",
      "observed": "<actual observation>",
      "evidence": ".design-loop/dispatch/retry-audit-r1/product/evidence/run.txt",
      "result": "<pass, fail or blocked>"
    }
  ],
  "evidence": {
    "files": [".design-loop/dispatch/retry-audit-r1/product/evidence/run.txt"],
    "digest": "<evidence snapshot digest>"
  },
  "verdict": "<overall verdict>"
}
```

The verdict must be explicit. Any blocked case makes it `blocked`. Otherwise any failure makes it `fail`. Only a complete set of passing cases supports `pass`.

## Collect and decide

Repeat the same review command with the same input. Inspect `assignments`, `issues` and `written`. Retain failures and disagreements even when other roles pass.

| State | Coordinator action |
| --- | --- |
| `pending` | Await the missing results. Packet generation alone proves nothing. |
| `blocked` | Resolve assignment, evidence, scope or prerequisite problems before proceeding. |
| `rework` | Preserve the failure. Repair one cause and repeat the original, primary and adjacent cases with a new ID. |
| `escalated` | Stop automatic repair and present the smallest reproduction and unresolved decision. |
| `verified` | All participants supplied passing, internally consistent results. Inspect the evidence and check the applicable owner gate. |

The first review uses `attempt: 0`. Each repair needs a fresh review ID and the next attempt number. The local budget follows the pair of `task` and `kind` across file edits, renamed cases and new review IDs. Use one stable task per issue. A failed second repair (attempt 2) escalates and ends automatic retries. For a genuinely different issue, start a different task.

With `--write`, the coordinator records a failure in `.design-loop/dispatch/<id>/failure.json` once it accepts a failing result without a blocker. Preserve the dispatch directory across sessions. Changing a result to pass after a recorded failure cannot reopen the same review. Earlier v0.3 assignments without attempt metadata count as attempt 0 unless a failure record supplies the count.

Run `node "$SKILL/scripts/records.mjs" status --root "$PRODUCT"` to resume. The `dispatch` list covers pending, blocked, rework and escalated assignments without passing receipts. A complete set of passing results remains pending until the coordinator validates and writes its receipt. The `reviews` list covers current and paused receipts. A later successful ID leaves earlier failed attempts visible as history. The reader examines every unresolved dispatch. A missing manifest remains blocked in status. An intact set of packet identities can establish that a damaged historical dispatch belongs to another task or review kind. See [recovery](execution.md#failure-handling).

Only `verified` returns `ok: true`. With `--write`, a verified run adds a [compatible review receipt](../skills/design-loop/references/verification.md#persistent-receipts) at `.design-loop/reviews/<id>.json`. It binds the work, direct prerequisites, original result files and evidence. Use `records.mjs check ID` for the review and `records.mjs gate ID` for downstream use. An owner decision for options, design, a lesson or a transfer remains a separate explicit step.

For a lesson proposed by `learn --write`, use its generated ID as the review ID and set `kind` to `lesson`. Include both `.design-loop/knowledge/<id>.json` and the batch named in `provenance.input` in `files`. Copy `provenance.reviews` into `dependsOn` so changing any original source or replay invalidates the proposal. Test a second use and a counterexample. Wait for explicit owner adoption before recall.

The coordinator checks local consistency. The host must verify identity, isolation, complete file selection and the substance of the evidence. A second name in JSON cannot prove that a second reviewer participated. A gallery receipt alone cannot establish that the product workflow works.
