# Spatial Rhythm, Layout Grouping & Responsive Survival

Visual calm comes from clear grouping boundaries rather than hiding information in nested dropdowns or cramming dense cards wall-to-wall.

## 1. Two-Speed Spacing Rhythm

Establish clean proximity cues so related controls read as a unit while independent sections stay visually separated:
- **Intra-group gap (`4px`–`8px`)**: Label to its input (`4px`–`6px`), closely paired action buttons (`Approve` + `Flag` + `Defer`), status badge beside its record ID.
- **Inter-group gap (`16px`–`24px`)**: Filter toolbar above record list, master queue column beside detail canvas (`>= 16px`), evidence preview block above draft sign-off bar, heading closer to the block it introduces than to the preceding section.
- Never apply arbitrary ad-hoc margins (`11px` / `19px`); stay on the existing project scale.

## 2. Mobile (`375px`) vs. Desktop (`1280px`) Fidelity

Verify layouts at both `375x812` and `1280x800` viewports via `engine.mjs browser` (`--widths 375,1280`):
- **No horizontal overflow**: Tables and filename headers must reflow cleanly or wrap within container bounds at `375px` (`min-width: 0` inside CSS grid/flex children!).
- **No vanishing disambiguation cues**: Collapsing a split layout (`grid-template-columns: 320px 1fr`) into a single stacked column on narrow screens must **keep** active filter state, current record indicator (`#19 of 20`), lookalike warning, and draft textarea visible without hiding actions off-screen.
- **Tap & pointer ergonomics**: Interactive buttons and rows keep `>= 40px` comfortable hit target height without crowding primary submit actions next to destructive deletes.

## 3. Eliminate Structural Clutter (`distill` Check)

Before adding another wrapper card, divider, or accordion:
- Ask whether whitespace + typography already separate the section—avoid "cards inside cards inside bordered containers".
- Keep persistent chrome lightweight on `Operate` workspaces so vertical space serves the actual user decision rather than oversized decorative headers.

## 4. Worked Responsive Verification (`375px` & `1280px`)

Verify concrete layout integrity at both extremes before marking UI edits complete:

```sh
node "$SKILL/scripts/engine.mjs" browser --build "$DIST" --widths 375,1280 --axe --keyboard --root "$PRODUCT" --json
```

Confirm specifically at `375px`:
1. Queue counter (`#19 of 20`), active filter pill, and evidence filename all wrap inside the screen without horizontal scrollbar overflow (`document.documentElement.scrollWidth <= 375`).
2. Split master-detail columns collapse cleanly via grid breakpoint (`@media (max-width: 760px) { grid-template-columns: 1fr; }`) with sticky active-item status intact above the draft note and sign-off controls.
3. Sibling action buttons (`Approve`, `Flag exception`, `Defer`) keep `>= 8px` gap so touch taps never mis-hit adjacent decisions.

## 5. Structural Distillation Examples

- Replace redundant nested card borders (`panel > card > sub-box`) with clean background contrast (`--dl-surface` vs `--dl-surface-muted`) and `16px` section gaps.
- Align grid column tracks explicitly (`minmax(0, 1fr)`) so long monospaced filenames wrap cleanly instead of expanding the track off-screen.
- Keep drawer close actions sticky or pinned cleanly at top-right so long document previews do not scroll the exit control off-viewport at `375px`.
- Verify zero clipped tooltips or hidden overflow scrollbars trap keyboard users navigating through table columns.
- Test with real browser zoom (`200%`) as well as narrow `375px` width to ensure inline tables and filename suffixes remain legible without overlapping labels.
- Keep sticky action controls accessible above mobile virtual keyboards when editing review notes.
