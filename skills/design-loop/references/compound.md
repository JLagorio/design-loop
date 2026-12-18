# Compounding Decisions — Make the Next Conversation Start Further Ahead

Run this step after independent verification completes on significant design, workflow, or product decisions so future sessions and parallel agents inherit why choices were made without heavy ceremonies.

## 1. Counterfactual Durability Check

Ask before recording anything:
> *"If a fresh teammate opens a clean session on this repo next week and misses only this fact, would they pick the wrong interaction or break an unseen workflow?"*

Skip recording trivial CSS tweaks, one-off bug typos already locked by unit tests, or unverified speculation.

## 2. Three-Rung Graduation Ladder (Prefer Code Over Prose)

Move durable knowledge up this ladder rather than dumping everything into text notes:

1. **Code & Types First**: Consolidate duplicated pickers (`teammate-picker-drift`), extract shared filter/state hooks, or tighten TypeScript unions so wrong states cannot compile.
2. **Executable Tests & Storybook Plays**: Add a focused regression test (e.g., item 6 -> close panel -> item 7 filter retention; interrupted draft survival) or CSF3 `play` assertion so drift fails CI automatically.
3. **Rationale-First Decision Memory (`.design-loop/decisions/<id>.md`)**: Record only what code and tests cannot tell on their own—*why* one work shape or mechanism beat alternatives, *who* pays the cost, and *when* a future session should **Reuse**, **Challenge**, or **Revisit**.

## 3. Record & Supersede Cleanly

Write a compact decision input JSON and store it via the engine (transfers on **1 decision**—no 2-workflow wait):

```sh
node "$SKILL/scripts/engine.mjs" decisions --input decision.json --write --root "$PRODUCT"
```

Include these fields so `hook.mjs session-start` and `decisions --query ...` classify accurately:
- `id`: Stable kebab-case identifier (e.g. `assessment-split-view`)
- `title` & `choice`: What we chose in plain language
- `why`: Rationale grounded in workday frequency, error mode, and work shape
- `actors`: Affected roles/surfaces (e.g. `["Assessment Lead (column)", "Backup Specialist (row)"]`)
- `assumptions`: Concrete operational assumptions (e.g. `["Single reviewer handles item at a time"]`)
- `applies_when`: Structural tags / query terms for recall
- `challenge_when`: When a future shift should trigger **Challenge** (e.g. `"Multiple collaborators sign off concurrently"`)
- `revisit_when`: When code changes should trigger **Revisit**
- `supersedes`: Any older decision IDs replaced by this choice (automatically retired cleanly)
- `evidence`: Relative `file:line` citations hashed automatically against line drift

