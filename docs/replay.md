# Reusing an unchanged baseline

Run `init` again after a successful local publication. Design Loop automatically checks whether it can return the complete published result without running the analyzers again. The [per-file index](incremental.md) still helps when only part of a project has changed.

## Reading the result

- `indexing.replayed: true` means the whole static result was reused. Every indexed source passed a byte check, `indexing.parsed` is zero and `saved.updated` is empty. This pass writes no project files, history or cache records.
- `saved.reused: true` alone means the existing archive was available. A normal analysis can reuse that archive while regenerating missing views or updating recommendations.
- The original coverage, exclusions, unresolved findings, workflow traces, design and Storybook statistics, and comparison with the preceding revision stay visible. Repeating `init` cannot close a finding, turn a sample into an application-wide review or establish rendered behavior.

## What is checked

1. Read eligible source bytes in batches and recompute the product fingerprint. This covers the engine version, analysis policy, source coverage and limits, profile inputs and import resolution. A final reread rejects a product that changed during the pass.
2. Open a read transaction on the local SQLite state. Check the active baseline, discovery index entries, graph metadata and rows, graph report, archived bundle, finding history, ownership manifest, current views and area pages. The writer records an aggregate SHA-256 checksum in the same transaction that publishes the baseline. A matching timestamp alone can never authorize reuse.
3. Check the six root notes, including preserved owner edits, and local review, dispatch, decision, experiment, knowledge and learning records. Recompute learning recommendations against live evidence, including linked artifacts outside those folders. Their serialized bytes must match the current recommendations view.
4. Read the baseline, coverage and findings from the same verified buffers used to check the current files. Cross-check their digests, counts and relationships before returning the result.

The checksum detects stale or damaged state. It cannot authenticate a workspace against someone who can rewrite both the files and the SQLite checksums. Keep the cache local to the project.

## When the checks fail

The first run after an upgrade, a changed input, an incomplete discovery index or a missing receipt uses the normal analysis path. Uncacheable syntax is parsed again on each run. A read-only audit also runs the normal analysis path. A persistent run can restore missing generated views and preserves edited root notes. Conflicting generated edits, unsafe paths and a damaged archive retain the usual publication safeguards. Preserve local edits before resolving any reported conflict.

The optimization saves analysis work. Both the number of files and their sizes still affect verification time.
