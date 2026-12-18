# Find relevant problems the owner did not name

For a UI question, plan, implementation or Storybook batch, do this during the work. Keep discussion read-only. Keep a small correction small. For a purely non-UI task trace a comparable consumer and the failure boundary directly. Skip irrelevant scans.

## Investigate in parallel

Identify the production file behind the requested interaction. For substantial work, when permitted, give independent agents the task and constraints before settling on an approach. Ask one to find alternate implementations across features, the shared component and a counterexample to reuse. Ask another to try to break the goal through a keyboard, state, recovery or styling case and cite a test. Integrate their evidence. Continue the main task yourself. Without delegation, do both searches and leave independent review pending.

While tracing the action to its saved result, run this installed read-only command. Set FILE to the project-relative production file. For a new component start at the intended caller or most similar existing control.

```sh
node "$SKILL/scripts/engine.mjs" peers --target "$FILE" --root "$PRODUCT"
```

Inspect the cited files and test assertions. Use `--json` for the complete list. Search manually by interaction, keyboard events, roles, local conventions, visual treatment and tests when a match is weak, the command is unavailable or coverage is limited. Check beyond the import graph, including other names and relevant shared packages within the selected product root. A clean scan cannot rule out another implementation.

- **Behavior.** Compare the target and a real counterpart on the same sequence. Try an empty field, cancellation, a disappearing choice, re-entry and the first irreversible action as applicable. Verify the actual destination of focus, identity of what changed and what survives reopening. Inspect a nearby case where the same behavior would be wrong.
- **Reuse.** Follow repeated markup, hand-written CSS or duplicated state logic to all relevant sites. Compare actual roles, providers, themes, disabled states, sizes and failure handling. Find the existing component or token. For a visual treatment, measure the current control and proposed replacement at rest, hover and focus in each supported theme when authorized. Check computed colors and contrast at the actual text size. A default token can fix one state and break another. Identify what can safely be shared and what must remain local. Report documented exceptions. A count or a visual match cannot justify a refactor.

## Improve the proposal before returning it

Keep a first proposal in working context. Try to overturn it with the strongest conflicting example, test or independent finding. Revise the plan, acceptance cases and affected scope when evidence changes the solution. Follow new material leads and check the revised approach against the original job and the exception. After related changes, repeat on changed surfaces and compare with the starting evidence. Stop when no accessible, unresolved lead could change this decision. If blocked, give the specific unknown and the next discriminating check. Respect explicit time and scope limits.

Bring up the most consequential adjacent issue as soon as it is established, even when the owner did not request an audit. Cite both locations, show the user consequence, say what changed in the recommendation, and offer a precise next check. Ask one question only when a real choice remains. Otherwise proceed. Defer unrelated edits. Keep clear tasks moving and avoid a dump of static warnings.
