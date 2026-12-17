# Reading the design system

Open `.design-loop/reports/current/DESIGN.md` after init. Start with the design system contracts and compare the proposed checks against actual usage. The machine-readable catalog lives in `.design-loop/design-system/catalog.json`. Its source digest identifies the indexed revision. The catalog is a static inventory. A runnable build and independent inspection are still needed to confirm appearance and behavior.

## Follow one choice through the system

Suppose a shared action exposes a `tone` prop with quiet and warning options. A receipt screen passes the warning tone. Before consolidating any similar-looking control, investigate the entire decision.

1. Find the component by path and symbol in `components`. Check declaration lines, props, each variant's default, observed consumer locations and count of uncertain bindings. Inspect spread props and event handlers where the contract may be forwarded.
2. Trace a utility to the theme declaration through `tokens[].uses`. Follow each alias from `owner` to `name`. Read fallback and theme context before substituting another token.
3. Compare the composition in `styleGroups` and the existing component reuse and override findings. Repeated classes are a signal to compare behavior. A single-use style can be deliberate.
4. Check the owning component's linked story IDs. Compare the production consumer and its gallery under keyboard input, missing data, pending, failure and retry where supported. Inspect computed styles in each relevant theme. Record which outcomes remain unverified.

## Catalog fields

| Field | Interpretation |
| --- | --- |
| `coverage`, `css`, `scripts`, `limits` | Production input counts, excluded examples, unsupported files, embedded style counts, dynamic expressions and parse gaps. Consult `audits/coverage.json` for scanner exclusions. |
| `tokens` | One entry per custom-property name. Declarations have scope, source location and a narrowly recognized color or numeric literal where possible. Uses distinguish CSS, inline and utility evidence. |
| `aliases` | Every recognized custom-property dependency, including nested fallbacks. `hasFallback` describes the call. `inFallback` identifies a reference inside another call's fallback. Both can be true. |
| `cycles`, `unresolved` | Groups with a possible circular dependency and references lacking a scanned declaration. Alternate themes, component scopes, external libraries and runtime injection can change the interpretation. |
| `tailwind` | Literal utility candidates, local theme matches, ambiguous mappings, arbitrary values and likely stock colors after an observed palette reset. A utility may come from a default theme or project plugin. |
| `components` | Local component symbols with production render consumers, linked story IDs, directly observed props, finite design options, defaults, observed option sites, spread sites and JSX event bindings. |
| `recipes` | Local literal variant maps and defaults from recognized imports of `cva` or `tv`. A component that calls a recipe can inherit its variant choices. |
| `styleGroups` | Evidence sites sharing an exact literal class list after whitespace normalization. Class order matters. The catalog stores sites instead of raw class lists. |
| `recommendations` | Counts and representative locations for specific checks. Use the complete arrays above when planning the rest of the survey. |

## Limits to preserve

- CSS declarations are combined by name across the selected root. A multi-package checkout can contain unrelated themes. The graph cannot decide which declaration wins. Static CSS templates in supported script bindings are parsed as candidates without executing style injection.
- A local Tailwind `@theme` declaration can link a literal utility to a token. The detector supports common color, type, radius, motion and spacing namespaces. Unknown patterns, computed values and external Tailwind configuration require a build.
- Usage counts distinguish production sources from examples, stories and tests. A component is considered a shared candidate when it has at least two external production consumer files or is placed under a conventional shared UI path.
- Props come from destructuring, local TypeScript interfaces and local type aliases. Imported types, complex generics and higher-order wrappers can hide options. Direct local bindings and recognized imports support consumer matching. Barrels, complex aliases, conditional props and spreads can leave the observed set incomplete. A missing static use should trigger investigation before removal.
- A JSX event binding establishes a source location. It does not prove a handler fires, that an interaction is keyboard accessible or that a test exercises the behavior.
- The scanner never imports project code or loads CSS plugins. It retains design identifiers, finite option names, paths and source locations. It omits application copy, arbitrary prop values, CSS payloads and raw class names. Treat the catalog as project-local data.
