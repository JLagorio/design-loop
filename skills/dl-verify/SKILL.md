---
name: dl-verify
description: Run independent blind multi-role verification (product, engineering, design, accessibility, storybook) with fresh runtime/browser checks and cryptographically bound review receipts before claiming any change done.
argument-hint: "[review plan path, task ID, or build directory] [mode:return-to-caller]"
---

# Independent Blind Verification & Evidence Receipting

<SUBAGENT-STOP>
When dispatched as an independent blind reviewer (`templates/blind-reviewer-prompt.md`), evaluate ONLY the scoped subject files and acceptance cases in your `packet.json`. Never edit subject files, never read sibling reviewers' outputs, and never invoke `dl-verify`.
</SUBAGENT-STOP>

**Iron Law:** No completion claim without fresh runtime/visual evidence gathered *after* the final edit. Author self-review never closes verification.

**Outcome:** Every acceptance case (`happy`, `interruption`, `lookalike`, `concurrent`, `mobile 375px`, `keyboard`) independently reproduced, evidenced, and bound into `.design-loop/reviews/<id>.json` via `scripts/review-packet.mjs`, with gaps disclosed honestly when a check is blocked or unrun.

**Done:** All assigned blind reviewers returned `pass` receipts verified against immutable subject digests, OR `fail`/`blocked` issues surfaced cleanly with minimal reproduction steps.

## Execution Flow

| Phase | Required Read | What Only This File Supplies |
| --- | --- | --- |
| 0 · Blind Isolation & Engine Packets | [blind-packet-protocol.md](references/blind-packet-protocol.md) | SHA-256 packet creation (`engine.mjs review`), withholding author rationale, distinct reviewers |
| 1 · Role-Specific Adversarial Checks | [role-checklists.md](references/role-checklists.md) | Concrete checks for `product`, `engineering`, `design`, `accessibility`, and `storybook` |
| 2 · Browser, Axe & Condition Waiting | [visual-and-browser-harness.md](references/visual-and-browser-harness.md) | `engine.mjs browser` (`375px` & `1280px`), condition-based Playwright waits, baseline diffs |

Templates & Script: [blind-reviewer-prompt.md](templates/blind-reviewer-prompt.md) and `scripts/review-packet.mjs`.

