```markdown
---
plan_id: <kebab-case-id>
status: ready-for-build
work_shapes: [<column-file>, <row-file>]
decisions_carried: [<decision-id>]
---

# Implementation Plan: <Feature / Workflow Name>

## Goal & Workday Context
- Primary actor & frequency: <e.g., Assessment Lead completing 20 consecutive sign-offs daily>
- Secondary actor & exception path: <e.g., Retention Specialist auditing one rule across rows>
- Core job: <One-sentence observable outcome>

## Carrying Forward (Settled Decisions)
- `<decision-id>` (**Reuse** / **Challenge** / **Revisit**): <Choice + Why + Scope boundary>

## Simulated in Trial -> Production Delta
| Simulated Behavior | Production Owner (`file:line`) | Error / Recovery Behavior |
| --- | --- | --- |
| Filter & active item state | <store / URL params> | Close/cancel preserves filter and focus |
| Unsaved draft notes | <draft store> | Survives interruption & collaborator banner |
| Concurrent item update | <API / ETag / query invalidation> | Non-destructive conflict warning |

## Protected Contracts & Reused Peers
- Reused shared control / picker: `<src/ui/...>` (resolves `teammate-picker-drift`)
- Protected files unchanged outside scope: `<list>`

## Ordered Tasks

### Task 1: <Risky Seam / Regression Test First>
- **Files**: Modify `<path>`, Test `<path>`
- **Step 1 (Failing test)**: Trigger `<action>`, assert `<expected>`, forbid `<dropped filter / overwrite>`.
- **Step 2 (Minimal implementation)**: Implement cleanly above `dl-craft` floor.
- **Step 3 (Verify)**: Run `<exact node --test / build command>`.

### Task 2: <Vertical Slice — State & UI Continuity>
- **Files**: ...

## Acceptance Matrix (For `dl-verify`)
| ID | Trigger | Observable Outcome | Forbidden Side Effect |
| --- | --- | --- | --- |
| S1 | Open #6 filtered, Escape close | Focus at #6, filter retained for #7 | Filter cleared (`filter-reset-on-close`) |
| S2 | Missing evidence upload | Sign-off gated / exception prompt | Blind approval succeeds |

## Re-plan If
- Existing `impact` consumers break without wider API migration.
- Concurrent collaborator lock cannot be verified cleanly against backend endpoint.
```

