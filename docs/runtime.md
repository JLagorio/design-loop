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

The first three commands inspect source without running project code. Choose an actual path or symbol ID from `scan --json` for impact. For the [example gallery](../examples/storybook), try `src/assignment.css`. Incoming edges identify potential consumers, including indirect dependencies. Shared re-exports can overstate scope. Unsupported syntax, aliases, skipped files and computed references can hide dependencies. Always inspect findings and limits before relying on an empty list.

The [source graph](../packages/discovery/README.md) and [design audit](design-audit.md) compute independent fingerprints of the source files they read. A mismatch stops the scan. The two passes avoid sharing mutable AST results. Each run builds a fresh graph from eligible files. A digest is a fingerprint of those files, excluding hidden and unscanned paths. It cannot establish that a compiled build, browser or running service matches the same revision.

## Follow changes

```sh
node "$SKILL/scripts/engine.mjs" history --root "$PRODUCT"
node "$SKILL/scripts/engine.mjs" scan --root "$PRODUCT" --write
# After an application change, compare before recording another run.
node "$SKILL/scripts/engine.mjs" drift --root "$PRODUCT" --json
```

Only explicitly saving a scan creates a snapshot. Each save records one observation, even if unchanged. Keep the prior baseline by inspecting drift first. An incomplete scan can also be saved and remains marked incomplete. History lists the most recent 50 runs. Drift compares with the latest saved run and reports both coverage results and engine versions.

| Change list | Values in each added or removed row |
| --- | --- |
| `nodes` | ID, kind |
| `edges` | From ID, to ID, relationship |
| `findings` | Rule, severity, file, line, message |
| `tokens` | Name, value, file, line, use count |

A finding moving lines appears as a removal and addition. Text edits can change the digest without changing graph structure. Recheck behavior directly.

The product's `.design-loop/cache/` stores a SQLite database, offline HTML reports and an ignore file for a new cache. HTML shows up to 300 rows per view and 512 characters per value. Use JSON for the full bounded scan. Cache records include relative paths, identifiers, CSS values and diagnostics. Treat them as private. Source bodies are not stored. Keep decisions, durable evidence and promoted lessons outside this cache. To reset local history, archive the entire cache with the product owner's consent. Preserve the review records. A build or screenshot under an ordinary source directory can itself become an input. Keep generated outputs separate.

## Optional settings

Use [examples/config.toml](../examples/config.toml) as a reference for `.design-loop/config.toml`. A settings file must declare `version = 1`. The engine parses TOML and validates the [closed JSON Schema](../schemas/config.schema.json). Unknown settings and links are refused. The configuration cannot start a process, execute a script or select a different project.

| Setting | Default | Meaning |
| --- | --- | --- |
| `analysis.maxFiles` | 1500 | File budget from 1 through 10000. Size and traversal budgets still apply. |
| `gate.failOn` | `"warning"` | Warnings and errors block the static check. Use `"error"` for advisory warnings. |
| `browser.widths` | `[375,1280]` | One to twelve unique CSS widths, each from 1 through 8192. |
| `browser.timeoutMs` | 15000 | Per-case budget, up to 300000 ms. |
| `browser.axe` | false | Request the trusted project's axe-core when running a browser check. |

Use `check` as a static policy check in an approved CI job. It exits 1 on coverage limits, absent sources, unsupported syntax or findings at the configured threshold. Source rules currently produce warnings or informational findings. Setting the threshold to error makes coverage the main blocking condition. `scan` reports the same gate without failing on it. A browser check runs [different checks](browser.md) against a trusted build and exits 1 on case failures. A review exits 1 until all assignments verify. Setup errors normally exit 2. Inspect the JSON status of each learning candidate separately. A successful analysis can still recommend rejection.

## Develop the plugin

Use `npm ci` only in a maintainer checkout. Change the TypeScript sources, run `npm run build` and commit the bundle and dependency notices alongside the sources. The build embeds the parsers, validator, config schema and runtime into a single file. Browser-only packages resolve from the selected trusted product. The plugin never installs them on demand. Use `npm run check` to test source code, compare the bundle byte for byte and run the [standalone scenarios](../evaluations/README.md). Follow the [verification guide](verification.md) for browser and native client coverage.
