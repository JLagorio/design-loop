# Blind Review Packet Protocol & Anti-Bias Isolation

If reviewers know what the author hoped would work—or inspect sibling reviewers' passes—independent review turns into rubber-stamping. Design Loop enforces cryptographic separation between author, blind packets, and final receipts.

## 1. Preparing Clean Review Packets (`review-packet.mjs`)

1. Write a clean review plan JSON naming distinct identities for `author` and at least **two distinct roles** from `product`, `engineering`, `design`, `accessibility`, and `storybook`.
2. Omit private rationales, draft apologies, or hints about the expected answer.
3. Dispatch packets cleanly:

```sh
node "$SKILL_DIR/scripts/review-packet.mjs" --root "$PRODUCT" --input ".design-loop/review-plan.json" --write
```

`engine.mjs review` freezes an exact SHA-256 `subject.digest` across all scoped work files and writes isolated `packet.json` descriptors under `.design-loop/dispatch/<id>/<role>/`.

## 2. Launching Blind Reviewers in Parallel

Dispatch one fresh isolated subagent per packet using [templates/blind-reviewer-prompt.md](../templates/blind-reviewer-prompt.md):
- Pass **only** that role's `packetPath`, `resultPath`, `evidenceDir`, and the command/build instructions to execute.
- **Never** forward the author's PR description, walkthrough summary, or another role's verdict inside the prompt.
- Require each reviewer to write sanitized observed evidence artifacts under their own `evidenceDir` and exact `result.json`.

## 3. Collecting Receipts & Repair Cap

Once reviewers return, run `review-packet.mjs --write` again to validate digests and emit `.design-loop/reviews/<id>.json`.
- If any check returns `fail` or `blocked`: preserve evidence, fix root cause (max **2** repair attempts per task), and create a fresh revision review ID (`attempt: 1`, etc.) rather than mutating old receipts.
- Under single-context environments where independent reviewer sessions are unavailable, state `Independent verification: pending (single-context check only)` rather than forging separate reviewer names.

## 4. Minimal Valid `result.json` Written by Each Blind Reviewer

```json
{
  "id": "split-review-r1",
  "reviewer": "independent-qa-b",
  "revision": "<copied from packet.revision>",
  "subjectDigest": "<copied from packet.subject.digest>",
  "role": "product",
  "at": "2026-12-18T00:00:00Z",
  "method": "Executed messy 20th-review sequence with Escape close at #6 and missing upload",
  "verdict": "pass",
  "evidence": { "files": [".design-loop/dispatch/split-review-r1/product/evidence/walkthrough.txt"], "digest": "<sha256>" },
  "checks": [
    { "case": "S1", "result": "pass", "observed": "Filter retained for #7 after Escape close", "evidence": ".design-loop/dispatch/split-review-r1/product/evidence/walkthrough.txt" }
  ]
}
```
