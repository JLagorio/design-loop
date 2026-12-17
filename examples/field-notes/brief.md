# Task brief

## Outcome

When a bird appears on a walk, the observer can capture a note offline, resume after being interrupted and find it exactly once in the right walk at its original time.

## Current friction

The field setting in the product context suggests two risks. A lock may hide unfinished work, and a rushed observer may mistake a saved draft for a finished sighting. These are hypotheses. Test them by interrupting a trial and asking the observer to locate the note and explain its status.

## Scope

Capture one text note in the open walk, save a local draft, resume it, finish it and recover from a failed write. Exclude attached photos, concurrent drafts, species lookup and sync. Use the same offline phone and synthetic **Willow Bend** walk for independent trials.

## Scenarios

| ID | Starting condition and task | Observable pass |
| --- | --- | --- |
| S1 | At 07:24 the walk has two sightings. Record “Three wrens under the footbridge.” | After reopening, three sightings appear. Exactly one contains that text at 07:24. No draft remains. |
| S2 | At 07:24 type “Three wrens”. After local draft confirmation, close the app. At 07:31 return and complete the sentence from S1. | The original words and walk are recoverable. The finished note shows 07:24 once and no duplicate draft. |
| S3 | The full sentence is saved as a draft. Make the next completion write fail, then try again after storage recovers. | Failure leaves two sightings and a recoverable draft with a visible explanation. Retrying yields exactly three sightings and clears the draft. |
