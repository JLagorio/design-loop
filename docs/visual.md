# Measure the rendered product

Use the installed plugin on an approved, local static build. The [browser guide](browser.md) describes the required project-local Playwright installation, optional axe and screenshot comparison, and network boundaries. No new package is required for the geometry checks. The static handler serves both relative assets and root paths such as `/assets/app.js`. Remote requests, writes over HTTP and WebSockets are blocked. The build and local Node dependencies must still be trusted. Use disposable test data.

## Compare viewports

Ask Design Loop to inspect the built gallery or application, compare narrow and wide layouts and trace the most consequential measured changes. For direct checks, set `SKILL` to the installed skill directory and `PRODUCT` to the approved project root.

```sh
node "$SKILL/scripts/engine.mjs" browser --root "$PRODUCT" --build storybook-static \
  --widths 375,768,1280 --keyboard --json

node "$SKILL/scripts/engine.mjs" browser --root "$PRODUCT" --build dist --html index.html \
  --widths 375,1280 --journey review/open-filter.json --keyboard --axe --json
```

The default check measures the final Storybook play state or the exported page after load and font readiness. For a client-rendered app, select a visible, stable target at the end of a journey to establish the intended state. A successful page load alone cannot establish that the app is hydrated.

### Approved HTML interactions

The second command expects a reviewer-approved JSON file inside the selected project. This example exercises an overlay, then checks dismissal.

```json
{
  "version": 1,
  "steps": [
    {"click": {"role": "button", "name": "Filter"}},
    {"visible": {"testId": "filter-panel"}},
    {"focused": {"testId": "filter-search"}},
    {"press": "Escape"},
    {"hidden": {"testId": "filter-panel"}},
    {"focused": {"role": "button", "name": "Filter"}}
  ]
}
```

- `click`, `visible`, `hidden` and `focused` accept a literal `testId` or an exact `role` and accessible `name`. Use unique targets. The supported roles are button, link, heading, menuitem, tab, radio, checkbox, switch, searchbox, textbox, combobox, listbox, option, dialog, alertdialog, region and treeitem.
- `press` accepts Tab, Shift+Tab, Enter, Escape, Space, ArrowDown, ArrowUp, ArrowLeft, ArrowRight, Home or End.
- End with an explicit assertion. Observe a target with `visible`, `focused` or `click` before checking that it becomes hidden. A role locator can stop matching when its accessible name or role changes. Use a stable test ID for disappearance checks. `focused` checks focus when the target is visible. Use separate journeys for the open and dismissed states when both require screenshots.
- The same steps run independently at each requested width. Instructions cannot inject scripts, navigate to a supplied URL or enter text. Click and key handlers can still change the running app. Review all steps before use and keep fixtures private.
- The result records the SHA-256 of the exact input, action names and completion of each attempted step. A failed step fails the case. Screenshot comparison rejects a different journey digest. For Storybook, use the story's own play assertions.

## Interpret the evidence

`cases[].visual` records document width, horizontal overflow, headings, measured controls and optional keyboard stops. Approximate control boxes are in CSS pixels relative to the viewport. Structural selectors use tags and sibling positions. They locate the measured DOM state and can change after a rerender. The engine does not copy control text or CSS class names into these selectors.

| Signal | Interpretation and follow-up |
| --- | --- |
| `layout.overflow` | Document width exceeds the viewport. This fails the case. Inner clipping can occur independently. |
| `layout.clipped` | A control crosses an ancestor with hidden or clipped overflow. Inspect the ancestor and any deliberate collapsing. Scrollable containers can reveal items later. |
| `layout.occluded` | None of five hit tests inside the visible rectangle hit the control or a descendant. Check overlays, unusual shapes and inactive background controls under a dialog. |
| `layout.small-target` | A non-inline pointer target measures below 24 CSS pixels on one axis. Check nearby spacing, larger associated labels and intentional exceptions. |
| `layout.heading-order` or `layout.heading-size` | Consecutive visible headings skip a level or reverse size emphasis. Inspect the actual section structure. |
| `focus.priority` | A positive tab index may alter the reading order. |
| `focus.hidden` or `focus.indicator` | A keyboard stop is out of view or lacks a measured change to outline, border, shadow, foreground or background. Parent and pseudo-element indicators, animations and initial focus can explain this. |

Geometry and focus heuristics are warnings. They do not establish a standards violation. Use a live keyboard and assistive technology to verify the experience. Separate frames, shadow trees and controls rendered outside a story's root need independent inspection.

With `--keyboard`, the engine sends Tab **after** the screenshot. The ordered stops begin from the app's current focus. The walk stops on a repeated selector, at the document boundary, outside the measured root, or when it exceeds the initial candidate inventory. The last case is reported as a changed surface. A repeated selector can be a valid dialog loop. Confirm reverse order, restoration and intentional containment separately.

`responsive` compares adjacent measured widths for each story or page. Each delta equals the narrower count minus the wider count. A positive clipping delta means more controls were flagged in the narrow sample. Counts alone cannot distinguish intentional substitutions from missing actions. Compare the two actual states. Missing measurements remain coverage gaps.

`storySourceHint` is an unverified relative import name from the built story index. The engine never opens a file specified by that hint. When a measured control declares a test ID, the engine checks the approved project's eligible JSX sources for exact literal `data-testid` matches. It returns candidate files and lines, including multiple owners. The ID itself stays out of the measurement output. Verify the source revision and active render path independently. Keep reports, browser errors, selectors and captures private.
