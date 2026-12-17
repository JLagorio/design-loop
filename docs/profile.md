# Reading the project profile

Run init from the product root. In a monorepo the result covers the selected tree. To investigate one package, run it again with that package as the root.

## Scope

- App roots are directories containing recognized manifests. A library, workspace root and nested Cargo project can all appear. A dot means the selected root.
- The stack lists known dependencies declared in package manifests, along with Storybook and Tauri file signals. A dependency may be unused. Package manager hints come from declarations, ecosystem manifests and lockfiles. Multiple managers can coexist.
- Documentation paths identify existing files such as `PRODUCT.md`, `DESIGN.md`, `README.md` and `architecture.md`. The profile neither generates these documents nor interprets their prose.
- Backend counts group files by extension. Rust, Python, Go and other non-JavaScript sources participate in change detection. Counts can include tests, tooling and native UI. The engine leaves behavior, cross-language calls and backend architecture for review.

## Storybook evidence

| State | What init observed |
| --- | --- |
| `not-detected` | No recognized Storybook signal in the selected inputs |
| `source-only` | Conventional story files |
| `configured` | A Storybook dependency or configuration file |
| `indexed` | At least one readable v4 or v5 `storybook-static/index.json` and no invalid indexes |
| `invalid-index` | At least one detected index was malformed, unsupported or incomplete |

Init counts source declarations separately from story files and built stories. Each valid index contributes its story entries. Documentation and test entries have separate counts. Multiple builds can contain the same story. Counts can also differ for MDX, dynamic story definitions and custom filters.

An **unlinked component** has no resolved story-to-component link in the source graph. Start with a shared component and check its story metadata, aliases and re-exports before adding a story. A **source without an index entry** has no matching story import in any valid build. Paths must match exactly relative to the directory containing `storybook-static`. When there is no index, every source file appears here. Custom build locations and virtual imports need manual review.

The profile never executes application scripts, imports configuration or starts a browser. Even a perfect match leaves freshness unknown and render verification pending. Use the project's trusted build and [browser checks](browser.md) for independent evidence.

## Change detection and limits

The profile supplements the source graph with a deterministic SHA-256 digest over relative paths and file hashes. This catches changes to manifests, lockfiles, selected tool configuration, documentation, backend sources, stories, Storybook configuration and conventional build indexes. File timestamps and absolute checkout locations are excluded. The profile returns relative paths, identifiers, fixed labels, counts and hashes. It omits source text, package scripts and raw index imports.

The profiler visits all eligible directories and files inside the selected root, including eligible `tsconfig.json`, `jsconfig.json` and named variants such as `tsconfig.web-app.test.json`. It streams SHA-256 fingerprints in 64 KiB chunks. The size of an earlier backend file, document or lockfile cannot consume the remaining files' processing budget. An eligible later package still participates in stack detection.

The profile reads one package manifest or built Storybook index for JSON parsing at a time. Parsed metadata, distinct paths and Storybook IDs require memory proportional to the selected project. An index can contain more than 20,000 entries. If a JSON input exceeds the runtime's supported string size, the profiler fingerprints its bytes and reports missing semantic coverage. Invalid or unreadable files and changes detected during a read also produce explicit limitations.

The scan skips symbolic links, hardlinked files, sensitive path patterns, generated directories and hidden entries except `.storybook`. Only `index.json` is considered in each `storybook-static` directory. Check the reported limitations before relying on an unchanged digest. Edits to excluded or unread inputs may go undetected.

## Workspace boundaries

Source discovery and project profiling consult the selected root's local `.gitignore` files while descending, even in an exported directory without Git. A child with a `.git` marker (directory, file or link) is treated as a separate checkout. Initialize that project separately if it belongs in scope. A nested reference application's Storybook installation and source never contribute to its parent's results when the reference directory is pruned.

Rules apply in order within each directory. Common directory patterns, anchored paths, recursive `**`, filename wildcards, bracket ranges and `!` exceptions are supported. A pruned parent prevents traversal into its children. This is a conservative file filter. It does not run Git or inspect tracked status, global configuration, parent directories or `.git/info/exclude`. Explicitly ignored tracked files may be absent. Matching is case-sensitive. An unsafe, unreadable, invalid or oversized ignore file skips its scope and records a limit. Each ignore file is evaluated independently. Its safety limits are 64 KiB, 1,024 patterns and 1,024 characters per pattern. Named POSIX character classes are unsupported.

Storybook build directories are normally generated and ignored. The profile inspects the selected root's `storybook-static/index.json` even if that output directory is listed in `.gitignore`. This exception covers only the index. Link checks and nested checkout boundaries still apply. Other packages' build indexes and `.storybook` configuration follow the enclosing ignore rules.
