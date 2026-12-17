# Explore, test and specify an experience

Use [product](product.md) for the task, scenario IDs and map. Keep experiments inside the product's permitted playground or `.design-loop/features/<id>/artifacts/`. Leave production code untouched while exploring. Use [verification](verification.md) for each independent review. A read-only critique can start with the current experience.

## Establish or refine a design system

Inspect the nearest existing surfaces, component library, [Storybook](storybook.md), semantic tokens and interaction conventions. Record references in the existing system or `.design-loop/DESIGN.md` when authorized. Separate observed practice, proposed rules and accepted decisions.

1. Choose a frequent decision and a costly exception. Test the same rules against a second task with different volume, permissions or form factor.
2. Group surfaces by job. For each layout record entry cue, reading order, dominant action, secondary information, compact fallback, focus order and return behavior. A comparison may need aligned rows. An infrequent transaction may need guided steps.
3. Derive type hierarchy, line length, spacing, density, alignment, semantic color roles, contrast, motion and responsive behavior from the actual content and environment. Reuse project tokens by name. For new work, propose concrete values on a representative surface.
4. Define selection, filtering, editing, saving, interruption, cancellation and reversal. Specify pending, partial, stale, empty, denied, failed and successful states where applicable. Include a recovery path and distinguish saved changes from drafts.

## Explore structural choices

For an unresolved, material choice, show **four low-fidelity alternatives A–D**. Vary grouping, order, commitment or context preservation. For example, assign a job from a queue, walk through prerequisites, compare capacity side by side, or review a suggested match. Preserve confirmed constraints. A narrow correction to an established pattern can go straight to its acceptance check.

Use the same synthetic records, realistic volume, interruption, exception and dimensions in each sketch. Prefer comparable local wireframes. Otherwise describe the regions, transitions and feedback precisely. For nonvisual tasks compare interaction contracts, error paths and recovery. Replace alternatives distinguishable only by decoration.

Compare first action, information retained, recovery, likely mistake, implementation cost and constraint violations. Distinguish estimates from observed behavior. Recommend a direction, name its sacrifice and explain when the runner-up wins. Have an independent reviewer challenge the comparison. Present the options in chat and wait for the owner's choice before prototyping. For a hybrid, record the base, borrowed interaction and conflict resolution. Honor a specific choice already given.

## Prototype and critique

Build a resettable, local trial of the riskiest transition. Include synthetic edge cases, a reversible mistake and a visible outcome. Label simulated boundaries. Supply launch and reset instructions. Keep private material and live writes out of the trial.

Give a fresh reviewer the task and starting state before explaining the rationale. Have them try each scenario without interface hints, then attempt an interruption or a wrong choice. Test the tightest supported surface and keyboard or equivalent input. Ask where location, object identity, next action or confirmation first became uncertain. Record **scenario · expected · observed · evidence · consequence · smallest correction · retest**. Distinguish a simulated walkthrough from actual user feedback.

Return a broken task model to mapping, a disputed structure to choice, and local friction to the prototype. Retest the failing path and primary goal. After two unsuccessful repairs, surface the outstanding decision. Do not claim usability from a screenshot.

## High fidelity and polish

- Make the first meaningful fact and action easy to find. Use one intentional hierarchy. Remove decorative panels, gradients, metric tiles, badges or boilerplate that compete with the task. Keep cues that communicate real differences.
- Review with long labels, absent values, crowded data and the smallest and largest supported layouts. Check alignment, wrapping, clipping and spacing rhythm. Compare repeated interactions on adjacent surfaces.
- Check accessible names, focus visibility and return, logical reading order, non-color feedback, contrast, text enlargement, reduced motion and reachable alternatives to gestures where applicable. Record which checks need runtime testing.
- Specify a reviewable reference per materially different layout. Include component and token references, exceptions and a table of **scenario · trigger · visible result · persisted change · focus destination · recovery**. For nonvisual work supply exact input, output and failure examples instead.

For a material new design, submit the exact revision for independent review and conversational owner approval before [delivery](delivery.md). Show unresolved risks and scope exclusions. A choice of sketch leaves the final design open. Revisit approval if behavior or scope changes.

## Optional external handoff

Prepare a short manual brief only when useful. Include one decision, permitted synthetic fixtures, fixed behavior, allowed variation, dimensions, scenarios, reset and requested return format. Keep the handoff local. The owner handles any external exchange. Inspect returned files and dependencies before preview. Compare each transition and record what to adopt, adapt or reject. Route structural changes back to the owner.

After verification, propose a reusable pattern only with a second use case, counterexample, regression check and evidence. Use [learning](learning.md) to preserve its scope.
