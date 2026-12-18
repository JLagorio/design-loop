# Settled Decisions & Rationale Memory Gate

Never re-ask a question the owner has already settled, and never treat an unverified agent guess as an owner commitment. Separate three distinct classes of prior knowledge before investigating or planning:

## 1. Three-Tier Knowledge Provenance

| Provenance | Source | Authority | How to Present |
| --- | --- | --- | --- |
| **Owner-Settled** | Explicit choice in current thread, `.design-loop/decisions/*.md` (`status: active`), or signed receipt under `.design-loop/reviews/` | Binding within its stated scope & assumptions | `Carrying forward:` line in plans and briefs |
| **Challenge Due** | Active `.design-loop/decisions/*.md` whose `challenge_when` matches current context (e.g., `concurrent`, `multi-user`) | Must test before reusing | Highlight assumption shift (`Challenge`) |
| **Revisit Required** | Active `.design-loop/decisions/*.md` whose cited `evidence` line hashes drifted on disk (`stale`) | Invalidated until re-verified | Surface drift (`Revisit`) and re-check source |

## 2. Running the Recall Check

Before proposing mechanisms or plans, run one read-only check against `.design-loop/decisions/`:

```sh
node "$SKILL/scripts/engine.mjs" decisions --query "<domain-terms>" --target "$FILE" --root "$PRODUCT" --json
```

If `.design-loop/decisions/` does not exist yet on a greenfield or first-time project, skip smoothly without nagging the user for setup forms.

## 3. Single-Decision Transfer Rule

Design Loop transfers durable rationale starting from **1 recorded decision** (`decisions/*.md`), never requiring multi-workflow thresholds before recalling it:
- **Reuse**: Matching `applies_when` / workflow scope, fresh source hashes, no challenged assumptions -> carry the choice and its *why* directly forward so the next session starts further ahead.
- **Challenge**: Assumptions shifted (e.g., `"Single reviewer"` changed to `"Multiple collaborators concurrently"`) -> state *"Last time on X we chose Y because Z; now [assumption] changed..."* and verify whether the layout or state contract must adapt.
- **Revisit**: Cited `file:line#sha` no longer matches disk -> re-read those lines cleanly and either update or supersede the old decision rather than trusting stale prose.

## 4. What Never Counts as Settled

- Agent recommendations ("We could use Split View") until the owner explicitly confirms them or picks them in a `dl-trial` review.
- Tentative hunches followed immediately by "what do you think?" questions.
- Mocked trial fixtures or synthetic data strings inside `engine.mjs trial` HTML reports.

