# Rendered Browser Verification, Axe & Condition-Based Waiting

Source-code reading cannot verify computed CSS contrast, horizontal scroll overflow at `375px`, z-index click interception, or real focus return. Always run rendered checks on real builds whenever a browser harness or Storybook build is present.

## 1. Running Engine Browser & Accessibility Inspection

Run against a static HTML preview (`.design-loop/reports/trial-*.html`) or an approved Storybook build directory:

```sh
node "$SKILL/scripts/engine.mjs" browser --build "$DIST" --widths 375,1280 --axe --keyboard --root "$PRODUCT" --json
```

Verify zero blocking findings across:
- `a11y.unnamed`: unnamed interactive buttons/inputs
- `axe.*`: contrast, ARIA role validity, landmark structure
- `browser.empty`: accidental blank screen / zero-opacity containers
- `network.blocked`: stray external network fetches leaking offline isolation.

## 2. Condition-Based Waiting (Zero Arbitrary `sleep()` Flakes)

When writing Playwright specs, Storybook `play` functions, or browser journeys inside `.design-loop/`:
- **Never** write arbitrary `waitForTimeout(300)` or `setTimeout(500)` guessing UI transition timing.
- **Always** await observable DOM/state conditions (`await expect(page.getByRole('status')).toContainText(...)`, `await waitFor(() => ...)`) so tests pass reliably under CI load AND fail fast with clear diagnostics when an actual transition breaks.

## 3. Visual Baseline Regression Discipline

When comparing against preserved `--baseline DIR` screenshots:
- Lock viewport widths (`375`, `1280`), fixture data, theme, and settled motion state identically before comparing.
- Treat visual deltas honestly: explain *what shifted, why, and whether neighboring components clipped or moved*—never blindly regenerate expected baselines just to silence a failed visual diff.

## 4. Worked Condition-Based Play Assertion Example

```ts
// Correct: wait for observable ARIA live update rather than guessing a timeout
focusTab.click()
const liveBanner = canvasElement.querySelector('[role="status"]')
await waitFor(() => {
  expect(liveBanner?.textContent).toContain('One Decision at a Time')
  expect(canvasElement.querySelector('textarea')?.value).toContain('Verify payroll')
})
```

Always fail closed when headless Chromium is unavailable rather than claiming rendered visual checks passed from source inspection alone.

## 5. Browser Verification Checklist

1. Capture clean screenshots at `375px` and `1280px` with zero horizontal scroll overflow.
2. Confirm `--axe` returns zero contrast, focus, or unlabeled-control violations on all interactive controls.
3. Confirm keyboard navigation reaches primary actions, switch tabs, and returns focus cleanly on modal Escape.
