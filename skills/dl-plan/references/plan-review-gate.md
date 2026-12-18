# Fresh-Context Plan Review Gate (`dl-plan`)

Authors naturally trust their own plans because their head already fills in unstated imports, missing error branches, and test helpers. Before calling any multi-task plan implementation-ready, stress-test it from a fresh context.

## 1. When Plan Review Runs

Always run a fresh-context plan challenge whenever the plan:
- Touches 2+ UI or state modules,
- Resolves a `filter-reset-on-close`, `teammate-picker-drift`, or `work-shape-matrix` conflict,
- Implements a `dl-trial` winner or modifies `.design-loop/decisions/` assumptions, or
- Changes destructive actions, user authority, or concurrent persistence.

Skip only for single-file **Direct** fixes with zero workflow risk.

## 2. Fresh Reviewer Challenge Checklist

Give the fresh reviewer the draft plan, `Carrying Forward` decisions, and cited repository files—never your conversational defense. Require explicit verification of:

| Audit Question | Blocking Failure Examples |
| --- | --- |
| **Omitted Consumers** | Plan modifies a shared picker prop but misses 2 of 4 callers reported by `impact` |
| **State Drop on Close / Switch** | Plan preserves filter on main queue route but overlooks mobile modal unmount resetting local state |
| **Trial Parity Dropped** | Plan implements layout B cleanly in mouse clicks but drops `J/K/A/F/D` keyboard shortcuts or lookalike suffix visibility |
| **Concurrent Overwrite Risk** | Plan dispatches blind PATCH without version check when collaborator updates item #18 |
| **Untestable Assertions** | Acceptance case says "works properly" instead of naming deterministic trigger, forbidden side effect, and CLI test command |

## 3. Close-Out Gate & Next Handoff

- Apply every legitimate finding directly into the revised plan and cite what changed.
- Never claim a proposed test or Storybook story already passes—list verification commands clearly as **Pending Verification**.
- Stop in chat if planning-only was requested, OR hand off the finalized plan path to `dl-build` when authorized execution was requested.

## 4. Worked Plan Reviewer Output Contract

```markdown
- Challenge Verdict: REVISE_BEFORE_BUILD | READY_FOR_BUILD
- Omitted Consumers / Drift: `RetentionSection.tsx:2` still uses inline radio group instead of shared picker cited in Task 2.
- Missing Edge Case: Plan tests mouse Close click but omits Escape key focus return from detail drawer.
- Fix Applied: Added Escape handler & `RetentionSection.tsx` caller migration to Task 2 acceptance matrix.
```

## 5. Escalation Triggers During Plan Validation

Re-plan immediately with the owner rather than issuing a guesswork build plan whenever:
1. A settled `.design-loop/decisions/*.md` rule (`Reuse`) directly contradicts a newly discovered `impact` dependency constraint (`Challenge`/`Revisit`).
2. Concurrent multi-actor locking cannot be enforced safely by existing endpoints without a backend migration out of scope.
