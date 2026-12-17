# Application graph

`analyze(root, {maxFiles, maxBytes})` scans a local product directory without running project code. File IDs are relative POSIX paths. Symbol IDs append a kind and label, for example `ui/Button.tsx#component:Button`. The graph includes source locations, findings, limits, and a SHA-256 digest over the selected paths and original bytes. Moving a checkout leaves the digest unchanged. Ignored or unscanned files do not contribute to the digest.

Edges point from a consumer to a dependency. A symbol points to its containing file through `declared-in`. Importers link to files and, where resolved, symbols. The graph associates JSX with a component through `renders`, CSF stories with a component or render function through `covers`, and CSS with custom properties through `uses-token`. Story associations establish intent only. Verify behavior independently in the browser.

`impact(graph, target)` follows these edges in reverse, returning sorted IDs and excluding the queried ID. A file change can affect all its consumers. A symbol query is narrower and can miss computed references and namespace imports. [Import resolution](../../docs/import-resolution.md) follows relative paths, local compiler aliases and named workspace packages against the scanned file index. A separate digest tracks changes to compiler configs and package manifests. Discovery never executes project configuration. Route, component, model and state classification uses syntax and naming conventions. Vue, Svelte and HTML documents are indexed at file level only.

## Source coverage

Discovery enumerates candidate metadata before deciding which files to read. It takes turns across workspaces such as `apps/web` and `packages/ui`, then across areas such as `src/features/orders`, `src/pages/Settings` and `src/ui`. Entry points, shared controls, routes, JSX and styles get priority within an area. It visits production code before stories and examples. Paths are conventions and may group unrelated screens or split one feature across areas.

The scanner works through every eligible candidate in batches. A new batch starts when adding the next source would exceed **256 files or 8 MiB** by default. An oversized file gets its own batch. The [analysis settings](../../docs/runtime.md#optional-settings) change the batch size. They leave total coverage and the source digest independent of batch boundaries on a stable checkout.

The source map keeps paths and content hashes for the full scan and caches text only for the active batch. Looking up an evicted source rereads it and checks its hash. If the revision changes during a reread, retry on a stable checkout. Graph nodes, edges, findings and file metadata still grow with project size. A large individual file must fit in memory for parsing.

The graph reserves all file IDs before linking imports and collects symbol declarations before following re-exports. A cycle terminates when traversal revisits the same file and export name. [Workflow traces](../../docs/workflow-traces.md) use the combined graph to connect a screen to components, event handlers, supported writes and test references across batches.

Inspect `.design-loop/audits/coverage.json` after init. The source scanner reports the following fields.

- **Eligible** counts supported single-link files detected after exclusions. **Scanned** counts files read as text. **Skipped** counts candidates omitted because of binary data, changes during scanning or read failures. Totals include bytes and files.
- **Batches** list file and byte counts plus an oversized flag. Look up an individual path in `included` for its batch, size and parser status. Check `omitted` for all skipped candidates and their reasons. The shorter `skippedSamples` list contains at most 16 examples.
- **Areas** show the same counts by path. Each area also counts immediate excluded entries in that scope. An excluded directory counts once. The scanner never inventories its children. Exclusions include hidden, generated, sensitive-looking, unsupported, ignored, nested repository and linked entries. Up to eight ignored or nested repository paths appear in `exclusionSamples`. The scanner omits its own `.design-loop` state.
- **Enumeration** is incomplete when traversal or ignore-rule processing cannot finish. Candidate counts then describe only the reachable portion.

A source can be read even if the parser later fails. Check parser warnings and coverage in each area before treating zero findings as meaningful. Choose an appropriate root and keep paths and identifiers in the project’s authorized environment.

## Text encodings

The scanner accepts valid UTF-8 and BOM-marked UTF-16 LE or BE. For a script with embedded NULs, each zero must belong to a recognized literal in a parseable module. Ambiguous binary or malformed input remains a named omission in the ledger. Drift uses original bytes even when decoded text is identical.

## Repeat init

[Incremental discovery](../../docs/incremental.md) uses the original byte hashes and a versioned local index to reuse file-level facts. Each run relinks across the entire current graph. Check the returned `indexing` counts separately from static coverage and host survey status.
