# Runtime and project policy

Install the plugin in your coding client and invoke it in a product. The client reads the [entry point](../skills/design-loop/SKILL.md), chooses procedures, invokes the bundled engine and dispatches independent reviewers. The TypeScript code and development packages stay in the plugin project. Your application needs no Design Loop dependency, build step, installer or configuration.

## Inspect an application

These commands are for maintainers and reproducible local checks. Set `SKILL` to the installed directory containing SKILL.md and `PRODUCT` to a canonical directory. The shipped engine uses Node 22.18 or newer on the 22 line, or 24.11 and newer. Without Node, the host can assess a product manually but must mark executable init blocked. See [initialization](init.md) for the persistent operation.

```sh
SKILL=/path/to/design-loop/skills/design-loop
PRODUCT=/path/to/application
node "$SKILL/scripts/engine.mjs" scan --root "$PRODUCT"
node "$SKILL/scripts/engine.mjs" impact src/Panel.tsx --root "$PRODUCT" --json
node "$SKILL/scripts/engine.mjs" design --root "$PRODUCT" --json
node "$SKILL/scripts/engine.mjs" check --root "$PRODUCT"
```

The first three commands inspect source without running project code. Choose an actual path or symbol ID from `scan --json` for impact. For the [example gallery](../examples/storybook), try `src/assignment.css`. Incoming edges identify potential consumers, including indirect dependencies. Shared re-exports can overstate scope. Unsupported syntax, unresolved [aliases](import-resolution.md), skipped files and computed references can hide dependencies. Always inspect findings and limits before relying on an empty list.

The [source graph](../packages/discovery/README.md) and [design audit](design-audit.md) use the same source index and parse files independently. Each run builds a fresh graph across all batches. The index checks content hashes when rereading a previous batch. Retry on a stable revision if a file changes. The source digest covers relative paths and original bytes for successfully read sources. A separate resolution digest tracks package manifests and compiler settings. Neither digest establishes that a compiled build, browser or running service matches the same revision.

## Follow changes

```sh
node "$SKILL/scripts/engine.mjs" history --root "$PRODUCT"
node "$SKILL/scripts/engine.mjs" scan --root "$PRODUCT" --write
# After an application change, compare before recording another run.
node "$SKILL/scripts/engine.mjs" drift --root "$PRODUCT" --json
```

An ordinary `scan` is read-only. Each `scan --write` records one observation, even if unchanged. Persistent `init` also records graph history and can reuse a matching observation. Keep the prior baseline by inspecting drift first. An incomplete scan can also be saved and remains marked incomplete. History lists the most recent 50 runs. Drift compares with the latest saved run and reports both coverage results and engine versions.

| Change list | Values in each added or removed row |
| --- | --- |
| `nodes` | ID, kind |
| `edges` | From ID, to ID, relationship |
| `findings` | Rule, severity, file, line, message |
| `tokens` | Name, value, file, line, use count |

A finding moving lines appears in `drift` as a removal and addition. [Finding history](recurrence.md) in `backlog/recurrence.json` compares persistent init results and can pair occurrences that moved within a file. Use [workflow traces](workflow-traces.md) to locate related events, writes and tests, then recheck behavior directly.

The product's `.design-loop/state.sqlite` stores graph history and checksums for managed files. The cache stores immutable graph reports and baseline archives. See [the product map](init.md#local-evidence) for the stable paths. The state and cache can include relative paths, identifiers, CSS values and diagnostics. Treat them as private. The engine does not store source bodies. To move history, keep state and cache together and preserve user notes, review evidence and decisions.

## Optional settings

Use [examples/config.toml](../examples/config.toml) as a reference for `.design-loop/config.toml`. A settings file must declare `version = 1`. The engine parses TOML and validates the [closed JSON Schema](../schemas/config.schema.json). Unknown settings and links are refused. The configuration cannot start a process, execute a script or select a different project.

| Setting | Default | Meaning |
| --- | --- | --- |
| `analysis.maxFiles` | 256 | Maximum files in one source batch. |
| `analysis.maxBytes` | 8388608 | Source bytes per batch (8 MiB). A larger source runs in a batch of its own. |
| `gate.failOn` | `"warning"` | Warnings and errors block the static check. Use `"error"` for advisory warnings. |
| `browser.widths` | `[375,1280]` | One to twelve unique CSS widths, each from 1 through 8192. |
| `browser.timeoutMs` | 15000 | Per-case budget, up to 300000 ms. |
| `browser.axe` | false | Request the trusted project's axe-core when running a browser check. |

Both analysis values accept positive safe integers. The next batch starts when adding a file would exceed either setting. Scanning continues until every eligible source has been considered. A smaller batch reduces cached source text and can increase rereads. Graph data, findings and individual files still need memory. Existing settings carry over as batch sizes. Remove custom analysis settings to use the defaults.

Use `check` as a static policy check in an approved CI job. It exits 1 on coverage limits, absent sources, unsupported syntax or findings at the configured threshold. Source rules currently produce warnings or informational findings. Setting the threshold to error makes coverage the main blocking condition. `scan` reports the same gate without failing on it. A browser check runs [different checks](browser.md) against a trusted build and exits 1 on case failures. A review exits 1 until all assignments verify. Setup errors normally exit 2. Inspect the JSON status of each learning candidate separately. A successful analysis can still recommend rejection.

## Develop the plugin

Use `npm ci` only in a maintainer checkout. Change the TypeScript sources, run `npm run build` and commit the bundle and dependency notices alongside the sources. The build embeds the parsers, validator, config schema and runtime into a single file. Browser-only packages resolve from the selected trusted product. The plugin never installs them on demand. Use `npm run check` to test source code, compare the bundle byte for byte and run the [standalone scenarios](../evaluations/README.md). Follow the [verification guide](verification.md) for browser and native client coverage.
