---
name: dl-build
description: Execute approved implementation plans with isolated implementer subagents, compaction-proof ledgers, per-task craft and spec reviews, and bounded fix/experiment loops without stalling between tasks.
argument-hint: "[plan path or approved one-pass statement] [mode:return-to-caller]"
---

# Subagent-Driven Execution & Bounded Build Loop

<SUBAGENT-STOP>
If dispatched as an implementer or per-task reviewer (`templates/implementer-prompt.md` or `templates/task-reviewer-prompt.md`), execute ONLY your assigned task and return your structured report. Never invoke `dl-build`.
</SUBAGENT-STOP>

**Core Principle:** Fresh implementer per independent slice + per-task craft & spec review + compaction-proof ledger = reliable delivery across long sessions.

**Rulings, Not Stalls:** Do not pause between tasks asking *"Should I continue?"*. When minor plan ambiguities arise inside the approved design, make a reversible ruling, log `Ruling: <what> — <why> — <cost if wrong>` via `scripts/dl-workspace.mjs`, and proceed. Only stop on: (1) destructive irreversible actions outside scope, (2) security/permission boundaries, (3) external publish/push requests, or (4) a plan premise proven broken after 2 repair attempts.

```dot
digraph per_task_loop {
    rankdir=TB;
    "Init workspace ledger (dl-workspace.mjs)" -> "Dispatch implementer (templates/implementer-prompt.md)";
    "Dispatch implementer (templates/implementer-prompt.md)" -> "Implementer status?";
    "Implementer status?" -> "Answer context question" [label="NEEDS_CONTEXT"];
    "Answer context question" -> "Dispatch implementer (templates/implementer-prompt.md)";
    "Implementer status?" -> "Dispatch task reviewer (templates/task-reviewer-prompt.md)" [label="DONE / CONCERNS"];
    "Implementer status?" -> "2-attempt fix or escalate (fix-and-experiment-loop.md)" [label="BLOCKED"];
    "Dispatch task reviewer (templates/task-reviewer-prompt.md)" -> "Spec & Craft Floor pass?";
    "Spec & Craft Floor pass?" -> "Log completion & next task" [label="yes"];
    "Spec & Craft Floor pass?" -> "Targeted repair (max 2 attempts)" [label="no"];
    "Targeted repair (max 2 attempts)" -> "Dispatch task reviewer (templates/task-reviewer-prompt.md)";
    "Log completion & next task" -> "Hand off to dl-verify";
}
```

## Execution Flow

| Phase | Required Read | What Only This File Supplies |
| --- | --- | --- |
| 0 · Ledger & Resumption | [resuming-and-ledger.md](references/resuming-and-ledger.md) | Compaction-proof `.design-loop/workspaces/<slug>/progress.md` protocol & `git log` recovery |
| 1 · Repair & Experiment Cap | [fix-and-experiment-loop.md](references/fix-and-experiment-loop.md) | 2-attempt bug repair limit + fixed-budget `results.tsv` optimization loop |
| 2 · Anti-Rationalization | [bulletproofing.md](references/bulletproofing.md) | Thought-vs-reality counters for skipped tests, dropped filters, and craft shortcuts |

Templates & Script: [implementer-prompt.md](templates/implementer-prompt.md), [task-reviewer-prompt.md](templates/task-reviewer-prompt.md), `scripts/dl-workspace.mjs`.

