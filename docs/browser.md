# Browser and Storybook verification

Use this check when a product has a static Storybook build or an exported HTML surface. For example, ask your coding agent to “run Design Loop on the existing Storybook build at 375 and 1280 pixels, include axe, and show exactly which stories completed interactions.” Include the product directory when a workspace contains several apps.

## Run from a product checkout

Choose an existing build from the revision under review. If the build is stale, run the product's reviewed build command first. The browser check itself never runs a build script, reads a dev server configuration or installs packages. The target project needs a local `playwright` or `playwright-core` with Chromium available. Use a version of Playwright with WebSocket routing support. The optional checks below use that project's `axe-core` and `pngjs`. The [Storybook example](../examples/storybook/README.md) includes these dependencies.

Set `SKILL` to the installed plugin's `skills/design-loop` directory. Run from the target project's root, where its dependencies are installed.

```sh
SKILL=/absolute/path/to/design-loop/skills/design-loop
node "$SKILL/scripts/engine.mjs" browser --root . --build storybook-static \
  --widths 375,1280 --axe --json
```

By default, the engine checks every story entry in `storybook-static/index.json` at 375 and 1280 CSS pixels. It skips docs and test-only entries. Choose a subset with exact, comma-separated IDs from the index. Each story runs in a separate Chromium context at each width. The default timeout is 15 seconds per case. You can set project defaults for widths, timeout and axe in [the optional configuration](../examples/config.toml). Explicit CLI options take precedence.

```sh
node "$SKILL/scripts/engine.mjs" browser --root . \
  --ids repair-desk-technician-assignment--ready,repair-desk-technician-assignment--undo \
  --widths 320,768,1280 --timeout-ms 20000 --axe --json
```

For an exported web page, give the static directory and the HTML path inside it. This inspects the state after page load and font readiness. It does not drive product-specific interactions or wait for application-specific hydration.

```sh
node "$SKILL/scripts/engine.mjs" browser --root . --build dist --html checkout/index.html \
  --widths 390,1440 --json
```

## Read the evidence

Each case reports the ID, width, outcome, play status and axe status. Findings include a rule and message. A file reference points to the built page at line 1. Use the story ID to trace a failure back to source.

| Result | Meaning |
| --- | --- |
| `play: passed` | Storybook exposed a play function and reported successful completion for the requested ID. |
| `play: not-defined` | No interaction was detected. A warning identifies this gap. Review whether the story needs a play assertion. |
| `play: failed` or `unverified` | Storybook reported failure, an expected play was missing or completion could not be confirmed. Inspect the failed case. |
| `play: not-applicable` | Static HTML mode has no Storybook play lifecycle. |
| `axe: passed` | axe executed rules and found no violations in the component root or exported document. Review incomplete rules manually. |
| `axe: skipped` | Only the default checks ran. Add `--axe` to request a full axe run. |

Checks fail on browser errors, unavailable assets, blocked requests, empty output, document-level horizontal overflow, unnamed common controls, axe violations and visual mismatches. Warnings can coexist with an overall pass. The CLI exits with 0 for a pass, 1 for failed checks or 2 for input and setup errors. An unsupported Storybook lifecycle can cause a timeout. The integration suite exercises Storybook 11.0.7. A rendered canvas alone cannot establish that interactions succeeded.

## Compare screenshots

Record a reference from a reviewed state. A capture directory must be new, under the project root, outside the build and have an existing parent. Preserve this reference when rebuilding the product. Use identical IDs, widths, browser version, platform and fonts for comparisons.

```sh
node "$SKILL/scripts/engine.mjs" browser --root . --capture review-base --json
# After rebuilding the candidate in the same environment
node "$SKILL/scripts/engine.mjs" browser --root . \
  --baseline review-base --capture review-candidate --json
```

Capture writes full-page PNGs. Successful matrices receive a manifest with case settings and image hashes. Comparison requires `pngjs`. A changed dimension fails. For same-size images, the threshold allows up to 32 changed pixels only when every channel difference is at most 8 out of 255. Larger differences produce a failure and a `.diff.png` mask. Failed runs leave available evidence in the new directory without certifying a new baseline. Use a fresh destination for each rerun.

## Limits and review

- Use a trusted checkout with trusted installed dependencies. Playwright runs local Node packages, and Chromium executes the static build. This process does not provide a sandbox for untrusted software. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` only to a trusted local executable if the default Chromium path is unavailable.
- The engine intercepts HTTP requests on a synthetic loopback origin. No port is opened. Only local GET and HEAD requests for public, regular files under the chosen build are served. Remote requests and WebSockets are blocked, service workers are disabled, and symlinked or hard-linked assets are refused. Supply local fonts and fixture data. A project requiring live APIs needs a separate integration test.
- Keep screenshots and findings private. Both can include sensitive application data. No screenshots are saved without `--capture`.
- A passing result covers the selected Chromium states. Check clipped content, real keyboard and assistive technology behavior, expected business outcomes and other browsers separately. Ask an independent reviewer to rebuild the same revision, rerun the matrix, inspect missing interaction coverage and judge visual changes before approval.

## Reproduce the engine tests

From a development checkout with dependencies installed, use `npm run test:browser` for inventory, path, evidence and pixel-threshold tests. Set `BROWSER_FIXTURE` to the root of a built copy of the Storybook example to include real browser checks.

```sh
BROWSER_FIXTURE="$PWD/examples/storybook" npm run test:browser
```

Integration tests modify temporary copies of the static files. They compare repeated captures, introduce a mobile-only overflow, break a play assertion, remove a play implementation, and check an exported page with a missing control label and blocked requests. The original build is preserved.
