# Read the product report

Ask the installed plugin to **init**. The host owns the whole sequence, including the final report. The local engine can inspect thousands of files before an agent has read a single workflow. A fast static result tells you the inventory is ready. The proof of product investigation is the area coverage and the quality of the checked accounts.

## During the run

1. `init` indexes every eligible batch, publishes the static map and prepares a review sample. Inspect the coverage ledger for exclusions, unsupported syntax and resolution limits.
2. `survey --next 6` shows the next source checks. The host follows task entry points, state, shared controls, writes, tests and failures. It saves distinct [area accounts](../skills/design-loop/references/initialize.md) in the local knowledge directory. Continue checking the queue after each group.
3. `init-review` prepares separate engineering and design assignments. The host sends each reviewer their own packet, then collects their responses against the original revision. A sample can never close an unchecked survey area.
4. The host runs [partner](../skills/design-loop/references/partner.md) throughout init. Answer the highest-impact question first. The host needs current evidence for the primary actor, job, outcome and constraints. Four reviewers separately challenge the leading opportunity. Ask for a grounded proposal if the scan misses a task.
5. `finish --write` saves an offline, searchable account of the current work and supplies its exact path. If work stops, publish the partial report and keep the queue. Ask the plugin to resume the product survey to continue. Avoid a feature deep dive until you choose one.

The standalone engine has no model, background worker or ability to hire reviewers. Running just the engine's first command cannot do steps two through four. An agent that skips these steps has left init incomplete. The plugin's read-only mode never creates a report.

## What the states mean

| Dimension | What can close it |
| --- | --- |
| Indexing | The ledger accounts for every eligible file. Excluded inputs and language limitations remain visible. |
| Source investigation | Every production area has a current task, behavior, consequence, risk, valid local citations and a test reference or explicit gap. Incomplete enumeration, skipped files and unsupported UI remain open. A mixed stack stays partial if a production source is tagged `limited-markup` or `unsupported-syntax`, even if its area has an account. Citation checks cannot establish whether prose is true. |
| Independent sample | Two distinct role assignments pass with their evidence, cases, selected sources and receipt still matching. The host is responsible for real reviewer independence. |
| Product decisions | A grounded strategy, viable priority and four distinct critiques on the same subject. A challenge remains visible until withdrawn or the subject changes. Reviewer names do not establish independence. |
| Runtime | Review separate browser, gallery and application results. This report never confers runtime approval. |

With no flags, `finish` returns JSON and writes nothing. Add `--require-complete` to fail with exit 1 unless source investigation, independent sample review and product review all pass. In combination with `--write`, the report is still saved for a pending or blocked review. Exit 2 means invalid input, stale state or damaged artifacts. Re-establish a current baseline before publishing.

## Keeping the record

The report lives in `.design-loop/reports/product-<sha256>.html`. Its name identifies the rendered bytes. Identical reruns reuse the file. Changed accounts or decisions can produce a new report without erasing earlier ones. An existing file with different content at that name stops publication. The dashboard at `reports/baseline.html` remains the static view. Open the product report inside its local folder to follow links to the area pages and coverage ledger.

These files can contain internal paths and sensitive product decisions. Keep them local or review them before sharing. The browser needs no network to search or print the document.
