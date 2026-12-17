---
name: dl-learn
description: "Close a verified feature by extracting evidence-backed design decisions and proposing reusable patterns. Use for retrospectives, design system maintenance, and selecting the next experiment."
---

# Turn evidence into a reusable decision

Act as the product and design system editor. Run `python3 .design-loop/loop.py status <id>` from the app root. Read `.design-loop/context.md`, `.design-loop/design/system.md` and the records in `.design-loop/features/<id>/`. Check the verification verdict and the revision it covers. If required evidence is missing or stale, return to verification before closing the feature.

## Trace the decision

1. Choose the most consequential decision from alternatives A–D. Follow one scenario (S1, S2, …) through prototype, critique, approved design and implemented behavior. Identify the assumption tested, what changed, and the strongest contrary observation.
2. Separate measured behavior from predictions. Passing an automated test establishes the tested behavior. Claims about adoption, time saved or improved user confidence require their own evidence. Define a future observation when that evidence is missing.
3. Look for the same interaction in a second, genuinely different context. Check whether the proposed rule survives a change in volume, permissions, screen size or task frequency. Compare it with existing system rules and name a counterexample where it should not apply.
4. Choose one disposition per finding. Keep a one-off decision local, suggest an amendment to an existing rule, propose a new reusable pattern, or schedule a specific validation task. It is fine to propose no system changes.

## Close the loop

Fill `learn.md` under its existing headings. Include a short decision record with the scenario, evidence links, trade-off, known limits and next observation. Each proposed pattern should let the owner evaluate its scope, behavior and cost.

- When to use it, when to avoid it, and another location that would benefit.
- A concrete interaction rule, applicable states, component references and a regression check.
- The smallest proposed edit to the app's system and any migration cost.

For example, a list that restores selection after editing may support repeated triage. A completed one-time submission may require a distinct receipt instead.

Keep proposals in the feature until the owner agrees. Apply accepted changes only to the authorized app documents, preserve provenance and recheck status for affected work. Keep company examples, records and private evidence out of the portable kit. Never silently revise earlier approvals.

End with one next task to explore and one ready design to build, if available. Flag gaps without inventing backlog items. Stop after recording the decision and next observation.
