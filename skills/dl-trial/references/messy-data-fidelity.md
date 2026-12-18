# Messy-Data Fidelity: Testing the Twentieth Review of the Day

Idealized mock data ("Item 1 · Upload complete · Alice") makes every UI layout look effortless. Real product defects hide in tired repetition, lookalike names, missing files, and mid-review interruptions.

## 1. Mandatory Messy-Data Checklist

Every interactive trial generated via `make-trial-spec.mjs` or `templates/trial-spec.template.json` must start mid-queue under real operational friction:

| Friction Dimension | Required Trial State | Why Clean Fixtures Miss It |
| --- | --- | --- |
| **Queue Fatigue** | Start active at **`#19 of 20`** with an active filter (`Needs sign-off`), never at #1 of 3 empty rows | Reveals dropped scroll position, missing totals, and hidden progress cues |
| **Lookalike Filenames** | Pair two items whose filenames share a long prefix and differ only near the suffix (`Q3-Payroll-Access-Export-v2.csv` vs `Q3-Payroll-Access-Export-v2-final.csv`) | Exposes CSS truncation (`ellipsis`) that hides `-final` and causes wrong sign-offs |
| **Missing Evidence** | Include at least one record where the expected report never uploaded (`evidenceStatus: "missing"`) | Tests whether approval buttons stay dangerously enabled when evidence is absent |
| **Half-Typed Draft** | Pre-populate an unsaved partial note on `#19` (`"Verify payroll export date before..."`) | Proves whether switching layouts or closing a panel loses in-progress work |
| **Call Interruption** | Include a one-click **"Simulate Call Interruption"** toggle displaying what remains visible upon return | Tests orientation recovery after 10 minutes away |
| **Concurrent Update** | Include a **"Collaborator Updates #18"** toggle simulating an orthogonal Row specialist finishing `#18` | Surfaces stale state and prevents blind overwrites |

## 2. Project Visual Fidelity (No Generic Sandboxes)

Always run `make-trial-spec.mjs` from the target project root so `engine.mjs trial` injects the project's safe CSS custom properties (`--*` tokens) automatically:
- Use `--storybook <dir>` alongside `--build` whenever the project uses Storybook so the owner can inspect the shared-state 4-layout playground directly inside their working pattern library (`PreservesStateAcrossLayouts` play test included).
- Keep all trial CSS, JS, and Storybook playgrounds strictly offline (SHA-256 CSP on inline scripts/styles, zero external fonts/CDNs, full HTML escaping of user strings).

## 3. Worked Failure Check During Walkthrough

Have the owner (or browser subagent) perform this exact 45-second sequence across views:
1. Confirm item **`#19 of 20`** (`Q3-Payroll-Access-Export-v2-final.csv`) is active under filter **`Needs sign-off`** with its partial draft note intact.
2. Switch **List beside evidence** -> **One decision at a time**, confirm `#view-shift` warns that peer queue rows disappeared, and verify the draft note stayed intact.
3. Click **Simulate Call Interruption** and **Collaborator Updates #18** to verify orientation recovery banners remain legible at both `1280px` and `375px`.
4. Inspect `#20` (`Failover-Restore-Report-missing.pdf`) in **Start with the document** to see how clearly missing evidence blocks rubber-stamp sign-off.

## 4. Customizing `--input` Without Breaking Reality

When tailoring a custom JSON trial via `--input`, avoid sanitizing away domain friction:
- Keep at least one **prefix-colliding pair** (`-v2.csv` vs `-v2-final.csv`) to test list/filename scanning.
- Keep `initialDraft` non-empty on the starting `activeId` so switching tabs proves unsaved edits survive.
- Never load external images, third-party scripts, or production credentials—`engine.mjs trial` blocks outbound requests strictly via CSP.
- Include realistic owner names and timestamps across at least 4 records so dense layouts face genuine scan competition.

## 5. Minimum Browser Check Before Presenting Trial

Run at least `375px` & `1280px` layout verification on `.design-loop/reports/trial-*.html` when Chromium is available:

```sh
node "$SKILL/scripts/engine.mjs" browser --build ".design-loop/reports" --html "trial-messy-review-trial-<hash>.html" --widths 375,1280 --axe --root "$PRODUCT" --json
```
