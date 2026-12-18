# Fresh-Context Claim Verification (During Think-Time)

Product explorations fail silently when plans inherit unverified claims from earlier dialogue (*"no retry helper exists yet"* or *"`AssessmentDetail` already preserves filters on close"*). Verify checkable claims against actual files using a fresh context **before** finalizing recommendations or entering `dl-plan`.

## 1. Which Claims Must Be Verified

Flag every checkable factual claim surfaced during exploration:
- **Absence claims**: *"No shared teammate picker exists in `src/ui/`."*
- **State-survival claims**: *"Closing the review drawer keeps active search filters intact."*
- **Consequence & concurrency claims**: *"Signing off updates only the selected record without mutating sibling rows."*
- **Citation claims**: Specific paths, symbol names, CSS tokens, or test assertions referenced in the synthesis.

Behavioral hypotheses about humans (e.g., *"Leads review 20 items consecutively"*) stay explicitly labeled as **assumptions to test in `dl-trial`**—never ask a static code reader to certify human preferences.

## 2. Parallel Execution Timing (Zero Added Wait)

When entering confirmation with the owner (or right before handing off to `dl-plan`):
1. Dispatch one lightweight read-only verifier (`file_search` / `read_file` budget ~15 targeted reads) alongside your message so it runs during the user's review time.
2. Provide only: the numbered claim list + repo root + `explore-context.mjs` evidence paths—omit your conversational rationale.

```text
Verify each factual claim directly against codebase reads (do not edit files):
1. `AssessmentDetail.tsx` preserves active `filter` when Escape/Close runs.
2. `src/ui/` exports an existing keyboard-accessible teammate combobox.
Return per claim: CONFIRMED (file:line) | REFUTED (contradiction at file:line) | UNVERIFIABLE.
```

## 3. Verdict Schema & Handling

Require a strict per-claim verdict:
- **Confirmed (`file:line`)**: Cite the exact verifying line or symbol.
- **Refuted (`file:line`)**: Supply the contradicting code (e.g., `handleClosePanel` calls `setFilter('')` at `line 14`).
- **Unverifiable**: Mark explicitly as an open assumption in `Carrying forward:` / risk register so `dl-plan` schedules a failing check first.

Any **Refuted** claim forces immediate correction of the synthesis or `One Decision` trade-off before entering `dl-plan` or `dl-build`.

## 4. Worked Claim-Verification Dispatch Example

```markdown
Claims Verified Against Codebase (Fresh Read-Only Check):
1. "No shared assignee picker exists in src/ui/." -> REFUTED (`src/Assessments/AccessSection.tsx:2` uses `role="combobox"` while 3 siblings diverge: `teammate-picker-drift`).
2. "Closing the detail drawer keeps queue filter state." -> REFUTED (`src/Assessments/AssessmentDetail.tsx:7` calls `setFilter('')` inside `handleClosePanel`).
3. "Assessments use `--dl-accent` token." -> CONFIRMED (`src/tokens.css:2`).
```

Recording these verdicts cleanly before proposing solutions prevents `dl-plan` from building on false assumptions about existing controls or state survival.
