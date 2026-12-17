# How Design Loop links code across batches

Discovery indexes the approved source paths before tracing imports. A screen in the first batch can link through a barrel in a later batch to a control, state module or server handler in another package. Cycle detection follows each reachable file and export name once per lookup. Changing batch size leaves the set of eligible targets intact.

## Choosing a root

Select the common parent of the application and any shared packages you want analyzed. If `apps/web` imports from `packages/ui`, choose the workspace root to include both. An alias pointing outside the selected root cannot expand the scan. Excluded sources, linked files and ignored checkouts remain unavailable.

## How a target is chosen

1. Relative imports use the importing file's directory. Lookup tries the path, common JavaScript-to-TypeScript substitutions, extension variants and directory indexes.
2. Other imports use the nearest local compiler configuration. Discovery checks `tsconfig.json`, `jsconfig.json` and `tsconfig.app.json`. JSON comments, trailing commas and relative `extends` references to indexed compiler configs are supported. Exact `paths` keys win over wildcard patterns, followed by the longest matching prefix. Candidate paths are tried in order, then `baseUrl`.
3. A unique local `package.json` name can resolve a workspace import. Discovery checks `exports` including literal and wildcard subpaths and common conditions. Without `exports`, it tries `source`, `module`, `main`, `index` and `src/index`, or the requested subpath directly and under `src`. An entry pointing into `dist`, `build`, `lib` or `out` can map to a same-named file under `src`.

These are static candidates. A matching package name does not prove package-manager workspace membership. Bundler plugins, computed import targets, package-provided compiler settings and runtime condition selection can change the actual target. Discovery never executes configuration, loads dependencies or fetches external packages.

## Checking the result

The graph's `resolution` field lists compiler configs and named package manifests, plus counts of imports linked by `aliases`, `baseUrl` and `workspace`. Its `unresolved` count covers recognized local aliases and workspace imports that could not be linked. Unrelated external packages are omitted. Missing relative dependencies can also produce `unresolved-import` findings. Check graph limits for ambiguous package names and invalid or inaccessible configuration.

The metadata fingerprint changes when a selected config or manifest changes, even if source files stay identical. The cached target map uses hashed file and import pairs so consumers can replay a lookup without storing raw alias settings. Review actual usages before acting on inferred links or treating a missing edge as proof of isolation.

## Separating privacy gaps from missing dependencies

A reference can match a privacy exclusion even if the target does not exist. Discovery checks normalized local paths, compiler mappings and workspace entries against the same sensitive-name rule used during enumeration. A successful fallback still links normally. For remaining matches, one coverage warning summarizes the gap. `resolution.excluded` counts those references and `resolution.excludedConsumers` lists each importing file and line. No target names are emitted and no excluded paths are opened or checked for existence. Investigate the permitted consumer before interpreting a missing link.

Stylesheets first look for a local file. Quoted package imports declared by the nearest package manifest can resolve to a workspace package or remain external. Explicit relative paths and CSS `url()` references keep their URL semantics.
