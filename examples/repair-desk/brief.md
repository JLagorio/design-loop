# Task brief

## Outcome

When a rush repair arrives, the counter coordinator needs to find the correct ticket and give it to an eligible technician. The task is complete when the job has one assignee, that person's free time decreases by the repair estimate and the queue reflects the change. No other ticket or technician should change.

## Current friction

The exercise assumes that similar camera names, interruptions and ambiguous availability can lead to a wrong assignment. This is a hypothesis. Ask a coordinator to resume a paused decision without help, identify the active repair and explain why two technicians are unavailable. Confident, correct recovery without added cues would weaken the case for more explanation.

## Scope

Cover search, ticket selection, a single technician draft, confirmation, cancellation, unavailable options and Undo. Preserve the search through interruptions and reversal. Use synthetic session data only. Exclude new intake, permanent saves, notifications, scheduling overrides and concurrent edits.

## Scenarios

| ID | Starting condition | Task prompt | Pass criteria |
| --- | --- | --- | --- |
| S1 | Fresh queue. Rush R-1042 is a Nikon Z6 II with a sticking shutter. Maya Chen has 4h free and handles Bodies. | Give the rush Nikon shutter job to Maya Chen. How do you know it went through? | A Nikon search also returns R-1044. Choose R-1042, select Maya and choose Assign repair to review. Only confirmation assigns R-1042, reserving 1h 30m and leaving 2h 30m free. |
| S2 | The Nikon search is active and the proposed pairing of R-1042 with Maya is awaiting confirmation. | The customer has a question. Pause without committing and show where you would resume. | Cancel and Escape each dismiss the review, keeping the search, R-1042 selection and Maya draft. The queue and all capacity values stay unchanged. |
| S3 | R-1042 needs Bodies. Theo Kim handles Optics. Luis Vega handles Bodies but is fully booked. R-1046 needs lighting service. | Explain why Theo and Luis cannot take the shutter job. Can the lighting job go out now? | Both choices are disabled for distinct visible reasons. R-1046 has no eligible capacity, and the previous draft cannot assign it. No assignment or capacity changes. |
| S4 | S1 has just succeeded. The initial queue and available minutes are known. | The customer needs to collect the camera. Reverse the handoff and show the original work list. | Undo returns R-1042 to Unassigned, restores Maya's 4h once and restores the Nikon search and R-1042 selection. |
