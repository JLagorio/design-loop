# Verification report · 0.4.0 beta

The principal regression case is an existing application with just two notes. The executable must inspect the application, produce a real report and preserve both files. Tests used disposable synthetic products and local client profiles. No company application, model session or API key was used.

## Evidence

| Scope | Observations |
| --- | --- |
| Clean Linux checkout | Node 24.24.0, strict TypeScript, reproducible bundle and license checks. 140 tests passed with zero skips, including Chromium. |
| Standalone engine | All eight [application scenarios](../evaluations/README.md) passed on Node 22.18.0 and 24.24.0 outside the development dependency tree. |
| Native packages | Codex CLI 0.172.0-alpha.2, Claude Code 2.1.351, Gemini CLI 0.74.0 and Antigravity CLI 1.5.32 installed and discovered the package. A harness ran the engine from each installed copy. All four identified the seeded custom control, generated offline HTML and preserved existing product and design notes. |
| Migration and repeat runs | Re-selecting the plugin using a refreshed local Codex source upgraded 0.3.0 to 0.4.0. A separate v0.3.0 graph and SQLite history survived init. Repeat input reused the report. Rust-only changes invalidated the baseline without duplicating the graph. Tampered reports were preserved. |
| Frontend | Independent probes tested private and shared buttons, import cycles, direct I/O, CSS tokens across sibling apps, malformed config and capped results. A synthetic inbox yielded a focus warning, a shared view importing feature code and a styled native button with a related shared implementation. |
| Offline report | Controls, search, filtering, reset, narrow layout, printing and reading without JavaScript were exercised. The generated example fit widths from 320 to 1440 CSS pixels. |
| Storybook | Storybook 11.0.7 built seven stories. All 14 Chromium cases at widths 375 and 1280 passed play assertions and axe checks. Separate keyboard, retry and visual regression checks passed. |
| Review lifecycle | Tests exercised role separation, pending status, original case retention, stale evidence and repair limits across review IDs. Synthetic reviewer responses exercise the protocol only. |

## Corrections from independent tests

- A private button helper in a feature could be suggested for reuse across unrelated screens. Directory-based matches now require an exported control.
- A token in a sibling application could obscure one-off styles. The style analysis now counts values inside the detected app or package.
- A less-than comparison could count as JSX. JSX coverage now requires parsed JSX. Fixtures and stories no longer supply production UI coverage.
- A skipped Storybook link could change the report without changing its fingerprint. Profile limits now participate in identity.
- A repeat assignment with different identities conflicted with immutable evidence. The handoff now identifies the review ID and explains resumption or reassignment.

## Limits

The client checks used local marketplace sources. They exercise package registration and the installed executable. They do not show that a live model on every client will follow a short prompt or that a work machine is running the updated copy. An actual field run is the next release criterion. Static findings remain candidates until verified against the intended behavior and rendered application. See [scope and evidence](init.md), [the previous beta](verification-0.3.md) and [the roadmap](roadmap.md).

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
