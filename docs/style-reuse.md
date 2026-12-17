# Reviewing local styling in init

Start with a shared control that looks different on two screens. Open both locations in a finding, reproduce the same state and compare computed styles. Check the component's documented variants, token definitions and Storybook examples. An intentional exception may be the right product choice. Keep it when it reflects a real requirement, and record that reason next to the relevant story or decision.

| Rule | Evidence in inspected sources | What to check |
| --- | --- | --- |
| `style.override` | A more specific selector changes a visual property of a shared class in another file, or scopes two or more visual properties to a recognized library class | Inspect the winning declarations. Consider a theme slot or shared variant. |
| `style.important` | At least three distinct visual properties use `!important` in one rule | Check layer order, third-party styles and interaction states. Preserve accessibility accommodations. |
| `style.one-off` | Three or more unique scale values in one top-level CSS rule span at least two of spacing, type, radius and color. Each occurs once on its scale and has no matching literal custom property. | Compare nearby tokens and designs. Confirm that the exception is needed before creating a new token. |
| `style.inline-repeat` | At least two elements use matching static `style` or `sx` objects with at least three visual properties | Compare the cited uses and extract a class or variant if they serve the same purpose. |
| `style.component-override` | An imported component from a recognized UI path receives at least four static visual properties in a single `style` or `sx` object | Inspect its variants, size options and defaults. Check whether local styling bypasses those choices. |
| `style.arbitrary` | Two or more distinct literal design utilities on one element, or the same isolated arbitrary utility on three or more elements | Check existing utility scales. Compare responsive and interaction states before changing values. |

## How to interpret the evidence

The audit considers a global class shared when it has one unambiguous top-level definition in a UI, components, shared, primitives or design-system directory, or in a stylesheet imported by at least two distinct production files. Shared class comparisons, repeated inline groups and repeated utility checks stay within the same app or package for standard `apps/*`, `packages/*`, `clients/*` and `libs/*` layouts. It compares straightforward class and ID selectors and excludes CSS modules from that comparison. Library conventions include Material UI, Ant Design, Chakra UI and Mantine. A selector match cannot establish the final cascade. A matching import path cannot establish the component's intended API.

CSS override evidence takes priority over important clusters and single-use literals in the same rule. One-off analysis compares whole lengths in px, rem or em and supported opaque colors across inspected CSS. It skips composite shorthands. Inline comparison groups matching property sets regardless of key order, separately for style and sx. Utility checks ignore variant prefixes when comparing literal values and skip computed values, URLs and layout dimensions. Counters describe inspected sites and groups, including distinct utilities per attribute. They do not measure visual quality.

The analysis uses plain CSS and static JSX in the selected source inventory. It skips fixtures, stories, examples and tests. Dynamic class builders, spreads, runtime theme resolution and preprocessor output need further review. No application code or configuration runs. Findings include relative paths, line numbers and each related location. Raw values and parser errors stay out of the report. Check limits before interpreting missing evidence. The first pass counts scale values and indexes shared classes across all batches. The second pass checks each stylesheet against the complete index. The result includes every finding, even when a shared class appears after its consumer.

After a change, rerun the audit. Have another reviewer compare the affected route and component story at narrow and wide widths, including focus, disabled and error states where applicable. Record which states were actually seen. A disappearing static signal alone cannot verify a visual improvement.
