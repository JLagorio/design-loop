# Decision Hygiene, Refresh & Drift Resolution (`dl-compound`)

Stored decisions lose trust if old entries linger silently after code moves or collaborator workflows evolve. Audit active `.design-loop/decisions/*.md` health whenever starting major refactors or running explicit Refresh passes.

## 1. Run `compound-health.mjs`

Execute the local health inspection script inside the project root:

```sh
node "$SKILL_DIR/scripts/compound-health.mjs" --root "$PRODUCT" [--query "terms"] [--context "concurrent"]
```

It evaluates every markdown decision in `.design-loop/decisions/` and classifies each into:
- **Reuse (`fresh: true`, zero challenge matches)**: Safe to carry forward directly into `dl-explore` / `dl-plan` (`Carrying forward:`).
- **Challenge (`matchedChallenges.length > 0`)**: Source lines are unchanged, *but* current context (`concurrent`, `collaborator`, new role frequency) matches a recorded `challenge_when` trigger. Do not blindly obey the old choice—stop and verify whether the layout or state contract must evolve.
- **Revisit (`stale: true`)**: One or more cited `evidence` line hashes (`file:line#sha16`) drifted or vanished on disk.

## 2. Resolving Drifted (`Revisit`) Decisions

For every stale decision surfaced by `compound-health.mjs` or `hook.mjs session-start`:
1. Open the cited `file:line` in current sources and inspect what changed.
2. Choose one clean resolution:
   - **Still holds, lines shifted**: Re-record with updated `evidence` line numbers via `engine.mjs decisions --input ... --write` (preserves ID cleanly with fresh line SHA-256).
   - **Replaced by a stronger mechanism**: Record the new decision with `supersedes: ["<old-id>"]` so the old entry archives atomically with `status: retired`.
   - **No longer relevant** (feature removed): Retire explicitly via `{ "action": "retire", "id": "<old-id>", "reason": "Feature removed" }`.

## 3. Clean Separation From Private Code Strings

Never paste proprietary endpoint URLs, customer copy, or raw JSX test strings inside `.design-loop/decisions/*.md`. Describe mechanisms and roles cleanly in generic product terms paired with safe `file:line` citations.

## 4. Worked Refresh Sequence

```sh
# 1. Surface active, stale (revisit), and challenged decisions
node "$SKILL_DIR/scripts/compound-health.mjs" --root "$PRODUCT" --query "assessment" --context "concurrent"
# 2. If a cited line moved cleanly without changing rationale, re-record with updated evidence line
node "$SKILL/scripts/engine.mjs" decisions --input updated-decision.json --write --root "$PRODUCT"
# 3. Verify SessionStart hook now prints clean Reuse brief without REVISIT warnings
node "$SKILL/scripts/hook.mjs" session-start --root "$PRODUCT"
```

## 5. Refresh Cadence Triggers

Run a quick `compound-health.mjs` check whenever closing a multi-task build sprint, migrating major shared components, or seeing `REVISIT` warnings from `hook.mjs session-start`.
- Verify every active decision cites real project paths outside `.design-loop/` so line hashing accurately reflects production source changes.
- Confirm zero contradictory active records share the same `applies_when` + `workflow` scope cleanly after resolving conflicts.
