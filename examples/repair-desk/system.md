# Product design system

## Intent and references

Borrow three cues from a physical repair ticket. Make the ID easy to scan, keep the equipment and fault together, and write down who accepted the job. An unlabeled green dot cannot tell a coordinator whether someone has enough time for this repair.

## Visual language

The trial uses dark ink (#172D2A) on white, pine (#14614F) for the main action, a light tint (#EEF7F2) for selection and a dark header (#123C34). Pair color with text or a selected control. Check at least 4.5:1 contrast for normal text. Use system type at 15 px for reading, 13 px monospace for IDs and 25–32 px for the equipment heading. Keep primary buttons at least 44 px high. Align the left edges of ticket facts. Use a 22 px gap between panels at full width. Avoid motion that displaces the active ticket.

## Page archetypes

The **queue and detail** pattern suits decisions about one ticket while checking similar work. Above 850 px, put the filtered queue beside the selected repair. At 850 px and below, show one region at a time with a return path to the filtered queue. At 540 px and below, place capacity below each technician's name and omit the illustration. The confirmation names the pairing and time cost.

## Interaction contract

Search and assignment filters narrow the queue. Keep a draft per ticket. Show why an unavailable person cannot be chosen. Review before committing. Cancel or Escape keeps the draft and returns focus to Assign repair. Confirmation focuses Undo. Undo restores the time and prior selection. On narrow displays return focus to the selected row when going back. Reserve Undo for assignments made during this session.

## States and checks

The local trial covers empty search, no eligible capacity, confirmation, assignment and reversal. Check keyboard operation, visible focus and the same search after returning from detail. For a future connected version, keep the ticket visible during a slow save, recheck capacity before committing, offer refresh for stale data and preserve the draft on failure. Explain a denied action without attempting it.

## Pattern decisions

On 2026-12-16 the simulated shop lead selected the queue and detail pattern for the interruption trial. A guided flow remains the fallback if narrow layouts cause confusion. The palette, focus behavior and future connected states are proposals pending review.
