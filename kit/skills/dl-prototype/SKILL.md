---
name: dl-prototype
description: Build and exercise a disposable interactive prototype from an owner-selected direction. Use to test realistic workflows, exchange a scoped design brief with Claude Design, or bring a returned design back into the local project before high-fidelity work.
---

# Test the chosen workflow

From the app root run `python3 .design-loop/loop.py status <id>` with the feature ID substituted. Read `.design-loop/context.md` and the feature's `brief.md`, `map.md`, `options.md` and `prototype.md` under `.design-loop/features/<id>/`. Verify the owner chose a direction. If only a recommendation exists, stop and present the options. Preserve the approved scope and scenario IDs.

## Build a reversible trial

1. Identify the most consequential uncertainty in the chosen flow. State what result would make you reconsider it. Copy the task prompts and pass conditions from the brief before building.
2. Create synthetic fixtures with realistic distributions, similar names, long labels and the exception needed by the scenarios. Include a deterministic reset. Keep the trial and supporting materials in the feature's `artifacts/` directory.
3. Use an available local playground or a standalone HTML file with local state. Make the critical path, interruption, recovery and return genuinely interactive. Show which object is affected, when changes take effect and how to undo or exit when permitted. Mark simulated operations. Avoid real writes, remote dependencies and production code changes.

## Optional Claude Design exchange

Use dl-handoff for a full exchange. If using Claude Design, prepare a **manual** handoff in `artifacts/design-brief.md`. Include the task, selected structure, fixed constraints, synthetic examples, state transitions, target dimensions, acceptance scenarios and the open question. Ask for an interactive return, state inventory and deviations. Omit private source material and identifiers. Keep the exchange local if the channel is unavailable or unsuitable.

Bring returned materials into `artifacts/` for review. Inspect dependencies, data use and behavior before running any code. Compare the return with the map and chosen direction. Record what to adopt, adapt or discard and why. Route structural changes back to the owner. A screenshot can support a visual observation but cannot establish interaction success.

## Exercise, revise and report

Reset before each scenario. Attempt the task without UI hints, then check recovery, keyboard operation and the busiest supported view as applicable. Record scenario, method, observed outcome, verdict and evidence path in `prototype.md`. Separate owner feedback, simulated walkthroughs and executed checks. Mark unrun cases explicitly. Include launch and reset instructions.

If a check fails, fix the most consequential observed issue and replay the affected path plus S1. Stop after this pass. For a persistent failure, identify the smallest upstream change and affected scenarios. For a pass, name remaining uncertainties and follow the next action shown by status. Leave production implementation and final approval for later.
