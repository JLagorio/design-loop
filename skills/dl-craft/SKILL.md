---
name: dl-craft
description: Enforce a concrete visual, typographic, contrast, keyboard, filter-continuity, and anti-slop Design Craft Floor before editing any UI component or stylesheet, and perform structured UX/UI critiques or refinements.
argument-hint: "[file, route, critique, polish, harden, or design-system target] [mode:return-to-caller]"
---

# Design Craft Floor, Surface Modes & Critique

<SUBAGENT-STOP>
When dispatched to audit or polish a scoped target, execute only your assigned playbook and report verified findings or edits within scope.
</SUBAGENT-STOP>

Never let a sound workflow lose user trust through sloppy visual execution, broken focus return, dropped filters, low-contrast badges, or generic card-soup layouts.

**Core Principles:**
- **The brief wins**: Honor pinned project design tokens, typography, and copy constraints rather than imposing arbitrary taste.
- **Refinement preserves; redesign replaces**: When refining an existing surface, preserve incumbent identity, patterns, and adjacent routes; never smuggle an unapproved redesign inside a bug fix.
- **Surface modes scale ambition**:
  - **Operate** (dashboards, queues, admin tables, review flows): Precision, high-signal hierarchy, `tabular-nums`, keyboard ergonomics, and zero gratuitous decoration.
  - **Read** (docs, reports, specs): Measure (`60–75ch`), scannable headings, generous vertical breathing room.
  - **Persuade** (landing, onboarding, conversion): Clear value framing and purposeful CTA hierarchy.
  - **Experience** (galleries, canvases, workspaces): Content leads and chrome recedes.

**Outcome:** Every touched surface clears the numeric, contrast, spatial, keyboard, and continuity craft floor, verified via `scripts/craft-audit.mjs` and rendered viewport checks (`375px` & `1280px`).

## Execution Flow

| Job | Required Read | What Only This File Supplies |
| --- | --- | --- |
| Typography & numbers | [typography-and-hierarchy.md](references/typography-and-hierarchy.md) | First-glance hierarchy, type scale ratios, `60–75ch`, `tabular-nums`, filename suffixes |
| Color & tokens | [color-contrast-and-tokens.md](references/color-contrast-and-tokens.md) | `4.5:1 / 3:1` contrast floor, semantic CSS tokens, surface-tinted muted text |
| Spacing & responsive | [spatial-rhythm-and-responsive.md](references/spatial-rhythm-and-responsive.md) | `4–8px` vs `16–24px` grouping rhythm, mobile `375px` survival without hiding evidence |
| Keyboard & states | [interaction-keyboard-and-states.md](references/interaction-keyboard-and-states.md) | Focus return, `filter-reset-on-close` ban, `draft/pending/committed/failed`, shortcuts |
| Copy & Anti-Slop | [ux-writing-and-anti-slop.md](references/ux-writing-and-anti-slop.md) | Action labels, recovery error messages, explicit template-slop rejection checklist |
| Full UX critique | [critique-rubric.md](references/critique-rubric.md) | Structured heuristic review scoring severity without invented math |

Helper script: `scripts/craft-audit.mjs` (runs `engine.mjs design` + `peers --target`).

