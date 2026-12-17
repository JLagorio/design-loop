# What informed this release

These are public references for the approach. Design Loop neither installs these projects nor calls their services.

| Source | What we took from it | How to test the result |
| --- | --- | --- |
| [Hermes Agent](https://github.com/NousResearch/hermes-agent) and [its skill lifecycle](https://hermesagent.com/docs/user-guide/features/skills) | Distill a successful procedure, retrieve it only when relevant, and revise it after corrections. Keep project-specific learning in the product. | Save a candidate, independently test it, adopt it, then confirm it is recalled for a matching task in a new session. |
| [Autoresearch](https://github.com/karpathy/autoresearch) | Hold the comparison conditions constant, change one thing and keep only improvements that survive evaluation. | Compare interrupted tasks before and after a change. Include an adverse case and a guardrail. Reject a fix that only moves the failure. |
| [Compound Engineering](https://github.com/EveryInc/compound-engineering-plugin) | Close a task by saving what the next planning pass should use. | Ask the next reviewer which decision changed their plan. Change a bound source and make sure the stale proposal is excluded. |
| [Impeccable](https://github.com/pbakaus/impeccable) | Discover product and visual context once, then revisit it as the product evolves. | Reinitialize an unchanged app and check that canonical documentation remains intact. |
| [Superpowers](https://github.com/obra/superpowers) | Keep task-specific methods portable across clients and review the design before implementation. | Discover a single entry point in each host. Exercise a read-only critique and a separate implementation request. |

## What counts as improvement

For a queue editor, measure the number of interrupted reviews that return to the correct item with the original filter. Track mistaken edits as a guardrail. Repeat the same tasks using two similar records and a case where one record becomes inaccessible. If filter restoration works but discloses a withdrawn record, the proposal fails. Rework the rule and revisit the failed case before considering adoption.

Any reuse across products requires an explicit request, sanitized proposal, independent review and separate permission to share. The destination must test the rule again. No model weights, shared prompts, installed skills or external knowledge stores are modified by this process.
