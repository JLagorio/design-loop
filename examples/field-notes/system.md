# Product design system

## Intent and references

Borrow the date and margin cues of a pocket notebook. Make the active walk recognizable at a glance, thumb actions reachable and save status legible in daylight. Avoid a map that crowds out the note or requires connectivity.

## Visual language

Proposed starting values use dark ink (#182921) on paper (#FFFEF7), white on pine (#15553B) for primary actions and rust (#922B19) plus text for errors. Check text contrast of at least 4.5:1. Use system type at 24, 18 and 16 px for title, note and metadata. Use 8 px spacing increments, 16 px gutters and 48 px minimum touch targets. Stack content in one column, allow text growth and avoid animated transitions.

## Page archetypes

**Walk log** — A dated walk title anchors a chronological list. Each sighting shows its time and first line. Keep a visible route to capture or resume within thumb reach. **Entry editor** — Keep walk, time and draft status visible while typing. Place the completion action above the software keyboard.

## Interaction contract

Opening a walk preserves its scroll position. Restore focus to the relevant trigger on return. Keep the draft separate from finished sightings. Announce a saved draft only after the write succeeds. Finishing writes once and focuses the new sighting. Back preserves the last confirmed draft. Warn before leaving unsaved text. Confirm discard by naming the walk and draft time.

## States and checks

An empty log invites the first sighting. A slow write shows progress and prevents double submission. Recheck the active walk on resume. If storage access fails, retain the text, explain what remains unsaved and offer retry. Confirm success in the log. Test with the keyboard open, enlarged text, a screen reader and a cold restart.

## Pattern decisions

Proposed by the sample product team on 2026-12-16 from the interruption scenario in the task brief. Keep persistent draft status because a transient toast can disappear during a screen lock. The owner has yet to review this convention.
