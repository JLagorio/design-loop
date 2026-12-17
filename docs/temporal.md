# Checking decisions against later releases

Run `npm run evaluate:temporal` after `npm ci`. The [fixtures](../evaluations/temporal/) travel only with the maintainer tests. They are never read by the installed plugin. The tests run without fetching the reference application.

## Method

A training agent saw only an earlier source export and the event types. It inferred repeated preferences from documentation and tests, including distinct project-relative citations. A separate agent used later changes to write neutral questions and describe the solutions that shipped. A designer with no access to those solutions, training history or ranking logic proposed four credible alternatives for each task. A judge saw the alternatives and actual changes, without model forecasts or training history, and identified the closest alternative before scoring. They are separate AI agents, not a panel of human research participants.

We checked all 25 cited lines in each training snapshot. Each set of decisions was replayed in memory **as if** its inferences had been confirmed. The live plugin requires explicit owner decisions. No inferred approval was written into a product. The replay compares the same alternatives with and without the earlier history. It scores agreement with a judge's closest match. This is an imperfect proxy for product judgment. Shipped choices may be suboptimal, labels may be ambiguous, and the designer's options and trait annotations can exclude the real solution. All cases come from the same application and some concern related tasks.

## August to September

Eight earlier decisions come from `e067ce06076929b5e2826422e97a26a4db004549` (August 27). They concern confirmation before destructive changes, clear failed reads, keyboard dismissal and access to row controls. The later choices were drawn from the subsequent release including `afd653d7012f7a88d47630749f8d1e1db4c93708` (September 30). Dates refer to repository history.

| Six-case set | Without history | First blind replay | After correction |
| --- | --- | --- | --- |
| H1–H6 | 2 | 1 | 3 |
| F1–F6 | 3 | 2 | 3 |

The first replay changed two previously correct choices for window layout and citations in the wrong direction. A generic context condition carried keyboard conventions too far. The revised rule checks that the new workflow actually needs the preferred trait. A protected safeguard needs an explicit corresponding condition to transfer. The discrepancy review moved toward the later solution and the two regressions disappeared.

The second designer worked on six additional cases. Clarity during a failed read incorrectly influenced how to retry an assistant action. The revised engine holds unmeasured cross-workflow feedback when the current leading option has no declared trade-off on that trait. This restored the previous match. Both sets are now regression tests. Their improved reruns are **not** independent evidence of improvement.

## Final held-out period, July to August

We froze the ranking logic before collecting a different period. A new set of four agents followed the same blind procedure, using ten earlier decisions from `84f86e2f204308b40bcb795c3feca6333119f59b` (July 31) and eight later tasks from `e067ce06076929b5e2826422e97a26a4db004549` (August 27). There is no task-specific code or lookup in the engine. The August snapshot is shared across studies, so this is a different set of tasks within the same application.

**The result was 2/8 without history and 2/8 with history.** Both matched passage editing and record attachments. The preferred diagram editing approach changed but neither option was the judge's closest match. The other five misses stayed unchanged. This provides no demonstrated improvement in matching a later release. The final replay prints misses and abstentions and checks order independence. It does not require a positive result.

The [controlled experiment](longitudinal.md) shows that explicit preferences can change future recommendations appropriately under specified conditions. Transferring conventions inferred from source to an unfamiliar product task is a different challenge. Treat suggestions as hypotheses and keep human review in the loop.

## Measuring actual outcomes

For prospective use follow the [forecast procedure](../skills/design-loop/references/partner.md#compare-and-learn). Freeze the choice before owner feedback. Check the report's first valid selection per previously unseen workflow and inspect excluded or unanswered cases. Do not pool task completion time, preference agreement and safety. Test proposed changes against the existing experience, preserving failures and recording relevant guardrails.
