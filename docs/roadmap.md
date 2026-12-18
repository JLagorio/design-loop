# Release history and boundaries

| Version | What shipped | How to check it |
| --- | --- | --- |
| 0.5 | Full batch traversal, product survey, application graph, workflow traces and [incremental syntax index](incremental.md) | Put UI code in the final batch. Edit one import and check the consumer list and affected tests. |
| 0.6 | [Design system extraction](design-system.md), [visual evidence](visual.md) and [Storybook generation](story-automation.md) | Compare a local control with a shared alternative. Exercise a long label at two widths and verify the rendered state. |
| 0.7 | [Durable workflow execution](execution.md) and [independent review](reviews.md) | Interrupt a review. Check recovery can restore an assignment and still refuses to advance without a fresh result. |
| 0.8 | Local recommendations, [measured experiments and reconciliation](reconciliation.md) | Reintroduce a style and check history. Reject a faster change if it violates a declared guardrail. |
| 0.9 | [Client qualification](clients.md), [replay](replay.md), [diagnostics](doctor.md) and [rollback](rollback.md) | Reopen a checked-out application, confirm zero unchanged rewrites, then restore the complete prior state. |
| 1.0 | [Product investigation report](finish.md) and completion checks | Check a cited account, change a source and ensure a stale result cannot be presented as current. |
| 2.0 | [Adaptive product partner](../skills/design-loop/references/partner.md) and independent critique | Try init, resolve a question, compare proposals, revisit a preference, then check the forecast counts on a new workflow. |
| 2.0.1 | [One tag for brainstorming, comparison, strategy, diagnosis and planning](tagged-work.md) | Ask for a comparison and a plan without edits. Change one constraint and check which parts of the plan the assistant revisits. |
| 2.0.2 | [Full Storybook setup and recovery](storybook-setup.md) | Start with three working stories. Check the rest of the inventory, excluded states, owner decisions, and both review rounds before accepting completion. |
| 2.0.3 | [Proactive checks during UI work](peer-discovery.md) | Ask for an ordinary UI change. Check whether the agent finds another implementation, investigates styling and behavioral differences, and revises the plan when the evidence warrants it. |
| 3.0 | Unanchored Product Team subagents, shared-state messy-data trials, rationale memory (`Reuse`/`Challenge`/`Revisit`), work-shape & workflow peer detectors, craft floor and lifecycle hooks | Tag Design Loop with a half-formed product thought, run `trial` and switch layouts mid-review, record one rationale decision and verify Reuse/Challenge/Revisit via `decisions` and `hook.mjs`. |

The planned 1.1 through 1.9 work is bundled into 2.0. This includes discovery, interactive questioning, information architecture, human factors, a ranked backlog, offline trials, scoped preference transfer, adversarial review and longitudinal evaluation. The [held-out checks](longitudinal.md) and [historical replay](temporal.md) separate simulated choices from actual outcomes.

## What 2.0 covers

The supported path is local use from an installed coding client, with a primary focus on JavaScript, TypeScript, JSX, CSS and supported Storybook projects. Other stacks can provide inventory, boundaries and entry points. Inspect language gaps before relying on any absence claim. External builds, proprietary runtimes, role independence, intent and usability still need a human or host with the right access.

The [verification record](verification.md) describes the exact checks, exclusions and limits. Useful feedback includes the version, host, stack, anonymized coverage counts and one missed or misleading behavior. Leave sensitive project material out of public issues.
