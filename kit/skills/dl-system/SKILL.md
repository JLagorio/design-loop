---
name: dl-system
description: Establish or refine the host product's visual language, layout archetypes and interaction rules. Use for a greenfield design foundation, inconsistency across screens or a proposed pattern from a completed feature.
---

# Define a system from actual tasks

Read `.design-loop/context.md` and `.design-loop/design/system.md`. Start with the most frequent decision and the most costly mistake. Review existing tokens, components, visual references and stories if present. Preserve the project's conventions unless the owner requests a deliberate change. Never import another app's defaults silently.

## Make a small, testable foundation

1. Pick a representative task and a second task with a different shape. Identify the question each screen must answer first. Describe what a person sees on arrival, the next action and the path back. Distinguish shared navigation from object-level operations.
2. Derive a layout from the task. A queue favors comparison and return. A guided transaction favors ordered prerequisites. A canvas favors direct manipulation and history. Choose what fits, and state when that pattern would fail. Give each archetype a slot order, focus order and compact fallback.
3. Specify a type hierarchy, spacing scale, density, container behavior, semantic colors, contrast checks, focus and motion. Connect choices to actual reading distance, volume and interaction mode. Use token references where they exist. Keep proposed values distinct from accepted ones.
4. Define cross-screen rules for find/select, inspect, edit, commit, cancel, navigate back, resume and recover. Spell out what persists and what resets. Explain the handling of absent, partial, stale, denied and failed states. Pair color with an explicit cue.
5. Show the two tasks using synthetic content. Stress the rules with a long name, absent optional field, error and tight viewport. Reuse the local component gallery if available. For a new project, a tiny local sample or a concrete annotated layout is sufficient.

## Maintain deliberately

Fill the existing headings in `.design-loop/design/system.md`. Describe at least one rule the system deliberately avoids. Give each proposed change a source, an example, a counterexample and a regression check. For an existing system, inspect affected features and present the change for review before editing accepted rules. Do not change production code in this step.

Run `python3 .design-loop/loop.py check`. Fix missing context with dl-setup. If a new convention invalidates active designs, use status to identify affected work and return it for review. End with one first feature small enough to exercise the system.
