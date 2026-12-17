---
name: dl-explore
description: Explore and compare four distinct low-fidelity interaction designs for a mapped task. Use when choosing a page structure, navigation model or workflow direction before prototyping, including requests for alternatives to an existing UI.
---

# Explore four ways to do the same work

Run `python3 .design-loop/loop.py status <id>` from the app root with the feature ID substituted. Read `.design-loop/context.md`, then `brief.md`, `map.md` and `options.md` in `.design-loop/features/<id>/`. Keep the scenario IDs and constraints fixed. Resolve any missing primary path before sketching.

## Diverge

Create A, B, C and D. Vary what organizes the task, which facts stay in view, when choices happen or how a person returns to prior work. For example, one direction might start with an object, another with a guided decision, a third with comparison and a fourth with an in-place action. Choose structures that fit the actual task. Preserve required product conventions. If the outer navigation is fixed, vary the workflow inside it.

For each direction, show the entry, main decision and result using the **same** synthetic content, exception and viewport. Include location, primary action, feedback and way back. Render comparable grayscale sketches in a standalone local comparison page under `artifacts/` when feasible. Otherwise use ordered region descriptions with explicit transitions. Keep fidelity low enough to discard any option. Link only artifacts actually produced.

## Compare

Walk the same scenarios through each direction, including the awkward case. Write the comparison in `options.md` using its headings. Include each option's organizing idea, evidence of the trade-off, who benefits and likely failure point.

| Option | First action and orientation | Information kept in view | Interruption and recovery | Constraints or cost |
| --- | --- | --- | --- | --- |

Count steps or context switches only when traceable to the sketches. Distinguish predicted usability from observations. Reject any option that violates a hard constraint and explain why. If two options differ only by styling, replace one and rerun the comparison once.

## Hand the choice to the owner

Recommend one direction with a reason tied to the brief, its main sacrifice and a condition that would favor the runner-up. Ask the owner to pick A–D or name an explicit combination. **Stop before prototyping.** A recommendation does not constitute consent.

When the owner responds, preserve their exact choice, rationale and exceptions. For a hybrid, name the base, the borrowed behavior and how conflicting transitions resolve. Follow the selection action shown by status. Never manufacture an owner decision or run an owner-only approval command.
