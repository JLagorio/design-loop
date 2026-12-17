# Workflow and information architecture

## Domain

Only the device owner writes to the open walk. A draft carries a stable ID, walk ID, first input time and text. A confirmed draft survives restart. Finishing commits the sighting and clears the draft in one operation using the same ID, so repeating the operation cannot create a second sighting.

## Orientation

Enter from the journal through **Willow Bend**. Keep the walk name, observation time and draft state visible. A returning observer can find unfinished work from the active walk. Leaving the editor preserves confirmed text. Finishing returns to the new log entry.

## Paths

| ID | Action and transition | Feedback and recovery |
| --- | --- | --- |
| S1 | Start a note at 07:24. Type the sentence, wait for draft persistence, finish. Two sightings become three. | “Draft saved on device” precedes completion. The log shows the 07:24 note. Before finishing, back leaves a resumable draft. |
| S2 | Close after “Three wrens” is saved. Reopen at 07:31, resume the same draft and finish the sentence. | Show Willow Bend, 07:24 and the saved words. The observer can leave and resume again without creating an entry. |
| S3 | Finish the saved draft while storage rejects the transaction. Restore storage and retry with the same ID. | “Couldn’t finish. Your draft is saved.” Keep the text and retry action visible. The original two entries stay intact until success. |

## Information hierarchy

Show the current walk, time, note and whether it is finished before anything else. Defer older observations and walk totals during typing. The riskiest assumption is that people will recognize an unfinished note after relaunch without confusing it with an existing sighting.
