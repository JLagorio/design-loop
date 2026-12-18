# Color, Contrast Floor & Project Token Discipline

Color in operational interfaces is semantic signal—never chrome wallpaper. Every edited style rule must trace cleanly back to the project's existing design system tokens and meet contrast thresholds across all interactive states.

## 1. Non-Negotiable Contrast Floor

Measure actual computed pairs (never guess from hex memory) across light and dark modes:
- **Body copy, metadata, table values & placeholder-free helper text**: Minimum **`4.5:1`** contrast ratio against its real containing background surface (not assuming pure white/black page root).
- **Large headings (`>= 24px` or `>= 19px` bold), interactive borders, icons carrying meaning, and `:focus-visible` outlines**: Minimum **`3:1`** against adjacent pixels.
- **Tinted neutrals over raw mid-gray**: Derive muted labels from the surface hue (`ink-muted` / surface blend) rather than flat `#9ca3af` gray that dips below `3.5:1` on tinted cards or warning banners.

## 2. Project Token Alignment (`craft-audit.mjs`)

Run `scripts/craft-audit.mjs` before and after styling edits to catch `design.raw-color`, `design.contrast`, and `design.duplicate-style` findings:
- Use existing `:root` CSS custom properties or Tailwind/design-system tokens reported by `engine.mjs design`.
- Never invent an un-tokenized one-off spacing (`13px` beside systematic `12px`), radius (`7px` beside `8px`), or color hex when a semantic project token already represents that state (`--accent`, `--warn-bg`, `--danger-ink`).
- Check **all** states of a shared token—overriding a default text color to improve dark banners can silently break contrast on light badges or disabled buttons.

## 3. Semantic State Separation

Reserve color saturation for actionable status rather than decorative backgrounds:
- **Draft / In-Progress**: Neutral surface + clear border cues (never confused with saved confirmation).
- **Pending / Queued**: Distinct subtle amber/blue indicator showing background/collaborator work not yet final.
- **Committed / Signed Off**: Clear green check/badge with zero ambiguity over whether the record saved.
- **Failed / Missing Artifact**: High-contrast error surface + concrete next recovery step.

Never encode status by color alone—pair color shifts with explicit text labels (`Lookalike filename`, `Missing artifact`, `Approved`) for color-vision accessibility.

## 4. Worked Color & Contrast Audit Workflow

1. Run `node skills/dl-craft/scripts/craft-audit.mjs --root "$PRODUCT" --target "$FILE"` to list `design.contrast`, `design.raw-color`, and available `:root` custom properties.
2. Replace bare hex overrides matching an existing semantic token *only* after checking light, dark, hover, focus, and disabled selectors using that token.
3. For dynamic warning banners (`--warn-bg`, `--danger-bg`), verify body text meets `>= 4.5:1` (`--warn-ink: #78350f` on `#fef3c7` > `7:1`) and border outlines meet `>= 3:1`.

## 5. Theme Token Fallback Example

```css
:root {
  --dl-surface: #ffffff;
  --dl-ink: #131820;
  --dl-ink-muted: #4b5563; /* >= 7:1 on white, >= 5.2:1 on muted slate */
  --dl-accent: #1d4ed8;
  --dl-focus-ring: 2px solid var(--dl-accent);
}
```

Never hardcode light-mode white text inside shared utility components that could render inside dark themes without token indirection.
