# Interaction Continuity, Keyboard Ergonomics & Lifecycle States

A visually clean screen still fails users if closing a detail panel wipes their filter, focus disappears into `<body>`, or a validated prototype shortcut vanishes in production.

## 1. Focus Visibility & Focus Return

- **Visible keyboard indicator**: Never write `outline: none` or `outline: 0` unless paired directly with an explicit high-contrast `:focus-visible` ring (`>= 2px`, `2px` offset, `>= 3:1` contrast). `craft-audit.mjs` flags `design.focus` violations automatically.
- **Restore initiating focus on close**: Opening item `#6` in a drawer/modal/split pane and pressing `Escape` or clicking *Close* must return keyboard focus to row `#6`'s trigger—not reset to top of document—so pressing `Tab` or `Down` / `J` reaches `#7` cleanly.
- **Semantic interactive elements**: Use native `<button type="button">`, `<a href>`, `<select>`, and proper ARIA `role="tablist"` / `role="combobox"` controls—never raw clickable `<div onClick>` (`design.clickable` check).

## 2. Zero Place Loss (`filter-reset-on-close` Ban)

Treat losing a user's queue position as a high-severity defect:
- Close, Cancel, Dismiss, and Back handlers must **never** call `setFilter('')`, `setSearchTerm('')`, or `resetQuery()` implicitly. (`peers --target` flags `filter-reset-on-close`).
- Filter clearing happens **only** when the user explicitly clicks *Clear filters* or switches intentionally to an unrelated queue route.
- Preserve unsaved draft notes (`drafts[activeId]`) cleanly when toggling views or handling background status updates.

## 3. Prototype-to-Production Shortcut & Live-Region Parity

When implementing an owner-approved trial (`dl-trial`):
- Preserve every validated shortcut (`J`/`K` step items, `A`/`F`/`D` decision triage, ignoring keystrokes while typing inside `<textarea>`/`<input>`/`<select>`).
- Keep `role="status"` / `aria-live="polite"` announcements on mode shifts and async updates.
- Represent **Draft**, **Pending**, **Committed**, and **Failed** as four visibly distinct UI states so an unconfirmed edit never mimics a completed server save.

## 4. Reusing Peer Pickers Before Writing New Ones

Before creating any assignee/teammate selector, search input, or dialog, run `scripts/craft-audit.mjs --root "$PRODUCT" --target "$FILE"` to catch `teammate-picker-drift` and reuse the project's established accessible picker.

## 5. Worked Keyboard, Focus-Return & Filter Persistence Pattern

```tsx
const triggerRef = useRef<HTMLButtonElement | null>(null)
// Closing the panel restores focus to the triggering item WITHOUT clearing filter:
function handleClosePanel() {
  setOpen(false)
  requestAnimationFrame(() => triggerRef.current?.focus())
}
// Separate explicit button for clearing active filters:
function handleClearFilters() {
  setFilter('All')
}
```

Confirm manually and in unit/Story tests: opening row #6 with filter `"Needs sign-off"`, pressing `Escape` / Close leaves `"Needs sign-off"` intact, places focus on row #6, and ignores `J/K/A/F/D` shortcuts whenever focus is inside `<textarea>` or `<input>`.

## 6. State Transition Sign-Off Check

Verify all four lifecycle states look distinct in Storybook or rendered preview: `draft` (muted border), `pending` (saving indicator), `committed` (green check badge), and `failed` (inline recovery prompt keeping user text intact).
