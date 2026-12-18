# Role-Specific Adversarial Checklists (`dl-verify`)

Each blind reviewer tests a distinct failure surface independently so overlapping blind spots get caught before ship.

## 1. `product` Reviewer (Workday, Interruption & Column-vs-Row Flow)

- Execute the real task starting mid-queue under an active filter (`19 of 20`), never from an empty default dashboard.
- Simulate a **phone-call interruption**: open item 6, close/escape drawer, reopen or step to item 7—confirm active filter, scroll context, and draft text remain intact.
- Check **lookalike items** (`v2.csv` vs `v2-final.csv`) and missing artifacts (`evidenceStatus: missing`): confirm a tired user cannot rubber-stamp the wrong row cleanly.
- If an orthogonal Row/Column sibling screen exists, change a record in one and verify visibility/warnings in the other.

## 2. `engineering` Reviewer (State Owners, Partial Writes & Concurrency)

- Read the actual handlers and persistence layer; never verify runtime correctness by reading JSX alone.
- Run the exact targeted tests and adjacent neighbor suites independently.
- Trace what happens when a collaborator saves item #18 while item #19 is mid-edit (`stale version`, partial write failure + safe retry without duplicate entries), and check that `Close` does not trigger `filter-reset-on-close`.

## 3. `design` Reviewer (Craft Floor, Messy Data & Viewports)

- Compare desktop (`1280px`) and mobile (`375px`) rendered views with realistic long strings, near-identical filenames, and missing uploads.
- Verify `dl-craft` metrics: first-glance hierarchy, `60–75ch` measure, `tabular-nums`, `>= 4.5:1` body contrast, zero anti-slop regressions, and distinct `Draft / Pending / Committed / Failed` feedback.

## 4. `accessibility` & `storybook` Reviewers

- **`accessibility`**: Exercise keyboard-only navigation (`Tab`, `Shift+Tab`, `Escape`, `J/K/A/F/D`), confirm focus returns to row trigger after closing modal/drawer, check `:focus-visible`, verify live announcements (`aria-live`), and note explicitly what automated `axe` missed.
- **`storybook`**: Independently rebuild Storybook, render affected story IDs across widths, run interactive `play` assertions, and compare isolated stories against real app host parity.

## 5. Worked Interruption & Messy-Data Failure Probes

Every `product` + `engineering` + `accessibility` verification pass must verify at least these three adversarial scenarios cleanly:
1. **The #6 -> #7 Transition**: Filter queue to `"Needs sign-off"`, open item #6, type 5 words into review note without saving, press `Escape`, confirm filter remains `"Needs sign-off"`, focus returns to #6, and note persists when re-selecting #6.
2. **Lookalike Suffix Trap**: Place `Q3-Payroll-Access-Export-v2.csv` directly adjacent to `Q3-Payroll-Access-Export-v2-final.csv` at `375px` width; verify both suffixes stay readable without hovering tooltips.
3. **Concurrent Row Edit**: While item #19 is open in Column detail, simulate item #18 finishing in Row view; verify #19 shows stale/updated notification without silent data clobbering.

## 6. Evidence Recording Discipline

Every verified pass or failure MUST record exact observed CLI output or screenshot/log artifacts inside the role's `evidenceDir`; never submit vague prose summaries like *"Verified working cleanly"*.
Also record any manual checks left unrun (`Real browser disabled in offline CI`) so the owner sees remaining gaps honestly.

## 7. Quick Discrepancy Cross-Check

1. Compare `product` and `engineering` check verdicts side by side before closing `.design-loop/reviews/<id>.json`.
2. Verify no reviewer reused the author's identity or read a sibling's `result.json` before returning.
3. Re-run `scripts/review-packet.mjs --write` cleanly to lock immutable receipts.
- Escalate cleanly to `blocked` whenever environment limits prevent verifying a critical runtime, browser, or concurrency path—never substitute static guesses.
- Keep `result.json` checks one-to-one with every acceptance case ID from `packet.json` without dropping edge assertions.
