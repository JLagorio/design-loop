# Select Work by Outcome (Single-Tag & Modular Routes)

Keep all requested outcomes and restrictions in view. Check [intake](intake.md) and [settled decisions](settled-decisions.md) before routing, and check `hosts/` (`claude-code`, `codex`, `cursor`, `antigravity`, `gemini-cli`, `hermes`) for host-specific tool names. An explicit scope limit governs every step. Never treat examples, a hypothetical build or a failure report as permission to edit.

## Scoped work without the helper

Read [investigation](investigate.md) and [peer discovery](peers.md) first. Then load the applicable procedures in this order, once each. The same steps are assembled by the installed helper. Use the applicable sections and return the requested result in the owner's terms.

1. Failure or requested repair → [diagnosis](diagnose.md).
2. Workflow map, ideas, comparison or direction → [product](product.md). A workflow here is the user's task.
3. Generate ideas → [brainstorming](brainstorm.md). Keep brainstorming conversational.
4. Compare or recommend → [comparison](compare.md). Decide a direction or priority → [strategy](strategy.md).
5. Plan or implement → [planning](plan.md). A plan alone ends in chat. No edits, stored answers, prototypes or new services.
6. Explicitly requested fix or build → [execution](execution.md) and [delivery](delivery.md). Check current task state first for persistent work. Respect existing approvals and independent verification. Use a fix only for a fully specified minor correction. Reassess after diagnosis. Any change in authority, workflow or consequences needs [design](design.md), review and approval before building. Never broaden a clear correction into a redesign.

## Specialist work

| Intended result | Procedure and boundary |
| --- | --- |
| Initialize or onboard the whole product | Follow the entry skill's init instructions and [initialization](initialize.md). Include [product discovery](partner.md) and independent review. Stop before feature work. |
| Survey or finish | Check current progress with [initialization](initialize.md). Survey is read-only. Use `finish`, adding `--write` only to save a requested report. |
| Product-wide discovery, refresh or drift | Follow [discovery](discovery.md). Verify claims against current sources and preserve owner notes. Show the map, conventions, uncertainty and recommended slice. Use [partner](partner.md) for broad priorities. |
| Opportunities, research, product strategy records, preferences or feedback | Follow [partner](partner.md). Separate forecasts, owner choices and observed outcomes. Use scoped strategy for “help me form a strategy” about one task. |
| Audit or assess | [Investigate](discovery.md) read-only. Use [product](product.md) and [design](design.md) against the requested scope. Rank evidence and uncertainty. |
| Compare or design exploration, prototype, critique, polish, extract, design system, accessibility, interaction or handoff | Follow [design](design.md) and [craft floor](craft-floor.md). For a material design choice compare A–D on shared messy data (`engine.mjs trial`) independently. Stop for a choice, then test and refine the selection and obtain design approval. Critique alone returns findings. |
| Parallel product, research, design & engineering perspectives (`dl-explore`) | Follow [product team](team.md) (`guide.mjs --phase team`) to run unanchored parallel specialists and an independent challenge before presenting one decision. |
| Set up, install, initialize or complete Storybook | Run the installed `guide.mjs storybook` and follow [gallery setup](storybook-setup.md). Keep the full inventory, decisions, parallel assignments and completion check. Append `plan` when discussion only. This takes precedence over product init and generic delivery. |
| Storybook audit, sample, maintenance, verification or a specific addition | Follow [Storybook](storybook.md) within the stated scope. A bare “Storybook” means audit. For persistent delivery use [execution](execution.md). A targeted result never proves full gallery coverage. |
| Verify, visual review or regression check only | Use [delivery](delivery.md) from verification onward and [verification](verification.md). Keep implementation and baselines untouched. |
| Recover or inspect an execution journal | Use [execution](execution.md) for an explicit engine workflow task. Check the head before advancing. A request to understand a user's workflow is a map. |
| Status, board or resume | Use [continuity](continuity.md). Only resume advances work. For an interrupted survey resume [initialization](initialize.md) through finish. |
| Learn, reconcile or promote | Use [compounding decisions](compound.md) and [learning](learning.md) (`engine.mjs decisions`). Check contradictory knowledge, stale line citations (`Revisit`), and shifted assumptions (`Challenge`). Never export automatically. |
| Diagnose plugin setup | Use [runtime](runtime.md) and `doctor`. Add `--self-test` for a disposable check. A broken product feature goes to diagnosis. |

For help or a bare tag give a few concrete examples, like “Compare these two flows and help me pick a direction”, “Plan a fix for lost edits” and “Audit this product”. If an explicit task is ambiguous, check the surrounding request and available evidence first. Ask only about a material unresolved distinction.

Apply the entry skill's closing steps to every route.
