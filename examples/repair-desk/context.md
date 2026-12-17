# Product context

## Purpose

Fieldwork Camera Service is a fictional repair shop. A coordinator needs to assign a waiting job to someone with the right specialty and enough time this shift. Count a successful handoff only when the intended repair changes hands exactly once and the technician's free time decreases by the repair estimate. The example has no measured baseline.

## People and setting

The coordinator works through the queue repeatedly at a shared service counter. A customer can interrupt any decision. Assume a desktop browser with keyboard and pointer, plus a narrow window beside the intake record. Technicians and customers have no actions in this slice.

## Language and truth

A **repair** has a stable ticket ID, equipment, reported fault, priority and required specialty. A **technician** has one or more specialties and a finite number of free minutes this shift. An **assignment** pairs one waiting repair with one eligible technician. Selecting someone creates a draft. Confirmation commits the pair and reserves the estimated minutes. Undo reverses both effects.

These are scenario rules for synthetic data. The prototype's in-memory records are the only source of truth for this exercise. A real dispatch service would need to resolve competing claims on the same remaining time.

## Product map

Start in the repair queue. Search narrows the set of tickets. The active ticket provides the repair context for choosing a technician. Review the specific pairing before committing it, then resume queue work. An interrupted review should return to the same ticket and draft within the session.

## Delivery constraints

Use a local browser and fictional fixtures. Exercise a full desk window and a narrow layout. The prototype keeps its state in memory. No account, external service, production code or live customer information is required. The production stack remains undecided.

## Boundaries and decisions

The fictional shop lead prioritizes accurate assignment and easy recovery over throughput. Keep intake, estimates, customer messages, shift planning and batch assignment outside this slice. Before production, decide when a technician starting work should prevent Undo, and what a second coordinator sees after a conflicting assignment.
