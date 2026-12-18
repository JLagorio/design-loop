# UX Copy Standards & Explicit Anti-Slop Rejection Checklist

Clear wording removes hesitation without adding multi-line help tooltips, and rejecting tired AI visual tropes keeps every interface purposeful and specific to its domain.

## 1. Operational UX Copy Standards

- **Verb-first control labels**: Name the exact consequence on every button (`Approve override`, `Flag missing log`, `Return to filtered queue`), never vague generics (`Submit`, `Proceed`, `OK`).
- **Actionable error & missing-artifact messages**: Every error banner states: (a) what failed or is missing (`Failover-Restore-Report-missing.pdf was never uploaded`), (b) why sign-off is affected, and (c) the immediate recovery move (`Attach exception note or request upload from R. Alvarez`).
- **Real labels—zero placeholder abuse**: Keep field labels persistently above inputs rather than stuffing instructions exclusively inside `placeholder` text that vanishes as soon as the user types character one.
- **No decorative duplication**: Never show a pill saying `"Active"` right next to a heading `"Active Checks"` plus a checkmark icon stating the same fact three times.

## 2. Explicit Anti-Slop Rejection Checklist

If a new screen or refactored view exhibits any pattern below, **rework it** before calling `dl-craft` complete:

| Anti-Slop Pattern | Why It Fails Users | Replace With |
| --- | --- | --- |
| **Uniform bento card grid of 4 KPIs above every view** | Pushes the user's real work queue below the fold on laptops | Compact single-line count header (`#19 of 20 · Filter: Needs sign-off`) straight into actionable work |
| **Gradient backdrop behind headlines + heavy drop shadows** | Adds visual noise on `Operate` surfaces and hurts contrast | Flat high-contrast surface tokens (`--dl-surface`, `--dl-border`) separated by clear hairline borders & whitespace |
| **Icon-in-circle stacked vertically above small gray subtext** | Cookie-cutter landing-page cliché wasted in product screens | Crisp inline label + disambiguating evidence row |
| **Small ALL-CAPS wide-tracked eyebrow labels on every box** | Reduces scannability when repeated across 10 sections | Clear typographic weight/scale hierarchy without noisy eyebrow clutter |
| **Four slightly different teammate pickers (`select` vs `combobox` vs `radio` vs modal)** | Breaks muscle memory & keyboard behavior across sibling screens | Consolidated shared picker verified via `teammate-picker-drift` peer scan |

## 3. Domain-Specificity Sanity Test

Cover the brand title in the top corner: could someone immediately tell whether this screen manages compliance evidence triage vs. a generic template dashboard? If not, strip filler cards and foreground the concrete domain evidence (`Q3-Payroll-Access-Export-v2-final.csv`, owner, missing report warning).

## 4. Before-and-After Copy Examples

| Weak Generic Copy | Crafted Operational Copy | Why It Matters |
| --- | --- | --- |
| `Error: Upload missing. Retry.` | `Failover-Restore-Report-missing.pdf was not uploaded. Attach an exception note or request upload from R. Alvarez before signing off.` | Tells the tired reviewer *which* artifact is missing, *why* approval is blocked, and *who* to contact |
| `Submit` / `Cancel` | `Sign off override` / `Keep draft & return` | Distinguishes committing an audit record from returning safely to the filtered queue |
| Placeholder `"Filter items..."` alone | Visible label `Filter queue:` + `<select>` option `Needs sign-off (4)` | Label remains readable while interacting; shows filtered scope immediately |

Run a final copy pass reading every error banner and modal title aloud: replace abstract internal jargon (`entityId`, `payload mismatch`) with the exact noun and recovery action the human sees.

## 5. Micro-Copy Red Flags (Catch Before Delivery)

- `"Are you sure?"` dialogs with two buttons labeled `"Yes"` and `"Cancel"` (use `"Flag #19 override"` vs `"Keep open"`).
- Truncating critical warnings at line 1 via `overflow: hidden; white-space: nowrap` without expandable context.
- Status badges using three synonyms on one screen (`Open`, `Unresolved`, `Pending Sign-Off`) for identical underlying state.
- Empty states saying `"No data found"` instead of distinguishing `"0 items match filter 'Needs sign-off' (Reset filters)"` from a genuinely empty queue.
- Keep toast and status confirmations strictly aligned with actual server completion—never announce *"Saved"* while writes remain optimistic and unverified.
- Prefer direct plain phrasing (`Missing upload`) over hedged bureaucratic wording (`An unexpected artifact absence occurred`).
