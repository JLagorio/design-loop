# Durable execution and recovery

Open the same checkout in any supported host and ask Design Loop to resume a named task. A portable journal preserves the approved scope, observed revision, independent assignments, failed attempts and resulting receipts. See the [host procedure](../skills/design-loop/references/execution.md) for the complete plan example and the [review return format](reviews.md#delegate-in-the-host) for delegation.

## Command contract

Run the installed engine, substituting its absolute path for `engine.mjs`.

| Invocation | Result |
| --- | --- |
| `node engine.mjs workflow --root DIR --json` | A read-only board with one handoff per task. One damaged task does not hide the rest. |
| `node engine.mjs workflow --root DIR --task ID --json` | The current plan, journal head, event history, stage, evidence, active packets and next action. |
| `node engine.mjs workflow --root DIR --input REQUEST --json` | Validate a project-relative JSON request and preview its transition without publishing. |
| `node engine.mjs workflow --root DIR --input REQUEST --write --json` | Persist the authorized event and corresponding review artifacts. |

Use `ok` to check command progress. An accepted submission is pending review. Check `state` for completion. Re-read status after an interruption. Previewing a successful collection reports the proposed transition but leaves all receipts and the journal unchanged.

## Event sequence

Each row is one request with `version: 1`, the stable `task`, a fresh event `id`, the named `action` and, after planning, the last committed `head` in `from`. Use separate request files so an interrupted client can replay its last request exactly.

| Action | Additional fields | Result |
| --- | --- | --- |
| `plan` | `kind` of audit, fix, build or storybook, `author`, `goal`, `roles`, `files`, `cases`, optional `protect`, `create`, `dependsOn` | `planned`. Binds existing contents and the exact scope. A build requires a current approved design dependency. |
| `start` | `approval` for a change, omitted for a source audit | `executing`. The host can carry out the authorized work and tests. |
| `submit` | `subjectDigest`, `evidence` files and `reviewers` by role | `reviewing`. Blind reviewer packets exclude author notes and other responses. |
| `collect` | No additional fields | A current independent receipt advances to `reviewed`, or `complete` for an audit. A failed check requires recovery. Missing evidence stays open. |
| `verify` | A fresh set of `reviewers` by role | `verifying`. The engine binds the prior implementation receipt and replays the frozen scenarios. |
| `collect` | No additional fields | `complete` only after all current independent results pass. |
| `recover` | `reason` | An active, stale or failed review can return to execution with a fresh attempt. Two repairs are allowed before escalation. |

Sample follow-up request after the plan in the [host procedure](../skills/design-loop/references/execution.md). Replace every placeholder. The approval names the actual owner, reason, UTC decision time, task and scope hash.

```json
{
  "version": 1, "task": "retry-draft", "id": "begin", "action": "start",
  "from": "<plan head>", "approval": ".design-loop/approvals/retry-draft.json"
}
```

A submission for the same plan hashes the existing work files and planned additions. Protected references are checked separately. Use `node records.mjs snapshot src/editor.ts tests/editor.test.ts tests/retry.test.ts --root DIR` for this example.

```json
{
  "version": 1, "task": "retry-draft", "id": "check-first", "action": "submit",
  "from": "<start head>", "subjectDigest": "<work digest>",
  "evidence": [".design-loop/features/retry-draft/artifacts/first-run.txt"],
  "reviewers": {"engineering": "<engineering agent>", "design": "<design agent>"}
}
```

The engine expands each forbidden effect to its own numbered check. Omitting one negative check, reusing a reviewer as the author, or substituting an implementation reviewer for a verifier blocks collection or dispatch. Reviewers must still inspect what actually happened and whether the evidence supports each claim.

## Failure handling

- Each step under `.design-loop/workflows/<task>/` is published by renaming a fully written directory into the next sequence slot. The prior head prevents concurrent stale submissions from overwriting history. A repeated event ID with changed contents is rejected.
- An event committed just before a crash can have missing packets. Replay the same request or collect to restore missing packets. Existing conflicting files require inspection. An interruption after receipt creation can be retried by collecting from the previous head.
- A changed submitted file, evidence file, prerequisite, owner decision or receipt invalidates the handoff. Restore the approved material or recover under an unchanged plan. A failed result remains in its original dispatch. Keep evidence from each attempt separate.
- Old dispatch folders missing manifests remain visible as blocked in general status. An unrelated assignment can continue only when intact packet identities establish a different task or review kind. Ambiguous or conflicting identities still block the new review.

The journal is local. It can travel with the checkout and its referenced files, subject to the project's data policy. It neither runs repository commands nor authenticates reviewers. Hashes detect changes to recorded inputs. They do not establish completeness, defend against an actor replacing all local history or verify unstated requirements. Reviewers should check each time whether the frozen scope still covers the user's request.
