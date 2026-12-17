# Workflow and information architecture

## Domain

The coordinator acts on one repair at a time. A waiting ticket has an ID, model, fault, priority and required specialty. A technician needs the required specialty and enough free minutes for the whole estimate. Each ticket has its own draft. Confirming converts a draft to one assignment and reserves the estimated time. Reversing the assignment releases that time once. Search changes visibility alone.

## Orientation

Enter through the repair queue. Keep the query, active ticket ID and equipment recognizable through the decision. Review names both the ticket and proposed assignee. Dismissing review returns to that ticket. A successful assignment releases the coordinator to continue queue work. The receipt offers a way back.

## Paths

| ID | Starting point | Coordinator action | Result, feedback and recovery |
| --- | --- | --- | --- |
| S1 | Fresh queue | Search for Nikon and open rush ticket R-1042. | Check the Z6 II and sticking shutter against the request. Another ticket can still be selected. |
| S1 | R-1042 awaiting assignment | Select Maya Chen, then choose Assign repair. | Review names R-1042 and Maya. Her 4h remain available. The coordinator can still cancel. |
| S1 | Pairing under review | Confirm the assignment. | R-1042 changes from Unassigned to Maya Chen in All. She has 2h 30m free. Focus moves to Undo. |
| S2 | Same review, before confirmation | Cancel or press Escape. | Focus returns to Assign repair on R-1042 with Nikon and Maya intact. No capacity changes. Reopen review to resume. |
| S3 | R-1042 selected | Inspect Theo Kim and Luis Vega. | Theo's Optics specialty does not match Bodies. Luis matches but is full. Both are disabled. Maya remains an alternative. |
| S3 | Nikon search active | Clear the query and open R-1046. | The lighting job needs 2h 30m. Sam Patel has Lighting but only 1h 30m free. No previous draft can be committed. Leave it waiting and return to the queue. |
| S4 | Immediately after S1 | Choose Undo. | R-1042 returns to Unassigned and stays selected under Nikon. Maya has 4h free again. The coordinator can start again. |

## Information hierarchy

First establish identity using priority, ID, equipment and fault. Then show required specialty, person, available capacity and reasons for exclusion together. The final decision needs the exact pairing and its effect. Repair history and scheduling can wait.

The main risk is that the coordinator reads a draft as a completed assignment. Ask them to identify the moment available time changes and to point to the evidence after cancellation and confirmation.
