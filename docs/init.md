# The first run

Use the [native command for your client](../README.md#install) in an approved application. In a monorepo, name the app and any shared packages you want included. Select their common root for cross-package analysis. The host invokes the installed engine directly. The engine scans eligible source and metadata without importing project modules, executing application scripts, starting services, contacting a provider or installing dependencies.

## What to look for

The bundled engine produces a static baseline. The host then checks each area against application source and records what happens for a user or consumer. Ask for **survey** to inspect [the queue](survey.md). Review the host's account under `.design-loop/knowledge/` alongside the generated pages. Pending, invalid and stale accounts prevent a claim of full host coverage. Unresolved work needs a stated next check.

The response should include the engine version, actual source and batch counts, gaps, up to six [cross-area leads](area-coverage.md) with source locations and actions, and the exact local report path. A blocked command or two Markdown files alone means initialization is incomplete.

Start with the [product report](finish.md) returned by the host. Open `.design-loop/reports/baseline.html` for the overview. Use `.design-loop/reports/current/PRODUCT.md` to navigate all production areas, even when your existing root notes contain older observations. The linked area pages summarize dependencies, controls, actions and findings. On a repeat run, check [finding history](recurrence.md) for changes and unresolved comparisons.

| Question | Inspect | Confirm independently |
| --- | --- | --- |
| Did we build the same control twice? | [Reuse](component-reuse.md) cites the styled element and related implementation. | Compare the full contract, including focus, loading, disabled, validation and accessible name. |
| Are we patching the design system at each call site? | [Styles](style-reuse.md) tracks likely overrides, repeated inline objects, arbitrary utilities and one-off clusters. | Check which selector wins and whether a token, theme or variant has the same purpose. |
| Is a shared view coupled to one feature? | [Architecture](architecture-audit.md) traces cycles, feature imports, state and direct I/O. | Follow actual call sites and confirm dependency direction and ownership. |
| What happens when someone submits a form? | [Workflow traces](workflow-traces.md) link entry modules, event bindings, supported writes and relevant tests. | Inspect the assertions, exercise the action and check persistence and recovery. |
| Is the workflow hard to use? | [Design checks](design-audit.md) flag static focus, keyboard, contrast, hierarchy and scale concerns. | Walk the product with a keyboard and at small and large widths. Check empty, pending, failed and interrupted states. |
| Does the gallery reflect the product? | [Profile](profile.md) separates source stories, indexed stories and unlinked components. | Use a current approved build. Test story interactions and the live consumer separately. |

The engine balances the summary across affected application areas. Review the full backlog before scheduling work. Confidence describes evidence for a pattern. No rule alone decides that a custom control is wrong or authorizes a refactor.

## Local evidence

Persistent init creates these stable paths relative to `.design-loop/`. The engine creates the tree itself. The native agent interprets it with the user. [Learn how to read each registry](registries.md).

| Location | Contents |
| --- | --- |
| Root | `PRODUCT.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DOMAIN.md`, `WORKFLOWS.md`, `NAVIGATION.md`. Owner edits are preserved. |
| `reports/current/` | Fresh generated copies of all six notes on each successful init. Start with `PRODUCT.md`. |
| `areas/*.md` | A linked page per production area. See `productionAreas[].page` in the coverage file for the exact path. |
| `intelligence/` | `application-graph.json`, `component-registry.json`, `route-registry.json`, `dependency-map.json`, `workflow-traces.json` |
| `design-system/` | `tokens.json`, `components.json`, `patterns.json`, `inconsistencies.json` |
| `storybook/` | `inventory.json`, `coverage.json`, `gaps.json` even if Storybook is absent or unverified |
| `audits/` | `coverage.json` for every batch, included file, omitted candidate, [import resolution](import-resolution.md) totals, exclusions, production areas and review sampling. `profile.json` and `baseline.json` for metadata, stages and findings. |
| `backlog/findings.json` | Shortlist and all static findings with actions, confidence and related sites. |
| `backlog/recurrence.json` | [Finding history](recurrence.md) including new, persisting, absent, reappearing and uncertain occurrences. |
| `reports/baseline.html` | Offline overview with area navigation, workflow and history summaries and filters across findings. Up to 300 rows per page. Without JavaScript the first 300 are available. |
| `reviews/`, `decisions/`, `knowledge/` | Reserved for actual reviews, approvals and adopted lessons. They start empty on a new product. |
| `state.sqlite` | Local graph history and generated-file ownership. |

### Coverage and upgrades

The [scanner](../packages/discovery/README.md) works through all eligible sources in batches of up to 256 files or 8 MiB by default. A larger file gets its own batch. Existing [project settings](runtime.md#optional-settings) now control batch size. A smaller batch still reaches later workspaces, stories and tests. The graph and backlog combine results across batches.

If a screen appears to be missing, check `audits/coverage.json`. Look up the path in `included` and `omitted`, then check exclusions, parser status and `enumerationComplete`. Counts cover supported source files in directories the engine could inspect. The independent review sample covers up to 32 files. See [area coverage](area-coverage.md) for how the sample is chosen.

The first persistent upgrade copies valid SQLite history out of the old cache and leaves the legacy file intact. Prior reports remain in `cache/`. A read-only invocation never migrates. Init refreshes a root note only while its bytes match the recorded hash. Keep your edits in those root notes. The separate `reports/current/` edition and active area pages are managed outputs. Preserve and move aside any conflicting edits there or in a registry or report before retrying. When an area disappears, init removes its unchanged generated page and preserves any annotated copy.

Existing dispatch records are kept. The engine creates a local ignore file for cache, SQLite and dispatch paths only when no root ignore file exists inside `.design-loop/`. Git may hide those files or omit empty folders. Verify the tree on disk.

Each fingerprint retains an archive and unassigned review plan under `cache/init-<id>/`. Use `status` for missing, stale, current or damaged state. `drift` compares graph snapshots. The `check` gate covers discovery and design signals. The new reuse checks remain recommendations. Keep work artifacts local and review any files before committing them.

## Maintainer reproduction

Native use needs only the plugin request. These equivalent commands help isolate a client that did not route it correctly. Resolve SKILL to the installed directory containing SKILL.md and PRODUCT to an approved canonical application root.

```sh
node "$SKILL/scripts/engine.mjs" init --root "$PRODUCT"
node "$SKILL/scripts/engine.mjs" audit --root "$PRODUCT" --json
node "$SKILL/scripts/engine.mjs" status --root "$PRODUCT" --json
```

`audit` is equivalent to `init --read-only`. Exit 0 on an analysis command means it ran. Inspect coverage and limitations. No supported application CSS or JSX means UI coverage is unsupported. For JS/TS architecture, modules can still be traced. Backend counts and hashes cannot establish backend correctness.

When isolated reviewers are available, the host supplies real identities and runs the following command twice, once to prepare packets and again to collect independently returned evidence.

```sh
node "$SKILL/scripts/engine.mjs" init-review --root "$PRODUCT" --author "$AUTHOR" --engineering "$ENGINEERING" --design "$DESIGN" --json
```

The engine never impersonates reviewers. Pending review exits 1. Check the returned state for blocked, rework or escalation. The host must deliver each packet to its assigned session or person. The original offline report is a snapshot and keeps its initial pending label. Use status for live receipts. A receipt covers the assigned subject and cases only. For other files, broader review or repaired work, use a [separate review plan](reviews.md). Reuse the same task for a repair and increment the attempt. Without reviewers or a trusted rendered preview, leave those results pending.
