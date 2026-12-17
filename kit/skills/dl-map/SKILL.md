---
name: dl-map
description: Model the domain, navigation, information hierarchy and state transitions for a feature. Use to turn a task brief into a workflow map, resolve disorientation, or untangle nested screens before considering layouts.
---

# Map the work and its location

Run `python3 .design-loop/loop.py status <id>` from the app root with the feature ID substituted. Read `.design-loop/context.md`, then `brief.md` and `map.md` under `.design-loop/features/<id>/`. Use the existing headings in `map.md` and preserve the scenario IDs and confirmed decisions. If the actor or outcome is missing, return to framing.

## Build the map

1. **Name the objects.** Extract nouns from the scenarios. For each object that changes a decision, record its user-facing name, identity, parent or related objects, lifecycle states and who may act. Distinguish stored facts from calculated summaries. Flag assumptions where the product has no defined rules yet.
2. **Place the task.** Name the entry points, surrounding area, current scope, selected object and destination after completion. Identify what is global, what belongs to a particular object and what disappears when scope changes. Reuse existing terms and navigation where possible.
3. **Trace each scenario.** Use one row per meaningful transition. Split branches when permissions, side effects or recovery differ.

   | Scenario / step | Starting state and location | Information needed | Actor and action | Result and feedback | Recovery or return |
   | --- | --- | --- | --- | --- | --- |

4. **Set the information hierarchy.** At each decision, identify the question the person is answering, the minimum facts needed now, the primary action and supporting information that can wait. Explain any irreversible step and when it actually takes effect.
5. **Check continuity.** Trace deep entry, cancellation, retry, returning to a prior scope and resuming interrupted work where relevant. Specify what happens to selection, filters, edits and focus. Distinguish a missing record from a failed load or insufficient access when the distinction is safe to show.

## Replay and repair

Walk S1 forward and the most consequential exception backward from recovery. At every transition answer “Where am I?”, “What am I acting on?”, “What just changed?” and “How do I get back?”. Fix orphaned states or hidden prerequisites and replay the affected branch once. Record unresolved policy questions and their affected steps. If a rule changes the outcome, pause for a decision. Otherwise report the critical path, highest-risk branch and next action from status.
