# Reading finding history

Open `.design-loop/backlog/recurrence.json` after init. Compare the current digest and the previous digest to identify the observations behind each change. The first successful snapshot establishes a baseline. A different engine version starts a fresh comparison because the rule definitions or scope may have changed. Repeating the same input returns the same comparison.

| State | Interpretation |
| --- | --- |
| `new` | A comparable observation with no earlier match. First-run items establish the baseline, so new does not imply a recent code change. |
| `persisting` | The same file and rule still have a matching occurrence. Line numbers can move. |
| `noLongerObserved` | A previously visible occurrence was absent on a comparable pass. Review the change and exercise the relevant behavior before calling it fixed. |
| `reappeared` | The finding count grew again after a comparable scan showed fewer occurrences. Check for a regression or another intentional exception. |
| `unknown` | Scope, source availability or analyzer coverage prevented a reliable comparison. Review coverage gaps before treating absence as improvement. |

For each source file, category and rule, the comparison pairs exact line numbers first. Remaining occurrences pair in source order. If three matches shrink to one, two are reported as no longer observed. If a later scan finds four, one persists, two have reappeared and one is new. A different finding of the same type in the same file can occupy a prior slot. This method cannot establish which individual control changed or follow a renamed file.

A missing file, a parsing failure, an incomplete source inventory or a skipped analyzer cannot retire a prior occurrence. A later comparable scan uses the last reliable record. If a previously observed item cannot be inspected, the line number in its unknown entry points to the prior observation. A finding can still persist when matching evidence is visible in both snapshots. Limitations confined to backend fingerprints or independent review sampling do not block a complete static UI comparison.

The ledger uses file paths, rule IDs, categories, line numbers, related paths and baseline identifiers. It excludes source text, UI copy, reviewer evidence and finding messages. Keep the project state private. The comparison covers all findings supplied by the static analysis, independently of dashboard page size or how many examples were selected for human review.
