# Investigate Before Asking

Work alongside the owner. Understand what they actually need from this turn, what constraints are fixed, what premises remain provisional, and what they ruled out. Never ask a question that the codebase, prior decisions, or surrounding files already answer.

## 1. Classify Scope Tier First

Right-size the investigation before launching agents or reading the entire repo:

| Tier | When It Applies | Investigation Budget | Output Destination |
| --- | --- | --- | --- |
| **Lightweight** | Single-component tweak, narrow bug, or well-bounded copy/behavior question | Read the target file, immediate caller, and relevant test; skip broad surveys | Direct reply in chat; no plan file needed |
| **Standard** | Multi-screen interaction, competing workflow shapes, or panel/filter/state bug | Run `peers --target`, check `.design-loop/decisions/`, trace handler to persisted state | Structured recommendation + optional `engine.mjs trial` preview |
| **Deep** | New workflow, competing roles (`column` vs. `row`), partial-write risk, or cross-feature redesign | Parallel unanchored specialists (`product-strategist`, `user-researcher`, `interaction-designer`, `staff-engineer`) + `independent-challenger` | Trial comparison + vertical-slice specification |

## 2. Look Before You Ask

Follow the chain from user trigger to final persisted state before speaking:

1. **Prior rationale & settled choices**: Check `.design-loop/decisions/*.md` via `decisions --query ...` and any existing notes. Separate owner-settled choices (**Reuse**) from challenged assumptions (**Challenge**) or drifted source citations (**Revisit**).
2. **Real episode & trace**: Follow the entry event (`onClick`, `onSubmit`, route transition) into the state owner, API/storage write, and reload/re-entry path. Check sibling tests to see what is actually asserted vs. merely assumed.
3. **Four unsaid workflow questions**:
   - **Starting point**: What happened during reviews 1–19 before the user reached this moment?
   - **Interruption**: What survives if the user answers a phone call, closes a panel between item 6 and item 7, or reloads?
   - **Evidence**: Which exact columns, filenames, owners, or timestamps prevent a silent wrong click?
   - **Commitment**: Is the action reversible, clearly scoped, and isolated from neighbor rows?
4. **Separate fact from guess**: Never infer user frequency, role priority, or workflow preference from static source code alone. Label source behavior (`file:line`), runtime observation, and explicit hypothesis separately.

## 3. Try to Prove Yourself Wrong

Always run a deliberate falsification pass on your initial reading:

- Look for a second entry point, a competing role (`Column` finish-one-record vs. `Row` audit-one-check), or a close/cancel path that clears active filter state.
- Check lookalike inputs (`v2.csv` vs. `v2-final.csv`), missing files, and concurrent edits by another collaborator.
- If a comparison target cannot be read locally, state the missing evidence plainly rather than inventing how it behaves.

## 4. First-Message Shape & Progress Rule

Keep the opening response crisp (~200 words for clear specs; concise bullets for open problems):

- Echo the core goal and workday context in the owner's vocabulary (avoid dumping raw internal filenames unless they asked about code).
- Report only findings that change what we should build (`file:line` in parentheses when technical).
- If one consequential ambiguity blocks direction, state your provisional recommendation, name the exact cost of each option, and ask **one concrete question** while continuing non-blocked checks.
- If the owner opts out of exploratory dialogue or wants a direct proposal, close with a concrete *"If I were designing this myself..."* draft they can immediately approve or correct.

On subsequent turns, retain active goals and constraints, drop invalidated options immediately, re-check affected consumers and tests, and stop revisiting settled decisions unless new counterevidence invalidates them.
