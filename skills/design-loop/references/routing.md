# Choosing a procedure

| Request | Action |
| --- | --- |
| workflow, recover | Read the [execution procedure](execution.md). Resume the verified task head and retain the original scope, forbidden outcomes, independent assignments and evidence through recovery. |
| init, onboard | [Run init](initialize.md), source-check every production area, synthesize the product and arrange independent cross-area review. Stop before feature work. |
| survey | Run the read-only survey check from [initialization](initialize.md). Report area states, remaining work and missing runtime evidence. |
| discover, refresh | [Discover](discovery.md) the product. Refresh requested claims against current sources. Present a concise product map, current design conventions, up to three opportunities and a recommended first slice. Preserve owner notes. Establish one verified baseline before expanding. |
| audit, assess, drift | [Investigate](discovery.md) in read-only mode. Use [product](product.md) and [design](design.md) checks on the requested scope. Rank evidence and uncertainty. Offer a testable next change. |
| product, domain, requirements, prioritize, architecture, journey, workflow | Follow [product decisions](product.md). Map user intent to observable results, including interruption and adverse cases. |
| explore, prototype, critique, design, design-system, interaction, accessibility, polish, extract, handoff | Apply [design](design.md). For a material new workflow, develop A–D, obtain an independent comparison, then stop for a choice. Test the selected prototype, refine the reference and stop for design approval. For an isolated critique, produce findings only. |
| storybook audit, build, verify, maintain | Follow [Storybook](storybook.md) to inspect or develop the product's actual gallery. With no verb, start with audit. Keep component verification and application verification separate. |
| plan, build, deliver, verify, visual-review, regression | Use [delivery](delivery.md). Recheck relevant approvals. Implement only authorized changes, then require fresh independent evidence. A verification-only request leaves implementation untouched. |
| learn, reconcile, promote | Use [learning](learning.md) to test a procedure, reconsider stale guidance or prepare a sanitized proposal. Never automatically export it. |
| status, resume, board | Use [continuity](continuity.md). For resume, act on the next authorized step. For status or board, present the current state without advancing it. |

If an explicit name is ambiguous, use the rest of the request. If a user asks only for help, show init, audit, explore, storybook, build, verify, learn and resume with a concrete example. For a small fix with specified behavior, skip unrelated exploration. Never use this shortcut for a change in authority, workflow or consequences.

## Close the loop

- Check the actual artifact, workflow or change with a **different reviewer**. Dispatch separate isolated subagents in parallel for independent product, engineering, design, accessibility or Storybook checks as the work warrants. If unavailable, use another person or session with no authorship. Give them the task, constraints, references and raw observations. Withhold the proposed conclusion. Self-review is useful but cannot close an independent check.
- Reproduce failures, revise one cause and repeat the failed case, main path and an adjacent case. Limit to two unsuccessful repair attempts per issue. Report blockers honestly. Preserve previous evidence. Do not imply working software from static evidence.
- Accept explicit owner choices and approvals in the conversation. Record the approved revision and reason when persistent work is authorized. Do not invent approval or treat a selection as permission to deploy. A changed reference invalidates dependent decisions.
- After a correction, surprising outcome or repeatable success, run the learning procedure on the smallest candidate. For read-only requests simply describe it. For durable work save a proposal if justified. An unverified proposal cannot guide future work.
- End with the result, scope inspected, evidence, what remains unverified, and the next decision if one is due. Never label unfinished or self-checked work independently verified.
