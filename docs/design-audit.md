# Source design audit

Ask the installed agent to “audit the design of this repository, show me the source evidence and pick one issue to verify in Storybook.” For reproducible JSON, set `SKILL` to the installed `skills/design-loop` directory and `PRODUCT` to the application directory.

```sh
node "$SKILL/scripts/engine.mjs" design --root "$PRODUCT" --json
```

The command reads local sources without running the application, following source maps or loading project plugins. It writes no files. The broader `scan` command includes these findings alongside the application graph. The optional [MCP server](mcp.md) returns a smaller summary.

## Reading the report

Start with `limits` and `stats`. Counts cover eligible files from the common scanner. The CSS and JSX counts identify parsed stylesheets and script candidates. Skipped files include ordinary scripts without JSX, unsupported formats and parse failures. A simple HTML mount page is skipped silently. SCSS, embedded templates and other HTML trigger coverage limits. A clean scan cannot establish accessibility or visual quality.

- `sourceDigest` identifies the scanned source set. Record it when asking another reviewer to reproduce findings.
- `tokens` lists CSS custom property declarations with file, line and observed references by name across all scopes. At-rule properties such as `@theme` entries stay in the inventory without global substitution. Quoted, complex or unsupported values appear as `null`. A reference count of zero alone is insufficient evidence to delete a token.
- `scales` counts literal colors, spacing, font sizes and radii. Each declaration contributes once per distinct value, even for repeated shorthand components. Numeric JSX lengths use pixels. Names and simple RGB values normalize to hex. The analyzer preserves distinct length units.
- `findings` includes stable rule IDs, severity, project-relative file, one-based line and a suggested check.

## What to verify

| Rule | Signal | Independent check |
| --- | --- | --- |
| `design.raw-color` | A literal matches an unambiguous top-level `:root` or `html` color token | Confirm ownership, meaning and theme scope before substituting it |
| `design.spacing-drift`, `design.type-drift`, `design.radius-drift` | A value occurs once near a value used at least three times, within 1px or 0.0625em/rem in the same unit | Compare component variants and optical adjustments |
| `design.duplicate-style` | Different top-level selectors repeat the same ordered declarations for four or more distinct properties | Check whether both components should evolve together |
| `design.contrast` | Co-declared foreground and background suggest insufficient contrast | Inspect actual painted colors, font size, weight and interaction state in a browser |
| `design.focus` | A focus selector removes the outline without an apparent replacement | Tab and Shift+Tab through every control |
| `design.clickable`, `design.tab-order` | A JSX click target lacks clear keyboard semantics or a positive tab index changes order | Inspect the accessibility tree, focus sequence and activation behavior |
| `design.heading-order` | Adjacent JSX sibling headings skip a level | Review the page outline after composition |

The contrast check uses [WCAG 2.2 relative luminance](https://www.w3.org/WAI/WCAG22/Understanding/relative-luminance.html) and compares unrounded ratios against [4.5 to 1 for ordinary text or 3 to 1 for large text](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html). It assumes ordinary text unless a local pixel size establishes large text. It supports opaque three- and six-digit hex, integer RGB, sixteen basic named colors and simple custom property references. Conflicting global definitions prevent global substitution. The analyzer does not compute the full cascade, inherited typography, image compositing, component output or dynamic styles.

The design pass first collects token declarations, references and focus alternatives across all batches. It then revisits styled files against that inventory, so a token declared in the last batch can resolve a use in the first. Alias chains stop on cycles or unsupported values. The JSON result includes every finding, supported token declaration and observed scale value.
