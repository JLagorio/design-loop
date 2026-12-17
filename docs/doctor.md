# Check a Design Loop installation

Ask the host to run Design Loop doctor in your project. Add `--self-test` to exercise the installed engine against a disposable application. Both modes leave the selected project untouched.

For a direct run, set `ENGINE` to the installed plugin's `skills/design-loop/scripts/engine.mjs` and run these commands from the project root.

```sh
node "$ENGINE" doctor --root "$PWD" --json
node "$ENGINE" doctor --root "$PWD" --self-test --json
```

## Read the result

`ok` means the basic runtime and workspace checks found no blocker and any requested self-test passed. A project with no supported files or with missing optional tools can still have `ok: true`. Review all `limited` checks before choosing a workflow.

| Check | What it measures | What to do if limited or blocked |
| --- | --- | --- |
| `node`, `sqlite` | Supported Node version, in-memory SQLite transaction and availability of the backup API | Use Node 22.18 or later in the 22 series, or Node 24.11 or newer, with built-in SQLite enabled. |
| `workspace` | Canonical project path, local configuration, common output paths and the current or legacy state header | Choose the real project directory. Inspect linked files, malformed settings or unexpected state. Preserve existing notes and databases. |
| `write-access` | Reported write permission on the output directory or its parent | Use a read-only audit until the location is writable. |
| `sources` | Eligible, scanned and skipped file counts plus batches using the configured discovery rules | Check the selected root, exclusions and omitted files. Run an audit to inspect syntax and UI coverage. |
| `playwright`, `axe-core`, `pngjs`, `storybook` | Local package markers under the selected root's `node_modules` | Check the correct workspace before requesting browser, accessibility, image or Storybook workflows. A workspace may manage dependencies elsewhere. |
| `self-test` | Only present when requested. The issue names the failing stage and `selfTest.passed` lists completed checks | Resolve blockers, confirm temporary storage is available outside the checkout and retry. |

Doctor reads eligible files across all batches. Its report contains counts and fixed diagnostics, with no application file names, source snippets or raw exceptions. It checks storage metadata without connecting to project state through SQLite. It never installs packages, runs application code, executes a build or launches a browser. A package marker alone cannot establish tool compatibility, browser availability or build freshness. A successful permission check also cannot guarantee that an eventual write will succeed.

## What the optional self-test proves

The engine creates a temporary directory outside the selected root and runs the following checks on synthetic inputs.

1. Audit five sources in single-file batches without creating a cache.
2. Seed a graph snapshot in the legacy database layout, migrate it and preserve the earlier history and a human-owned note. This simulates the earlier layout with the current writer.
3. Persist a cold index and verify the saved baseline and report.
4. Trace an aliased checkout action through a shared button to an HTTP write and related test source. No request is sent.
5. Link two static stories to their component with verification still pending.
6. Repeat init, reuse all five index entries and confirm the snapshot count is unchanged.
7. Edit the write method, detect the stale baseline, refresh one source and locate the affected screen and test.
8. Audit malformed syntax and a binary-looking file, require partial coverage and confirm the audit leaves history intact.

Cleanup runs on success and failure. A temporary folder inside the selected checkout blocks the self-test before creation. If necessary, choose an absolute system temporary directory outside that checkout. The command always reports `rendered: "not-run"`. Actual application behavior, test execution, rendered review, host plugin discovery and independent sign-off require separate checks.
