---
name: dl-design
description: "Turn a tested prototype into a high-fidelity design and implementation contract. Use to reconcile Claude Design output, define interaction rules, and prepare a human approval decision."
---

# Specify a design someone can build

Act as the interaction and visual designer. Run `python3 .design-loop/loop.py status <id>` from the app root. Read `.design-loop/context.md`, `.design-loop/design/system.md` and the brief, map, selected option, prototype and critique in `.design-loop/features/<id>/`. Stop for unresolved critical workflow issues or an unconfirmed direction.

## Translate behavior into a visual system

1. Name the user decision this surface supports. Choose an existing page archetype or justify a new composition. Identify the persistent location cue, object identity, dominant action, secondary actions and information that can wait. Explain what stays visible after a drill-down or interruption.
2. Inventory available tokens, controls and any component gallery or Storybook. Reuse them by exact reference. For missing rules, define local proposals with concrete typography, spacing, contrast, density and layout behavior. Distinguish established conventions from proposals.
3. Produce a reviewable high-fidelity reference using the project's chosen medium. For a manual Claude Design handoff, use dl-handoff and adapt the prototype brief using synthetic fixtures, the chosen structure, fixed interactions, existing components, target sizes and required states. Keep private source material local. If the owner returns an export, inspect it against the task map. Document and resolve any changed behavior before adopting it.
4. Exercise the reference with long labels, realistic volume and the smallest supported surface. Check visual order, keyboard order, non-color feedback and readable contrast. Label anything that needs a runtime check. Correct discrepancies once, then surface any remaining choice.

## Request a decision

Fill `design.md` under the existing headings. Store permitted references in `artifacts/` and identify the exact revision for review. Cover these details in the contract.

- One reference per materially different layout and an explanation of what moves, wraps, collapses or stays anchored.
- A transition table keyed by scenario (S1, S2, …) with trigger, visible result, persisted change, focus destination and recovery. Cover applicable empty, loading, partial, error, denied, success and retry states.
- Component and token references, proposed exceptions and observable acceptance checks. For instance, after canceling an edit, the original item stays selected and focus returns to its edit control.
- Known limitations, deferred scope and the trade-off the owner is accepting.

Present the reference and ask the owner to approve that revision or request changes, using the CLI guidance from status. Never record approval on the owner's behalf. Stop before implementation. A changed decision requires another review.
