# Plan, build and independently verify

Apply this guide to delivery requests. An audit or prototype alone grants no authority to change application code. For an existing implementation under review, start at verification. Follow [verification](verification.md) for reviewer separation and evidence requirements.

## Plan a complete slice

Read the current request, project instructions, local changes, applicable decisions and accepted reference. Identify the exact revision and any relevant uncommitted edits. For material changes, confirm that the owner approved the behavior being built. If scope, authority, persistence or a consequential interaction changes, return to the affected decision. Carry forward a clear prior choice.

Map each acceptance scenario to its entry point, state owner, actual data boundary, component or service, observable assertion and independent check. Mark everything the prototype simulated. Choose the smallest end-to-end change that can be exercised. Identify risky dependencies, the nearest existing pattern and a reversible way to back out only this work. For small fixes keep this plan to a few lines.

## Implement in increments

1. Reproduce the current behavior with safe fixtures. Where practical, introduce a focused regression test and observe the expected failure. Distinguish an environment failure from the intended behavior change.
2. Before editing UI components or stylesheets, apply [craft floor](craft-floor.md) (`guide.mjs --phase craft`) and build one path from trigger through the real application to an observable result. Use project conventions, tokens, and existing peer controls. Preserve unrelated edits, accepted baselines, keyboard shortcuts, and integration contracts.
3. Add relevant edge cases. Check cancellation, concurrent changes, duplicate submission, delayed responses and recovery from a failed write. A success indicator must agree with the actual result.
4. For shared UI components, expose meaningful states and interaction checks using [Storybook](storybook.md) or the host gallery where applicable. Exercise the integrated app separately. Keep demo and test fixtures out of production behavior.
5. Run targeted checks after each change. Review the full diff for unintended scope, run broader relevant checks and retain actual outcomes. Record the changed paths, revision, fixture setup and reset, real versus simulated boundaries, failures and unrun checks. Do not deploy or publish as part of verification.

After each related group of changes, repeat [peer discovery](peers.md) on the changed UI. Compare the diff with earlier findings. Bring newly duplicated behavior, unsafe overrides or an overlooked shared primitive to the owner before making it a convention.

## Independent checks

Hand off a reproducible build, task, acceptance criteria and approved reference. Let reviewers derive expectations independently before sharing implementation rationale. Use separate fresh reviewers for independent concerns in parallel when available. In a constrained environment, a separate qualified reviewer can cover multiple concerns with distinct evidence. The author cannot sign off. If independent review is unavailable, report it as pending.

| Review | Required observations where applicable |
| --- | --- |
| UX and product | Perform the task through real controls. Check the intended object, orientation, interruption and recovery. Confirm the durable outcome after reopening. Confirm that an unrelated object stays unchanged. |
| Visual and interaction | Compare matched reference and build states. Examine hierarchy, density, clipping, controls, focus, keyboard behavior and feedback across supported sizes. |
| Engineering | Inspect changes and state ownership. Independently rerun focused tests and one adjacent workflow. Exercise stale responses, retry and persisted results where relevant. |
| Component gallery | Build the gallery and render affected stories. Check interactions and accessibility. Compare the same state in the host app. |

For web projects use the available browser harness, such as Playwright. For native projects use the project harness, simulator or device. For services and command-line tools exercise the actual interface and inspect its returned data, error behavior and side effects. Reset fixtures between runs. Wait for observable state changes. A source inspection cannot verify execution.

For visual regression, match fixture, selection, viewport, scale, fonts, theme, locale and motion state. Use stable captures after content settles. Compare against a preserved reference and the previous build for unintended neighboring changes. Identify the exact region, delta, likely consequence and evidence. Explain environmental variation without hiding functional differences. Do not regenerate an expected image to clear a failure. Flag missing references or unavailable devices explicitly.

## Repair and close

Retain each failing reproduction. For an implementation defect, change one cause. For a disputed requirement or design, return to the owner. For a test defect, document why the check missed the contract before changing it. For each revision, repeat the failing case, primary scenario and nearest affected neighbor, then obtain fresh independent verification of the changed scope. After two unsuccessful repair attempts on one issue, stop and present the smallest reproduction and unresolved question.

Report the exact build, affected scenarios, coverage, independent verdicts, evidence locations, remaining risks and next decision. Distinguish observed results from assumptions. Never convert a missing or blocked check into a pass. Graduate durable code, regression tests, and rationale-first decisions via [compounding](compound.md) and [learning](learning.md).
