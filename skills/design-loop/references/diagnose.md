# Isolate the Failure Before Prescribing a Fix

Trace from observed symptom to the exact first divergence before proposing or editing a single line. Never patch downstream error banners or retry buttons without auditing side-effect boundaries.

## 1. Establish Clean Reproduction & First Divergence

1. State the **expected behavior**, **actual symptom**, and **minimal reliable trigger** using safe, local inputs. When runtime execution is restricted, trace a concrete input step by step through source code and name it explicitly as a source prediction pending execution.
2. Contrast a **working sibling path** against the failing path. Walk inputs across component/handler/persistence boundaries until locating the **first state divergence**.
3. Separate the root failure from secondary cascade effects (stale spinners, optimistic UI flashes, re-mount resets, cleanup handlers).
4. Test the strongest alternative hypothesis with one discriminating check rather than guessing from stack traces.

## 2. Audit Side-Effect, Interruption & Concurrency Boundaries

Before calling any bug understood, trace all four failure dimensions:

| Dimension | Questions to Verify in Source (`file:line`) |
| --- | --- |
| **Partial Writes** | Which mutations already landed before failure? Does a retry duplicate records, skip completed steps, or clobber a newer write? |
| **State Survival** | Does closing or cancelling a panel clear active search/filter (`filter-reset-on-close`), drop unsaved draft text, or lose initiating focus? |
| **Concurrent Actors** | When is the record version/ETag captured, and is it checked atomically on write? A bare prior read can overwrite another collaborator's sign-off. |
| **Sibling Entry Points** | Does `peers --target` show another picker or form (`teammate-picker-drift`, `shared-control-bypass`) touching the same write target? |

Check whether errors are swallowed silently in wrappers, catch blocks, or background callbacks.

## 3. Identify the Narrowest Safe Repair Seam

Once root cause and blast radius are proven:

- Name the **failing regression test** that reproduces the bug *before* the edit (using condition-based assertions rather than brittle sleeps).
- Define the **narrowest code change** that fixes the root divergence without altering unrelated caller behavior or losing draft/filter state.
- Name one **adjacent invariant** that must stay intact (e.g., an explicit *Clear filters* button still clears filters even though *Close panel* preserves them).

## 4. Concrete Differential Trace Template

Record the diagnostic trail concisely before choosing any fix:

1. **Working vs. Failing Twin**: e.g., `RetentionQueue` preserves `searchParams` on drawer close; `AssessmentDetail.handleClosePanel` invokes `setFilter('')` at `line 7`.
2. **First Divergence Line**: Exact component/handler (`file:line`) where intended and observed state split.
3. **Side-Effect & Concurrency Audit**: Does repeating or cancelling mutate server records, drop typed draft text, or race against a concurrent Row collaborator edit?
4. **Failing Regression Specification**: Describe the exact precondition (`#6` selected with filter `"Needs sign-off"`), action (close drawer), and failing assertion before editing any file.

## 5. Boundary Discipline

- For diagnosis-only requests, return evidence, `file:line` traces, remaining unknowns, and the proposed regression test—then stop without editing files.
- If repairing the defect alters user authority, workflow sequencing, or destructive consequences, halt a quick fix and escalate for design review and approval before implementation.
