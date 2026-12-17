# Verification report · 0.5.0 beta

## What was exercised

| Check | Result |
| --- | --- |
| Clean install and build | The Linux run used Node 24.24.0, offline dependencies, strict TypeScript checks and a byte-for-byte bundle check. All 246 tests passed, including Chromium, with zero skips. |
| Native clients | Local plugin installs passed in Codex CLI, Claude Code, Gemini CLI and Antigravity. Each installed engine processed a three-file input in three batches, preserved existing notes and reported the host survey pending. A disposable Codex marketplace upgraded from 0.4.1 to 0.5.0. |
| Standalone engine | All eight synthetic evaluation scenarios passed on Node 22.18.0 and 24.24.0. |
| Source traversal | Separate synthetic tests exercised 8,201 entries in one directory, depth 60, UTF-16 with byte order marks, literal NUL separators, binary omissions, oversized files and changes between batches. |
| Cross-file links | A synthetic desktop screen linked a handler to an alias, a native command candidate and a test across one-file batches. A separate state navigation test distinguished screen selections from URLs. |
| Survey integrity | Tests covered valid citations, stale baselines, repeated text, unsafe paths, out-of-range lines and conflicting accounts. These checks validate references and record structure. Only a reviewer can assess the reasoning. |
| Repeat and upgrade | Tests covered legacy SQLite, untouched reruns, alias-only changes, recurrence after reverting source, missing outputs, human notes, rollbacks and stale generated pages. |
| Rendered example | The bundled Storybook example passed its browser, keyboard, retry, axe and visual comparison checks at 375 and 1280 CSS pixels. Both visual runs covered 14 cases. |

### Large synthetic application

During development a separate reviewer ran the built 0.5.0 candidate against 6,107 eligible files totaling 69,912,188 bytes. All 24 source batches completed. A screen at position 6,103 linked to a shared control, a POST through an alias, two tests and a late stylesheet. An independent hash matched the complete inventory. A repeat reused the run without refreshing outputs. Changing an alias or the late CSS invalidated the baseline.

The large fixture used mostly simple modules with filler comments. Its memory and duration do not predict those of a dense application. The engine bounds batches of source text. It still holds the working graph, findings, registry data and serialized outputs in memory, and must be able to parse the largest individual file.

### What remains unproven

Local client tests exercise installation, discovery and the executable. The host still has to invoke the right procedure, investigate each area, let independent reviewers work and report what remains. Natural-language activation across all clients, end-to-end desktop behavior and arbitrary application builds are outside the automated checks. Static links to tests do not establish that the tests ran or passed.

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

## Historical results for 0.4.1

This release tests two things together. A plain init should produce an inspectable project map and represent the application even when one folder or screen dominates the input. All examples here are synthetic. The [previous report](verification-0.4.0.md) covers the original executable init.

### Regression results

An independent test generated 1,259 eligible files totaling about 19 MiB. It placed a large collection of utilities ahead of shared controls and several feature areas, along with an ignored reference and a nested checkout. The test ran the released 0.4.0 bundle and the new standalone bundle on the same checkout.

| Observation | 0.4.0 | 0.4.1 |
| --- | --- | --- |
| Supported files read | 961 | 1,259 of 1,259 |
| Component declarations | 0 | 116 |
| Potential control reuse | 0 | 110 |
| Gallery signal | Unrelated index included | No gallery detected in the product |
| Distinct areas represented in the leading findings | 0 | 6 |

With the 0.4.1 byte cap explicitly reduced to 16 MiB, 1,079 files fit. The shared controls still appeared. The report explicitly marked incomplete coverage. Reducing the file cap to 100 retained representatives of all eight source areas. An unchanged rerun preserved all 24 checked paths. Results depend on project structure, limits and source syntax.

A second test generated 450 styled buttons in one area and one in each of five others. A third used 1,200 focus rules and five quieter stylesheets. Both originally saturated the analyzer before the planner saw later areas. After correcting retention, each generated six leads across six areas. See [the coverage policy](area-coverage.md) and [budget regressions](../tests/engine/finding-budget.test.ts).

### Release checks

| Scope | Observations |
| --- | --- |
| Clean Linux checkout | Node 24.24.0, strict TypeScript, byte-for-byte bundle and license checks. 175 tests passed with zero skips, including Chromium. |
| Standalone bundle | Eight [application scenarios](../evaluations/README.md) passed on Node 22.18.0 and 24.24.0. |
| Installed copies | Codex CLI 0.172.0-alpha.2, Claude Code 2.1.351, Gemini CLI 0.74.0 and Antigravity CLI 1.5.32 installed and discovered the package. A harness invoked each installed engine. All four produced the six notes, eleven registries, five working directories, dashboard and SQLite database. They found distinct issues across two areas and preserved owner text. |
| Upgrade | A fresh local Codex marketplace profile went from 0.4.0 to 0.4.1. The upgraded executable passed the same installation test. Separate SQLite migration probes preserved the legacy file, notes and review history. |
| Output integrity | Tests covered missing registries, manual edits, preflight conflicts, redirected paths and unchanged refresh. The engine preserved an edited report and kept graph history unchanged after a conflicting refresh. |
| Offline report | Chromium exercised area filters, paging beyond 300 rows, reset, search, printing, narrow layouts and viewing without JavaScript. |
| Storybook | The example built seven stories. All 14 Chromium cases at 375 and 1280 CSS pixels passed play and axe checks. Separate keyboard, retry and visual regression tests passed. |

### Limits

The client checks used local marketplace sources and directly exercised the installed executable. Live model selection, the contents of any particular work repository and actual reviewer judgment need field testing. Unobserved layers are left explicit. Static checks alone cannot verify a rendered workflow.
