# Application graph

`analyze(root, {maxFiles})` scans a local product directory without running project code. File IDs are relative POSIX paths. Symbol IDs append a kind and label, for example `ui/Button.tsx#component:Button`. The graph includes source locations, findings, limits, and a SHA-256 digest over the selected paths and original bytes. Moving a checkout leaves the digest unchanged. Ignored or unscanned files do not contribute to the digest.

Edges point from a consumer to a dependency. A symbol points to its containing file through `declared-in`. Importers link to files and, where resolved, symbols. The graph associates JSX with a component through `renders`, CSF stories with a component or render function through `covers`, and CSS with custom properties through `uses-token`. Story associations establish intent only. Verify behavior independently in the browser.

`impact(graph, target)` follows these edges in reverse, returning sorted IDs and excluding the queried ID. A file change can affect all its consumers. A symbol query is narrower and can miss computed references, namespace imports and path aliases. Dependencies resolve against scanned files without executing project configuration. Route, component, model and state classification uses syntax and naming conventions. Vue, Svelte and HTML documents are indexed at file level only.

The default scan covers at most 1,500 eligible files (configurable from 1 through 10,000), 512 KiB per file and 16 MiB in total. It skips hidden, generated and sensitive-looking paths, links and binaries. These are filename filters, so choose an appropriate source root and treat paths and identifiers in reports as private. Inspect limits and findings before relying on incomplete coverage.
