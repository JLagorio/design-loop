# Parallel Product Team & Independent Challenge Protocol

Never ask one self-confirming monologue to play product manager, researcher, designer, engineer, and critic in sequence from an anchored favorite. Dispatch unanchored roles in parallel, synthesize the cleanest candidate, and try to break it independently.

## 1. Parallel Unanchored 4-Role Dispatch

When subagent delegation is supported in the current host, launch all four specialists in a **single parallel turn** using clean templates from [templates/specialist-brief.md](../templates/specialist-brief.md):

1. **Product Strategist** (*"Which problem is worth solving?"*): Workday frequency, orthogonal Column vs. Row roles, 4 unsaid workflow questions, and `.design-loop/decisions/` stance.
2. **User Researcher** (*"What would we need to observe?"*): Separates source-verified constraints from human habits, spots spreadsheet/paper workarounds, defines a falsifiable 20th-review test.
3. **Interaction Designer** (*"What could we let someone try?"*): Sketches 4 distinct structural layouts (`grid`, `split`, `focus`, `document`), inspects existing peer controls (`peers --target`), specifies `dl-trial` messy fixtures and keyboard continuity.
4. **Staff Engineer** (*"Where else will a change matter?"*): Audits handlers, partial saves, concurrent edits, `filter-reset-on-close`, reverse dependencies, and exact verification seams.

Pass only the user's raw ask, source paths, `explore-context.mjs` facts, and prior `.design-loop/decisions/` to all four. Never include your preferred recommendation in their briefs.

## 2. Explicit Single-Context Fallback

If the active host/turn does not allow spawning parallel subagents:
- Open the synthesis visibly with: `⚠️ Single-context run (parallel subagent dispatch unavailable)`
- Still work through all four lenses separately before picking a candidate direction, and explicitly state which blind spot remains unverified without fresh-context challenge.

## 3. Independent Challenger ("What Would Make Our Best Idea Fail?")

Once the four lenses converge on one candidate recommendation:
- Dispatch a **fresh** Independent Challenger using [templates/specialist-brief.md](../templates/specialist-brief.md).
- Pass **only** the candidate direction, affected `file:line` scope, and messy scenario—**withhold** the team's persuasive rationale.
- Require the Challenger to try breaking the proposal on: lookalike filenames (`v2.csv` vs `v2-final.csv`), phone interruption between items 6 and 7, concurrent collaborator update on item 18, `375px` viewport narrowing, and cost to the opposite Column/Row role.

## 4. Present One Decision for the Builder

Synthesize into a tight executive block (< 200 words) so the user decides cleanly—never dumping four raw memos or multi-select surveys:
- **Recommendation**: Chosen structural mechanism + primary high-frequency role served.
- **Cost to the other role**: Explicit trade-off paid by the secondary role and how it stays bounded.
- **Counterexample tested**: Sharpest failure surfaced by the Challenger + mitigation.
- **Try it now**: Exact command or report path for `dl-trial` shared-state messy-data inspection:

```sh
node "$SKILL/scripts/engine.mjs" trial --root "$PRODUCT" --write --json
```

## 5. Quality Guardrails Across Subagent Syntheses

- Reject vague consensus like *"All specialists agree we should improve UX"*—preserve sharp trade-offs between speed (Focus) and context safety (Grid/Split).
- Cite exact `file:line` findings returned by Staff Engineer & peers discovery so downstream planning inherits real seams immediately.
- Never hide an Independent Challenger failure case to make the final recommendation read smoother.
