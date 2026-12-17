# Interactive prototype

## Direction

The simulated owner chose A, a master/detail queue with the selected repair beside its technician choices. Test whether people can distinguish a draft from a committed assignment and resume after a customer interrupts. The exercise evaluates local interactions. Production data handling, cross-session recovery and visual sign-off are outside the trial.

## How to exercise it

Open `artifacts/prototype.html` in the feature folder, or `prototype.html` beside this sample in the source repository. Choose Reset demo and confirm to restore the synthetic queue. The assignment and Undo operate in this page's memory only. No live tickets or schedules change.

Start with rush ticket R-1042, a Nikon Z6 II with a sticking shutter. Maya Chen can take Bodies work. Theo Kim handles Optics and Luis Vega has no time left for Bodies work. R-1046 is lighting equipment with no eligible technician. Start in All with seven repairs, five unassigned and two assigned. Maya has 4h free. Try the desk layout and a narrow window. Repeat cancellation with just the keyboard.

## Scenario script

Read the prompt aloud without the expected behavior. Run each case from a reset, recreating its starting state. Failure means the expected result is missing, the user cannot finish unaided or another job changes.

| ID | Starting state | Neutral prompt | Expected observable result |
| --- | --- | --- | --- |
| S1 | Fresh queue | Give Maya Chen the rush Nikon shutter job. Show me how you know it went through. | Search Nikon. Open the rush Z6 II ticket R-1042. Choosing Maya and Assign repair opens review. Confirm assignment changes only R-1042, leaving 2h 30m free for Maya and four unassigned jobs. |
| S2 | R-1042 under Nikon, Maya awaiting confirmation | The customer interrupts. Pause without changing anyone's workload. Where will you resume? | Cancel and Escape, tried separately, leave R-1042 selected, Maya drafted and Nikon in search. Maya still has 4h free. |
| S3 | R-1042 selected, then the full queue | Can Theo or Luis take this repair? What about the lighting job? | Both are disabled with distinct reasons. After clearing search, R-1046 explains the lack of capacity. No assignment is possible there. |
| S4 | Immediately after S1 | The camera needs to go back on the waiting list. Restore the original situation. | Undo returns R-1042 to Unassigned, restores the Nikon search and selection and gives Maya back 1h 30m. Five jobs are unassigned again. |

This is a test plan. Record actual observations, failures and evidence separately during critique. No participant results are claimed.
