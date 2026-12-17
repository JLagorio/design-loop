# What the evaluations measure

Run `node evaluations/run.mjs` in the plugin checkout. It copies the shipped engine into a fresh directory, creates a synthetic stock-counting application and runs the CLI as a client would. It requires no dependency install, model key, Git repository or network. All test files are removed afterward.

The eight scenarios cover graph and Storybook links, correct dependency scope, regression detection, restoration without changing the baseline, withholding an unsupported lesson, scoring a masked comparison with lost recovery an unfinished independent review and an upgrade from two existing notes to a reusable frontend audit. A thrown assertion fails the run. The browser, native plugin and independent review suites have [separate instructions](../docs/verification.md).

## Compare actual design work

These checks measure software behavior. To evaluate whether Design Loop improves a particular team's designs, run a separate paired study.

1. Freeze the model, client version, project revision, time budget, tasks, viewport and permitted tools. Select several previously unused tasks, including one outside the example domain. Define observable completion, recovery and unacceptable outcomes before generating anything.
2. Open two clean sessions per task. Give one the task with standard project instructions. Give the other the same task with Design Loop. Preserve the artifacts, prompts, time and interventions for each condition. Keep project-local memory isolated across conditions.
3. Give each resulting artifact an opaque specimen code. Preserve a private mapping and fingerprints. Use the [blind procedure](../docs/learning-engine.md) to balance the left and right order. Give fresh reviewers only the masked artifacts, task and rubric.
4. Independently replay success, interruption and adverse conditions. Record failed attempts and missing artifacts. Require all assigned ballots before revealing the conditions. Report counts by task and reviewer, changes in completion and recovery, and any disagreement. Do not pool correlated ratings as independent users.
5. Investigate any lost recovery even when clarity improves. Replicate on a second product before recommending a transferable procedure. A positive comparison still needs a separately reviewed and explicitly adopted lesson in each product.
