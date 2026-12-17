# Application graph

`analyze(root, {maxFiles, maxBytes})` scans a local product directory without running project code. File IDs are relative POSIX paths. Symbol IDs append a kind and label, for example `ui/Button.tsx#component:Button`. The graph includes source locations, findings, limits, and a SHA-256 digest over the selected paths and original bytes. Moving a checkout leaves the digest unchanged. Ignored or unscanned files do not contribute to the digest.

Edges point from a consumer to a dependency. A symbol points to its containing file through `declared-in`. Importers link to files and, where resolved, symbols. The graph associates JSX with a component through `renders`, CSF stories with a component or render function through `covers`, and CSS with custom properties through `uses-token`. Story associations establish intent only. Verify behavior independently in the browser.

`impact(graph, target)` follows these edges in reverse, returning sorted IDs and excluding the queried ID. A file change can affect all its consumers. A symbol query is narrower and can miss computed references, namespace imports and path aliases. Dependencies resolve against scanned files without executing project configuration. Route, component, model and state classification uses syntax and naming conventions. Vue, Svelte and HTML documents are indexed at file level only.

## Source coverage

Discovery enumerates candidate metadata before deciding which files to read. It takes turns across workspaces such as `apps/web` and `packages/ui`, then across areas such as `src/features/orders`, `src/pages/Settings` and `src/ui`. Entry points, shared controls, routes, JSX and styles get priority within an area. It visits production code before stories and examples. Paths are conventions and may group unrelated screens or split one feature across areas.

The default budget is 6,000 files and 64 MiB of reads. Set [analysis settings](../../docs/runtime.md) to adjust `maxFiles` from 1 through 10,000 or `maxBytes` from 1 through 268,435,456. Each source must fit within 512 KiB. A file that cannot fit in the remaining budget is skipped and smaller files can still be read.

Inspect `.design-loop/audits/coverage.json` after init. The source scanner reports the following fields.

- **Eligible** counts supported single-link files detected after exclusions, including oversized candidates. **Scanned** counts files read as text. **Skipped** counts candidates omitted because of budgets, binary data, changes during scanning or read failures. These counts include bytes as well as files. Binary data can consume read budget without contributing scanned bytes.
- **Areas** show the same counts by path. Each area also counts immediate excluded entries in that scope. A skipped directory counts once. The scanner never inventories its children. Global exclusions include hidden, generated, sensitive-looking, unsupported, ignored, nested repository and linked entries. Inspection can include up to 16 skipped source paths with reasons and eight ignored or nested repository paths. The scanner omits its own `.design-loop` state.
- **Enumeration** is incomplete when traversal or ignore-rule processing cannot finish. Candidate counts then describe only the reachable portion. Safety limits include 8,192 directories, 8,192 entries per directory, depth 24, 100,000 directory entries and 8 MiB of candidate path names.

A source can be read even if the parser later fails. Check parser warnings and coverage in each area before treating zero findings as meaningful. Choose an appropriate root and keep paths and identifiers in the project’s authorized environment.
