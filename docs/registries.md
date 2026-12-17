# Reading the project registries

A persistent init produces eleven JSON views under the product's `.design-loop/` directory. Start with `intelligence/application-graph.json` and inspect coverage before relying on counts. Every document carries a format `version`, engine version, baseline `digest`, `sourceDigest` and known `limits`. Compare baseline digests to detect mixed revisions. Paths are relative to the approved product. Line numbers start at one.

## Application intelligence

| File under `intelligence/` | What to inspect |
| --- | --- |
| `application-graph.json` | Stack, package roots, language counts, source coverage, areas, nodes and directed edges. Use node IDs to look up both ends of an edge. |
| `component-registry.json` | Component definitions outside example and test files. `consumers` lists other application files with a resolved JSX render. `localRender`, `exampleConsumers`, `importedBy` and `storyIds` distinguish different kinds of evidence. |
| `route-registry.json` | Static route paths, declaring files, lines and discovery origin. `modules` lists component declarations and resolved renders in each route file. |
| `dependency-map.json` | Direct module imports, re-exports, reverse dependents, unresolved source findings and architecture checks. Follow the imports in both directions before moving a shared component. |

The graph recognizes literal route declarations and JavaScript or TypeScript file conventions under `pages/` and `app/`. The registry adds path candidates for Vue pages and SvelteKit page files. Confirm conventions, nested paths, route groups, redirects and runtime guards in the application. A module can define multiple routes. Its rendered components cannot be assigned to individual routes from these observations alone.

## Design system

| File under `design-system/` | What to inspect |
| --- | --- |
| `tokens.json` | Observed declarations, permitted static values, scales and resolved token consumers. A null value means the value was withheld or unsupported. Reference counts by name can span several scopes. |
| `components.json` | Production declarations, consumer and story counts, UI directory hints and possible control reuse. Check the cited locations against the public API before proposing a new shared variant. |
| `patterns.json` | Repeated styling and markup signals, plus groups of modules rendering the same set of two or more resolved components. Co-occurrence alone says nothing about DOM order or layout. |
| `inconsistencies.json` | Component, styling and design findings with confidence, actions and an example marker. Validate the cascade, interaction states and keyboard behavior in a trusted preview. |

For example, start with a suspected custom button in the inconsistencies. Look up the suggested implementation in the component registry, compare its consumers, then follow its story IDs in the inventory. If the shared control lacks a required interaction, document the exception or evaluate a supported variant.

## Storybook

| File under `storybook/` | What to inspect |
| --- | --- |
| `inventory.json` | Config paths, story source files, declared stories, resolved production component IDs and separate local build indexes. |
| `coverage.json` | Linked and unlinked component counts, links to story declarations and the number of source files matched by at least one valid index. |
| `gaps.json` | Components and stories without resolved links, source files absent from observed indexes, malformed indexes, unmatched build entries and the next check. |

An unavailable build comparison leaves matched files and missing source entries null. An observed match means a source file appears in an index. It cannot establish that every state is present, the build is current or a test passed. Investigate aliases, unsupported syntax and skipped directories before treating an unlinked component as a missing story. Follow the [browser procedure](browser.md) for a fresh build and independent behavioral evidence.
