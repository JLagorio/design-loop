# Reviewing frontend architecture during init

Start with one reported route or shared control. Follow the cited imports, inspect the component's callers and confirm the team's intended boundary. A feature-specific view that lives in a shared directory may simply need a better home. A self-contained product route may reasonably own its data and state.

| Rule | What triggered it | How to check it independently |
| --- | --- | --- |
| `architecture.cycle` | Static imports or re-exports connect two or more modules in a cycle. Each site points to the import of the next module. | Trace the imports back to the first module. Confirm emitted value dependencies in the project's build. Look for a barrel importing one of its own consumers. |
| `architecture.shared-import` | A shared UI module imports a feature, page, screen or route. The related path identifies the destination module. | Check whether consumers in another feature would pull in domain code. Pass a callback or move a specialized control into its owning feature when appropriate. |
| `architecture.shared-io` | A shared JSX component directly calls a recognized network or browser storage API. | Render its story with network and storage access observed. Verify any required adapters and cover failures. |
| `architecture.mixed-component` | The same JSX component uses local state and direct network or storage calls. The two related lines point to the state hook and JSX. | Exercise loading, failure, retry and navigation while a request is pending. Consider a loader or hook if the lifecycle is difficult to isolate. |
| `architecture.feature-fanout` | A view module outside recognized routes and shared UI imports implementation paths in at least two other features. | Open each cited import. Check each feature's supported public entry points before changing the composition. |

For example, a shared picker that fetches a product-specific list could accept options and an on-change callback. Have a second reviewer verify that the isolated story renders without the product service, then check that the original route still loads the options and handles failure. Rerun init to compare the static evidence. Record what ran and what remains unverified.

## Coverage and limits

The audit reads the existing source inventory. It never runs the application, imports its configuration or saves request URLs, storage keys or source snippets. It analyzes JavaScript and TypeScript including JSX and TSX. Recognized tests, mocks, examples, stories, fixtures and declaration files are skipped.

Dependency counts cover distinct importer and target pairs from static imports and re-exports. Discovery resolves relative paths, supported project aliases and local workspace packages across batches. Explicit type-only references, aliases outside that resolver, imports with query strings, dynamic imports and CommonJS calls are outside this check. Compiler settings may erase other imports.

The audit groups mutually reachable modules, then reports one complete cycle trace per group. The result includes every group and finding. Check reported limits for unsupported syntax or partial discovery.

Shared UI conventions include `ui`, `ui-kit`, `primitives`, `design-system`, `components/common`, `shared/components`, `common/components` and JSX views under `shared`. Views in `features/<name>`, `pages`, `routes`, `screens` or an app-router page are treated separately. Feature implementation paths include `store`, `state`, `hooks`, `internal`, `services`, `models` and `api` subdirectories. Confirm these conventions against the project.

The component checks use JSX ownership, including nested event callbacks. They recognize direct fetch, common Axios calls, browser storage methods and React state and reducer hooks. Custom clients, indirect calls and unusual bindings can hide behavior. Ambiguous browser global names are skipped conservatively. Component and directory findings are medium-confidence review prompts. The high-confidence cycle check establishes a source-level dependency path. Runtime impact requires separate verification.
