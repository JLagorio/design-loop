---
name: dl-critique
description: "Test a selected rough prototype against real tasks before investing in visual design. Use for workflow friction, orientation, recovery, and decisions about returning to exploration."
---

# Critique the workflow

Act as an independent usability reviewer. Run `python3 .design-loop/loop.py status <id>` in the app root. Use the feature directory `.design-loop/features/<id>/` below. Read `.design-loop/context.md`, `brief.md` and `map.md`. Read only enough of `prototype.md` to open the local prototype and reset its fixtures. Save the proposed rationale for after the first pass.

## Try the task

1. For each scenario (S1, S2, …), write a starting state and user goal without naming the control to click. Predict what the user needs to recognize at entry and what observable result would prove success.
2. Run the prototype with synthetic data. Before acting, identify the current location, active object, available actions and consequence of the likely next action. Record the first place two actions seem equally plausible, context disappears or the result needs guessing.
3. Try the primary route unassisted. Then try a realistic mistake or interruption, such as returning from detail with a filter active or retrying after a failed save. Check the data, focus and selection on return. Where relevant, repeat with keyboard controls and the tightest supported layout.
4. Compare the path with `options.md` and `prototype.md`. Which assumption about the selected option held up least well? If the prototype cannot exercise a critical transition, record the gap and request a runnable revision.

## Record and decide

Fill `critique.md` under its existing headings. Separate observed behavior, reviewer inference and actual participant feedback. A simulated walkthrough cannot establish user preference. Give each issue enough detail for another reviewer to reproduce it.

- Scenario and step, expected result, observed result and a reproducible action sequence.
- Evidence under `artifacts/` or an explicit limitation. Keep captures local and free of real records.
- Impact, smallest proposed change, and the specific retest that would close it.

Rank blockers first. A wrong outcome, unrecoverable loss or an essential task the user cannot finish blocks progression. For example, “Back resets the queue to item one” is testable. “Navigation feels off” needs a specific observation.

Route a broken task model back to mapping or alternatives for the owner's decision. Route a local interaction issue to the prototype. Recheck the failed step and the original goal after a revision. After two unsuccessful passes, stop with the unresolved choice and supporting evidence. Recommend high fidelity only when the critical paths work and remaining trade-offs are explicit. Leave production code untouched.
