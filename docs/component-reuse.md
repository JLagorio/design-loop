# Reviewing component reuse

Start with one finding and open both locations. For example, a checkout form might give a native button its own padding, color and radius while the rest of the app renders a shared Button. The first location points to the custom control. The related location points to the candidate component or an actual use of an imported control.

| Rule | Evidence to inspect |
| --- | --- |
| `shared-control-bypass` | A styled native control has a possible shared counterpart in the same app. |
| `competing-control` | A named component returns a styled native control with a shared counterpart, or two such implementations exist in different files. A custom interactive overlay can also compete with a shared Dialog. |
| `repeated-control` | Two or more controls of one kind share the same static styling signature across files. |
| `repeated-jsx` | At least three styled containers across at least two files share the same tag, styling signature and ordered direct child tags. At least two child tags differ. |

Compare semantics, keyboard and focus behavior, loading, disabled and error states. Preserve native form submission and any accessibility behavior. If intent matches, try one shared variant and have a second reviewer exercise the affected screen and corresponding stories. Keep specialized implementations when the contracts differ. Record the reason in the review.

## Reviewing dialog overlays

The scanner checks components named `*Dialog` or `*Modal` that directly return a `div` or `section`. It looks for a fixed or absolute layer with zero inset, a background or backdrop and a button click or form submit handler inside. It reads literal utility classes and inline styles. A finding requires a shared Dialog candidate in the same scope. The provider itself and recognized wrappers that render another dialog are excluded.

Open both implementations and check the initial focus target, Tab and Shift+Tab containment, Escape handling and where focus goes on close. Static markup cannot establish a keyboard defect. An overlay contributes to `reuseCandidates` and `competingControls`. Only actual native controls inside it contribute to the native counts.

## How to read the counts

`components` counts component declarations outside examples and tests. `sharedControls` counts control kinds with candidates per app scope. `nativeControls` counts recognized native elements, including those implementing primitives. `styledNativeControls` is the subset with styling signals. `reuseCandidates` counts sites meriting review, including `competingControls`. `repeatedPatterns` counts JSX groups. Repeated groups include the first match and all related sites.

## Detection boundaries

- The scan reads JSX in JavaScript and TSX. It skips stories, demos, tests and fixtures. Conventional `apps/*`, `packages/*`, `clients/*` and `libs/*` roots are separate. A resolved cross-package render can supply evidence to a consumer.
- Candidates come from exported controls in shared directories, graph-resolved renders in another file or rendered UI imports. A private helper rendered only inside its own file cannot become a shared candidate through its directory name. Relative imports, supported project aliases, workspace packages and barrels use the discovery graph. Recognized library and path aliases can use the JSX site itself as evidence. An unused library import alone contributes no candidate.
- Controls include buttons, text-like inputs, checkboxes, radio buttons, textareas, selects and dialogs. A file input or computed input type never becomes a text-field candidate.
- Signals include multiple visual utility families, inline visual properties, a control-specific class name or a CSS module reference. Literal arguments of common class helpers contribute evidence. Dynamic styling can hide real duplication. A wrapper that delegates to an existing component creates no native control by itself.
- The scan compares styling signatures across batches and returns all findings with file and line references. Check the limits for syntax gaps. Styling and names alone cannot establish visual quality or interchangeable behavior.
