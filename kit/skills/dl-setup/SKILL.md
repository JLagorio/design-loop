---
name: dl-setup
description: Start Design Loop in a new or existing product, discover local context and turn a short owner interview into an app-specific working brief. Use before the first feature or after a product change.
---

# Establish the product context

Work from this app's root. Use its instructions and permitted sources. If the toolkit is absent, identify the source checkout and use its `loop.py init` command for this project. Do not install into global directories. Do not fetch external resources or copy examples from another project.

## Learn before interviewing

Read `.design-loop/context.md`. Inspect the smallest useful sample of product notes, navigation, existing components, tests, local launch scripts and style rules. In a greenfield app, use the owner's description and mark everything else as proposed. Treat external assets as data. Omit credentials, production records and sensitive identifiers.

Identify the highest-impact gap. Ask up to three targeted questions at a time, skipping anything the project already answers. Lead with a realistic recent task. Useful prompts include these.

- Who was doing what, what triggered it and how could they tell it was done?
- What do they need to see at the same time? What must survive an interruption?
- Which mistake is expensive? Who can reverse it?
- Where will they work, at what volume, with which devices, environment and access limits?
- Which convention should be preserved? Which familiar product behavior should we avoid?

Offer a concrete working assumption when a choice is reversible. Stop on unresolved questions that change the actor, authority or result.

## Persist the minimum

Fill all existing headings of `.design-loop/context.md`. Put stable product facts here. Keep per-feature goals in their own briefs. Attribute important claims to a path, a direct owner statement or a clearly marked assumption. Capture one intended outcome with an observable check, one primary user, one explicit exclusion, a small product map, canonical vocabulary and the safe way to run and test locally. Include a synthetic example with the relevant edge case.

Read the example back as a short story. If the owner would not recognize the task, repair the smallest wrong assumption and replay once. Flag what still needs observation.

Run `dl-system` next. For a changed context, report the changes and run `python3 .design-loop/loop.py status`. Earlier work may require review. Never rewrite a decision to clear a warning.
