# Hosting 4-Layout Shared-State Trials Inside Storybook

Teams often iterate faster when interactive workflow trials live right alongside components inside their working Storybook instance rather than only in standalone `.design-loop/reports/*.html` artifacts.

## 1. Generating the Multi-Layout Playground Story

Generate an in-project interactive CSF3 playground pre-loaded with the messy 20th-review state directly into your Storybook directory:

```sh
node "$SKILL/scripts/engine.mjs" trial --root "$PRODUCT" --storybook "src/stories" --write --json
```

This creates `<slug>.playground.stories.tsx` containing:
- All **four distinct structural views** (`grid`, `split`, `focus`, `document`) in one shared React state hook cluster (`layout`, `activeId`, `filter`, `drafts`).
- Live state continuity so stakeholders can open Storybook, filter by `"Needs sign-off"`, type a draft note on `#19`, switch across tabs `A-D`, and verify zero state drops.
- A built-in `PreservesStateAcrossLayouts` CSF3 `play` assertion verifying layout switching in CI.

## 2. Keeping Playground Prototypes Separate From Production Shipping

Treat generated `*.playground.stories.tsx` files strictly as **evaluation workspaces** inside Storybook:
- Never import a `*.playground.stories.tsx` trial component directly inside production app routes (`ProductionFiles` automatically excludes `*.stories.*` from production scans).
- Once stakeholders choose the winning direction in Storybook, record that decision cleanly (`dl-compound` / `engine.mjs decisions --write`) and plan the real production integration slice via `dl-plan`, removing temporary trial stories if the team prefers keeping Storybook restricted to production primitives.

## 3. Verifying Rendered Playgrounds With Browser & Axe

Once Storybook builds the generated playground story cleanly, verify layout continuity and accessibility in headless Chromium:

```sh
node "$SKILL/scripts/engine.mjs" browser --build "storybook-static" --ids "designloop-twentieth-review-shared-state-layout-trial--preserves-state-across-layouts" --widths 375,1280 --axe --keyboard --root "$PRODUCT" --json
```

Confirm zero `axe.*` violations, intact focus indicators across tabs `grid`, `split`, `focus`, and `document`, and clean text wrapping on lookalike filenames at `375px`.

## 4. Custom Playground Fixtures Inside Storybook

When tailoring a playground for a specific component library workflow rather than the default compliance preset:
1. Author a minimal `trial-spec.json` with realistic domain records and pre-filled `initialDraft`.
2. Pass `--input path/to/trial-spec.json --storybook src/stories --write` to `engine.mjs trial` so Storybook hosts the custom domain trial without risking external script injection or state desynchronization across layout views.
3. Verify the generated story renders cleanly under both light and dark Storybook decorator themes before collecting owner feedback.
4. Keep the story ID descriptive (`DesignLoop/...`) and verify its interactive `play` test completes inside `engine.mjs storybook --compile` without timeout warnings.

## 5. Clean Retirement After Decision Lock-In

Once production implementation lands via `dl-build` and passes `dl-verify`, archive the playground story or promote its regression assertions into component unit/Storybook tests cleanly.
- Confirm offline CSP isolation holds even inside Storybook's static build output without unguarded inline script evaluations.
- Preserve the messy-data preset values (lookalike filenames and missing log) across regenerated trial rounds until the owner closes selection.
