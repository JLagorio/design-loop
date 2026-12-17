# Reviews that can change the outcome

Run these in the app repository with a real feature ID. Use a separate reviewer for verification. If none is available, keep the independent review pending. Give the reviewer the task and the artifact before the designer's rationale.

## When the first layout looks convincing

> Explore four alternatives. Hold data, viewport, task and awkward case constant. Give me four sketches that change what the user does first, what stays visible or when they commit. Walk each through an interruption. Which would you discard even if it looked best, and why? Stop for my choice.

## When the screen feels hard to navigate

> Map the workflow. At each transition tell me where I am, what object is active, the action I can safely take and how to get back. Identify the first transition where I have to remember a fact from the previous screen. Propose one correction and the trade-off it introduces.

## When a prototype feels ready

> Critique the prototype. Try S1 without a guided tour, then interrupt S2 immediately before commitment. Attempt S3 and recover. Show the first ambiguous moment, actual state after returning and the smallest change that could resolve it. Separate your observations from claims requiring user research.

| Check | Look for | Return for revision if |
| --- | --- | --- |
| Orientation | Scope, object and prior location remain obvious. | A person could confidently act on the wrong object. |
| Hierarchy | The decision and the information it needs are visible together. | The person must memorize hidden facts to choose. |
| Feedback | Draft, pending, committed and failed states are distinct. | A failed operation appears successful. |
| Recovery | Cancel, back, retry and undo preserve intended context. | Recovery loses work, repeats an action or hides a consequence. |
| Access | Keyboard order, visible focus and non-color cues work on supported surfaces. | A required task is unreachable. |
| Realistic load | Long names, sparse data, crowded views and compact widths remain usable. | Truncation hides identity or controls cover critical content. |

## When the implemented screen looks close

> Verify the implementation. Pair approved and current views with matching data and dimensions. Exercise the app, including the failure branch and one neighboring task. For each difference, identify the user consequence, evidence, fix owner and retest. Do not update the expected reference to make the test pass.

## When deciding what to reuse

> Extract a candidate lesson. Name one decision we have evidence for, one conclusion we still cannot draw, a second place the pattern would help, and a case where the same rule would be harmful. Draft the smallest proposed system change and leave it for review.
