# Verification report · 0.3.0 private beta

Separate reviewers tested the engine, graph, learning, browser behavior and native packaging with disposable synthetic products. The table reports local observations from Linux. The [0.2 report](verification-0.2.md) retains the previous prompt expansion, upgrade and lifecycle experiments. Those earlier results do not establish the behavior of new client releases.

## Results

| Scope | Evidence |
| --- | --- |
| Clean checkout | Locked development install, strict TypeScript checks, byte-for-byte bundle and license comparison, 91 tests passed with zero skips on Node 24.24.0 with Chromium. |
| Standalone engine | All seven [application scenarios](../evaluations/README.md) passed on Node 22.18.0 and 24.24.0 outside the dependency tree. |
| Native packages | Codex CLI 0.172.0-alpha.2, Claude Code 2.1.351, Gemini CLI 0.74.0 and Antigravity CLI 1.5.32 installed and discovered the plugin using a local source and disposable profiles. All four installed copies ran the engine against a separate product. Default scans left application files unchanged. Explicit saves stayed inside that product. |
| Static analysis | Independent fixtures exercised imports, re-exports, excluded story exports, CSS imports, focus overrides, token references and parser failures. The gallery had seven story-to-render links, three CSS tokens and one informational spacing finding. |
| Browser | A clean Storybook 11.0.7 build had seven stories. At 375 and 1280 CSS pixels all 14 cases passed their play assertions and axe checks in Chromium 158. The example's separate keyboard, retry and visual suites passed. |
| Snapshots | SQLite row counts and integrity, read-only history, drift, lock recovery, exclusive report creation, filtering and offline HTML with JavaScript disabled were exercised. Layout checks covered 320 through 1280 px. |
| Reviews and learning | Synthetic participants exercised role separation, altered evidence, stale source reviews, incomplete trials, conflicting lessons, adoption, retirement and cross-product isolation. Five masked pairs and two synthetic ballots produced the expected guardrail results. |
| Optional MCP | All five tools were exercised over stdio. A separate Python MCP SDK 1.29.0 client negotiated 2025-11-25 and observed a current review become paused after the underlying source changed. This external test client is not part of the plugin. |

## What failed during testing

- Adding `.repair { min-width: 480px }` in a throwaway copy and rebuilding preserved every indexed story ID. The browser detected a 498 px document at 375 px in all seven mobile cases. Desktop still passed. An independent mobile-only color change triggered visual differences in all seven narrow cases and none on desktop.
- Initially an invisible heading and an empty full-height wrapper passed the render check. Both now fail with `browser.empty` without certifying a screenshot baseline. Keyboard and visual review remain necessary for occlusion, clipping and real usability.
- Source impact queries initially obscured incomplete parses. They now surface findings and coverage gaps. Other corrected cases include quoted CSS text incorrectly counted as token use, missing local stylesheet imports, excluded story exports and outline overrides.
- An earlier proposal could outlive a replaced source review. Proposals now bind source review bytes and required trial cases. Simultaneously adopted conflicting guidance is withheld from recall until reconciled. The individual review receipts can still be current. The host remains responsible for reviewer identity, isolation and the quality of the tests.
- A reader could hold the database open during a save and strand a new HTML file. A lock now fails before report creation. A subsequent save succeeded after the reader closed.

## Reproduce

Run from a clean maintainer checkout. Browser tests use a trusted local example and an installed Chromium. For a managed browser, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to its approved executable instead of downloading one.

```sh
npm ci
npm ci --prefix examples/storybook
(cd examples/storybook && npx --no-install playwright install chromium)
npm run check --prefix examples/storybook
BROWSER_FIXTURE=examples/storybook npm run check
node tests/storybook-browser.mjs
node tests/storybook-visual.mjs
node skills/design-loop/scripts/engine.mjs browser --root examples/storybook --axe --json
```

Without a built gallery, the integration cases in the browser suite skip. The report's interactive check also needs Chromium. The [automation workflow](../.github/workflows/verify.yml) sets up these prerequisites. Native smoke tests are separate. Run the following in a clean checkout without development packages, with the relevant clients on PATH.

```sh
bash tests/hosts/codex.sh
bash tests/hosts/claude.sh
bash tests/hosts/google.sh
```

## Limits

Local installation does not test private GitHub authentication from another machine, desktop clients or live provider invocation. The analysis is based on syntax, conventions and eligible files. Barrel exports can add unrelated consumers to impact results. Unknown stacks need manual verification. Chromium checks do not cover every browser, assistive technology, or a real production user journey. The comparison fixtures measure program behavior only. No measured improvement in human design preference or agent performance is claimed.
