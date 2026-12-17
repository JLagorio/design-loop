# Product decisions and workflow mapping

Use the sections needed for the request. A tightly specified fix may need one acceptance check. A new workflow needs a task, a map and evidence for the trade-offs. For a read-only assessment, give the findings in the reply. For durable work, keep the brief and map together under `.design-loop/features/<id>/` or reference existing project documents. Follow [discovery](discovery.md) for scope and [verification](verification.md) for independent review.

## Frame the smallest complete job

1. Identify the actual user, the trigger, the change they need and what lets them move on. Separate the person doing the work from the requester, beneficiary and approver when those roles differ.
2. Build a short role profile from evidence. Include authority, frequency, expertise, simultaneous tasks, interruptions, device or integration limits and the most expensive mistake. Skip fictional biographies. A permission flag establishes access rules. It cannot establish how often people use them.
3. Identify the current route or workaround and the first costly point. Cite a specific surface, test, report or owner statement. Label assumptions and state what would disprove them. For a blank project, begin with the owner's account of a realistic episode.
4. Preserve stable facts in the existing product source or `.design-loop/PRODUCT.md` when authorized. Ask only about unknowns that would change the outcome, authority, cost or design. Never invent a baseline.

**Brief format.** When [trigger], [actor] needs [outcome] so [observable next step]. Include current friction and evidence, scope and non-goals, the main constraint, one outcome measure with its source, a guardrail and an unresolved risk. A proxy such as fewer transitions is a hypothesis until observed in use.

## Prioritize outcomes

When asked for priorities, compare interventions on the same basis. Separate a confirmed block or risk of loss from friction and cosmetic preference. Record who is affected, evidence for recurrence, consequence, uncertainty, effort range and prerequisite. Rank using the owner's stated objective. Avoid multiplying made-up scores.

Recommend the smallest change that resolves a complete path. Include the cost of leaving it alone, the strongest alternative, a condition that would change the order and the cheapest next check for uncertain claims. For a pilot, identify who will observe the result and when to revisit it.

## Map the domain and information architecture

- Name each changing object in the user's vocabulary. Identify its stable identity, owner, relationships, authoritative source, lifecycle, permitted transitions and invariants. Distinguish a draft from a committed change and a computed label from a stored fact.
- Trace each entry point to a destination. Identify global navigation, current scope, active object, available action, persistent location cue and way back. For nonvisual products use the caller's entry point, request context, returned identifier, status and recovery action.
- At each decision ask which facts must be comparable at once, which are useful only on demand and which controls can wait. Mark anything someone must memorize across screens. Resolve conflicting labels by linking to the canonical vocabulary.
- Include handoffs between roles and systems, delayed results, deep links and return after interruption where applicable. For each step record **actor · start state · decision and facts needed · action · visible result · durable change · recovery**.

## Specify acceptance before proposing layouts

Give scenarios stable IDs. Use realistic synthetic data. Write neutral prompts without prescribing clicks. Define an observable result and a side effect that must never occur.

| ID | Starting condition and goal | Observable acceptance |
| --- | --- | --- |
| S1 | Two similarly named drafts. Publish the older one. | Only its ID changes to published. A receipt identifies it. |
| S2 | Another task interrupts review. Leave without publishing. | Both drafts remain. Returning preserves the selected ID and prior filter. |
| S3 | A collaborator has already published the chosen draft. | The user sees the current status, can recover and cannot publish twice. |

Walk the primary path forward and the riskiest branch backward. Flag unexplained state changes or dead ends. Give the reviewer the source evidence, rules and scenario IDs. Ask which assumption would most change the recommended design. Preserve disagreements for the owner. Continue to [design](design.md) only when exploring or shaping an experience is in scope.
