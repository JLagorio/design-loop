# The first run

Use the [native command for your client](../README.md#install) in an approved application. For a monorepo, name the app or package. The host chooses the product root and invokes the bundled engine. Do not copy the plugin into the app. The engine scans eligible source and metadata without importing project modules, executing application scripts, starting services, contacting a provider or installing dependencies.

## What to look for

The response should include the engine version, actual coverage, important limits, counts, up to three distinct leading rules with source locations and actions, and the exact local report path. If you already have PRODUCT.md and DESIGN.md, keep both. They are supplemental context. A blocked command or two Markdown files alone means initialization is incomplete.

| Question | Inspect | Confirm independently |
| --- | --- | --- |
| Did we build the same control twice? | [Reuse](component-reuse.md) cites the styled element and related implementation. | Compare the full contract, including focus, loading, disabled, validation and accessible name. |
| Are we patching the design system at each call site? | [Styles](style-reuse.md) tracks likely overrides, repeated inline objects, arbitrary utilities and one-off clusters. | Check which selector wins and whether a token, theme or variant has the same purpose. |
| Is a shared view coupled to one feature? | [Architecture](architecture-audit.md) traces cycles, feature imports, state and direct I/O. | Follow actual call sites and confirm dependency direction and ownership. |
| Is the workflow hard to use? | [Design checks](design-audit.md) flag static focus, keyboard, contrast, hierarchy and scale concerns. | Walk the product with a keyboard and at small and large widths. Check empty, pending, failed and interrupted states. |
| Does the gallery reflect the product? | [Profile](profile.md) separates source stories, indexed stories and unlinked components. | Use a current approved build. Test story interactions and the live consumer separately. |

The engine orders errors before warnings and informational findings within production sources. Higher priority rules include keyboard barriers, contrast, dependency cycles and shared component violations. Example and story findings follow product findings. Confidence describes evidence for a pattern. None of these rules decides that a custom component is wrong or authorizes a refactor.

## Local evidence

The CLI prints the exact path. Each fingerprint has a separate directory under `.design-loop/cache/init-<id>/`.

| Artifact | Contents |
| --- | --- |
| `baseline.html` | Self-contained, searchable report. The first 300 ranked findings are interactive. |
| `baseline.json` | Full retained findings, counts, analysis stages, limitations and next step. |
| `inventory.json` | Nodes, dependency and render edges, design tokens, scales and cycle paths. |
| `profile.json` | Stack, package roots, documentation, language counts, build indexes and gaps. |
| `backlog.json` | Machine-readable priority list with actions, confidence and related sites. |
| `review-plan.json` | Unassigned template for a blind review of up to 32 selected source files. |

The cache also contains `analysis.sqlite` and graph reports. Treat it as product-local evidence. It may contain filenames, identifiers, diagnostic text and literal style values. A new cache gets its own ignore file. Keep private context in the authorized environment. No work data is needed to report an issue here.

An unchanged init reuses its outputs. A supported source, manifest, backend, configuration or story index change can produce a new fingerprint. `status` shows missing, current, stale or damaged. An altered report is preserved. Move the affected archive aside before regenerating a damaged one. Excluded or over-budget inputs can escape detection. `drift` compares graph snapshots only. The existing `check` gate applies to discovery and design rules, not the new reuse heuristics.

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
