# Proactive checks during ordinary UI work

An owner can ask “Help me plan a better way of linking records in the detail panel” or “Fix cancel in the assignee picker.” They should not have to ask for a design-system audit first. The host investigates the task, looks for related implementations, and uses any relevant differences to improve the work. One consequential choice goes back to the owner at a time.

## What changed in the preview

The [installed guide](../skills/design-loop/references/peers.md) now loads during planning, discovery, implementation, and Storybook work. The host starts independent searches when permitted. One checks comparable implementations and possible reuse. The other tries to break the proposal in a real state or interaction. The host revisits the plan and acceptance tests when the evidence changes, then rechecks after related changes. A time budget or explicit scope limit still applies.

The underlying command runs locally and reads the selected checkout. It does not install packages, run app code, or require init. For a diagnostic, set SKILL to the installed skill and PRODUCT to the approved root. Use an existing production path relative to PRODUCT.

```sh
node "$SKILL/scripts/engine.mjs" peers --target src/ui/Editor.tsx --root "$PRODUCT"
node "$SKILL/scripts/engine.mjs" peers --target src/ui/Editor.tsx --root "$PRODUCT" --json
```

- The command compares picker interactions, native control styles, CSS, and known shared control candidates. It can find a peer in a feature with no import relationship to the target. It names the observed signals, exact sites, a distinguishing check and a reason the implementations might need to differ.
- The compact output samples different files first. JSON includes all reported sites, direct callers, tests of relevant files, cross-package edges to inspect separately, the source digest and limitations. A successful scan never establishes that a refactor is appropriate.
- Static matching covers supported JS, JSX, TSX and CSS. It is strongest with explicit roles, nearby event handlers, static utility classes and plain CSS. Aliases, dynamic components, generated styles, CSS-in-JS, opaque event handlers, portals and unsupported frameworks need manual investigation. Matches are limited to the selected source's package. Check a design system in another package directly when authorized.
- The host must verify the consequence with actual sources and tests. For styling, check computed values by state and theme when a browser run is authorized. For controls, exercise focus, failure, recovery and the actual result of a selection. Document evidence for deliberate exceptions. Leave adjacent edits out of scope unless requested.

## Process references

We examined [Superpowers planning](https://github.com/obra/superpowers/blob/522986dabe61efd8bee711a6ffe30df679cf6195/skills/writing-plans/SKILL.md) for how it converts missing failure modes into tests and [its implementation review cycle](https://github.com/obra/superpowers/blob/522986dabe61efd8bee711a6ffe30df679cf6195/skills/subagent-driven-development/references/fix-loop.md) for scoped rechecks. [Compound Engineering](https://github.com/EveryInc/compound-engineering-plugin/blob/febc3805e2daaaf00bc994b21528555fbeef3c38/skills/ce-work/references/implementation-loop.md) rechecks duplication after related changes. These patterns informed the new investigation step. The plugin leaves control of agent dispatch with the host.

## Try to disprove it

Use a fresh session on the same source revision for each version. Keep tool permissions equal. Give an ordinary planning request that names neither a peer nor a failure. Before grading, independently locate an equivalent, a deliberate difference and a test that distinguishes them. Check whether the answer preserved the original job, discovered the adjacent issue without a hint, cited the right source, and changed a concrete step or check. Penalize wrong merges, loss of a valid baseline finding, invented behavior and unauthorized edits. A longer response or more agent calls earn no credit.

Two paired planning probes used a disposable Cerebro export at `a4db2b2` during development. Each version received the same prompt in a fresh isolated context. The probes were read-only, with independent investigation outside each session. The first pair concerned record linking. Both found filename collisions. The preview additionally connected untouched Enter to a possible replacement and contrasted the action with Whiteboard. The second pair concerned creating views on narrow screens. Both noticed the disappearing trigger. The preview distinguished creating a view from linking an existing one in record tabs. Those are different actions despite nearly identical controls. The second answer did not report the four-button styling group. A targeted follow-up inspected it separately.

The observed differences are qualitative examples from one application. These probes do not estimate reliability, prove learning over time, or establish that every host will follow the guide. Separate component and browser checks confirm specific findings. The static matcher by itself does not measure rendered contrast.
