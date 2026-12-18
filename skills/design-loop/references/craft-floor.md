# Design Craft Floor — Required Standards Before UI Edits

Load this baseline before creating or editing any UI component, layout, or stylesheet. Never fall below this floor even on a small fix or prototype.

## Spatial, Typographic & Numeric Hierarchy

- **First-glance answer**: Primary identity, status, and consequential action must be distinguishable in one glance without hovering tooltips or opening drawers.
- **Readable measure**: Constrain multi-line descriptions, banners, and review notes to `60–75ch` (`max-width: 68ch`). Avoid edge-to-edge prose spanning wide monitors.
- **Spacing rhythm**: Keep spacing tight within a related control group (`4–8px`) and distinctly wider between separate sections or record clusters (`16–24px`).
- **Aligned numbers**: Always set `font-variant-numeric: tabular-nums` on counts, positions (`#19 of 20`), dates, scores, and currency/table columns so scanning across rows never jitters.
- **Messy-data resilience**: Test long or near-identical filenames (`v2.csv` vs `v2-final.csv`) without blind mid-truncation that hides the distinguishing suffix; render explicit empty, missing-artifact, and partial-failure states rather than hiding gaps.

## Interaction, Keyboard & State Continuity

- **Focus visibility & return**: Never suppress `:focus` / `:focus-visible` without a high-contrast replacement ring (`>= 2px` offset). Closing a modal, drawer, or detail panel must restore keyboard focus to the initiating control.
- **Place & filter survival**: Closing a panel or returning from item #6 to item #7 must preserve active search/filter state, sort order, and unsaved draft notes (`filter-reset-on-close` must be avoided unless triggered by an explicit *Clear filters* action).
- **Prototype-to-production parity**: Keep keyboard shortcuts (`J`/`K`, `A`/`F`/`D`, Escape), live status announcements (`aria-live="polite"`), and distinct **draft**, **pending**, **committed**, and **failed** visual states intact when promoting a validated trial into production code.
- **Existing peer reuse**: Check `node "$SKILL/scripts/engine.mjs" peers --target "$FILE" --root "$PRODUCT"` before introducing any new picker, modal, badge, or button variant—do not add a 5th inconsistent teammate picker.

## Contrast & Refuse / Anti-Slop Checklist

- Maintain `>= 4.5:1` contrast for body/secondary labels and `>= 3:1` for UI borders, icons, and focus indicators across light and dark themes.
- **Refuse**: Gradient card soup, gratuitous glow shadows, uniform metric-card bento filler with no user task, decorative badges/icons that repeat adjacent text, and custom clickable `<div>`/`<span>` elements without full keyboard/button semantics.
- Keep production styling aligned with existing project CSS custom properties / tokens reported by `engine.mjs design`.

