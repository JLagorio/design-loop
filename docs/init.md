# The first run

Use the [native command for your client](../README.md#install) in an approved application. For a monorepo, name the app or package. The host chooses the product root and invokes the bundled engine. Do not copy the plugin into the app. The engine scans eligible source and metadata without importing project modules, executing application scripts, starting services, contacting a provider or installing dependencies.

## What to look for

The response should include the engine version, actual coverage, important limits, counts, up to six [cross-area leads](area-coverage.md) with source locations and actions, and the exact local report path. If you already have PRODUCT.md and DESIGN.md, keep both. They are supplemental context. A blocked command or two Markdown files alone means initialization is incomplete.

| Question | Inspect | Confirm independently |
| --- | --- | --- |
| Did we build the same control twice? | [Reuse](component-reuse.md) cites the styled element and related implementation. | Compare the full contract, including focus, loading, disabled, validation and accessible name. |
| Are we patching the design system at each call site? | [Styles](style-reuse.md) tracks likely overrides, repeated inline objects, arbitrary utilities and one-off clusters. | Check which selector wins and whether a token, theme or variant has the same purpose. |
| Is a shared view coupled to one feature? | [Architecture](architecture-audit.md) traces cycles, feature imports, state and direct I/O. | Follow actual call sites and confirm dependency direction and ownership. |
| Is the workflow hard to use? | [Design checks](design-audit.md) flag static focus, keyboard, contrast, hierarchy and scale concerns. | Walk the product with a keyboard and at small and large widths. Check empty, pending, failed and interrupted states. |
| Does the gallery reflect the product? | [Profile](profile.md) separates source stories, indexed stories and unlinked components. | Use a current approved build. Test story interactions and the live consumer separately. |

The engine balances the summary across affected application areas. Review all retained findings in the backlog before scheduling work. Confidence describes evidence for a pattern. No rule alone decides that a custom control is wrong or authorizes a refactor.

## Local evidence

Persistent init creates these stable paths relative to `.design-loop/`. The engine creates the tree itself. The native agent interprets it with the user. [Learn how to read each registry](registries.md).

| Location | Contents |
| --- | --- |
| Root | `PRODUCT.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DOMAIN.md`, `WORKFLOWS.md`, `NAVIGATION.md`. Grounded observations and questions for manual verification. |
| `intelligence/` | `application-graph.json`, `component-registry.json`, `route-registry.json`, `dependency-map.json` |
| `design-system/` | `tokens.json`, `components.json`, `patterns.json`, `inconsistencies.json` |
| `storybook/` | `inventory.json`, `coverage.json`, `gaps.json` even if Storybook is absent or unverified |
| `audits/` | `coverage.json` for eligible, scanned and skipped files, exclusions, representative areas and review sampling. `profile.json` and `baseline.json` for metadata, stages and findings. |
| `backlog/findings.json` | Shortlist and all retained findings with actions, confidence and related sites. |
| `reports/baseline.html` | Offline overview with area navigation and filters across retained findings. Up to 300 rows per page. Without JavaScript the first 300 are available. |
| `reviews/`, `decisions/`, `knowledge/` | Reserved for actual reviews, approvals and adopted lessons. They start empty on a new product. |
| `state.sqlite` | Local graph history and generated-file ownership. |

### Coverage and upgrades

Defaults allow up to 6,000 eligible files and 64 MiB of source. The [scanner](../packages/discovery/README.md) schedules across areas, prioritizes UI and reports gaps when limits remain. Use [project settings](runtime.md#optional-settings) to change limits. File enumeration, metadata, parsing and individual rule budgets can each limit coverage. Eligible counts concern supported extensions. They can understate total size if enumeration is incomplete. Backend fingerprints cannot prove behavior. The most useful next action for missing screens is to inspect the coverage ledger.

The first persistent upgrade copies valid SQLite history out of the old cache and leaves the legacy file intact. Prior reports remain in `cache/`. A read-only invocation never migrates. Existing Markdown stays untouched. The engine only refreshes generated notes whose bytes still match its recorded hash. Once edited they belong to the user. Back up an edited registry or report and move it aside before regenerating. Existing dispatch records are kept. The engine creates a local ignore file for cache, SQLite and dispatch paths only when no root ignore file exists inside `.design-loop/`. Git may hide those files or omit empty folders. Verify the tree on disk.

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
