# Audit, build and maintain Storybook

**For setup, installation, initialization or completion, start with [gallery setup](storybook-setup.md).** The individual target commands below are tools within a batch. A starter gallery alone is a checkpoint.

Use this flow for a scoped gallery audit, a specific story or an individual setup batch. Work in the intended application. For a read-only audit, return findings in chat using existing files and permitted evidence. Leave dependencies, sources, outputs and baselines untouched. For a scoped addition, establish the baseline first, deliver the requested scope and have a fresh reviewer reproduce it. Follow [independent verification](verification.md) throughout.

## Automate the audit and reviewed slice

Set `SKILL` to the installed directory containing `SKILL.md`. Set `PRODUCT` to the approved root of the package that owns the components. First run the read-only planner, or inspect the current `.design-loop/storybook/plan.json` from init.

```sh
node "$SKILL/scripts/engine.mjs" storybook --root "$PRODUCT" --json
```

Compare the returned component targets, consuming files, state names, blockers and actual test expectations. Check equivalent stories under other names. Stop before any writes for an audit-only request. The generator accepts one supported target per invocation. Repeat for all relevant targets and hand-author unsupported interactions. Return to the setup queue after each batch.

```sh
target='src/ui/Toggle.tsx#Toggle'
node "$SKILL/scripts/engine.mjs" storybook --root "$PRODUCT" --target "$target" --stage --json
```

Read the inert `.txt` draft, intended destination, imports, inferred prop fixtures and play assertions. It assumes React and `storybook/test` support. Local typed function props can produce checked, disabled, pending, error, long-label and variant states. Verify actual behavior and fill missing providers, actions and mocks manually. A mount assertion alone leaves interaction and recovery untested. Do not execute stories involving real services or native writes.

Only when authorized to add project files, use the same selection with `--write` to create a new adjacent story. Compare the generated digest to the draft, inspect the diff and confirm that the story glob includes the file. Never overwrite an existing story automatically.

Only for a trusted build request, run `storybook --root "$PRODUCT" --target "$target" --compile --axe --widths 375,1280 --json` through the same engine. This executes the approved package's local Storybook, project configuration and browser tooling. It installs nothing. A fresh output directory, matching IDs and source paths, passing play cases and requested browser checks are required. For an existing approved output use `--build storybook-static` in place of `--compile`. For custom stories use explicit `--ids` instead of `--target`. State unknown freshness when using prebuilt assets. On compile failure retain the error and diagnose the project's trusted build. Do not use an old index as proof. Ask fresh reviewers to rebuild independently, challenge generated assertions and compare a real consumer.

## 1. Audit the current application

Locate the authoritative package, component entry points, consuming screens and any gallery. Inspect the lockfile, package scripts, CI and relevant Storybook configuration as text. Identify the actual renderer, builder, config directory, story globs, exclusions, aliases, test integration, global styles, providers, mocks and output directory. Check for multiple Storybooks in a workspace. Do not run unknown config or package scripts during discovery.

Use the optional, dependency-free Node helper from this skill. Set `SKILL` to the directory containing this skill's `SKILL.md`. Run from the selected application or workspace. Replace the sample paths and IDs with the project's own values.

```sh
node "$SKILL/scripts/storybook.mjs" --root .
node "$SKILL/scripts/storybook.mjs" --root . --index storybook-static/index.json --json
node "$SKILL/scripts/storybook.mjs" --root . --base apps/web \
  --index apps/web/storybook-static/index.json \
  --expect editor-save--ready --expect editor-save--retry
```

- The helper reads directory entries, package manifests and an explicitly selected local index. It never starts Storybook, imports project code, fetches URLs or writes files. Output contains local file names, script names, dependency names and story IDs. Keep it inside the project's approved environment.
- **Source signals.** Common `.storybook` configuration names and `.stories.*` or `.story.*` files are candidates. `possibleGaps` flags PascalCase JSX/TSX, Vue, Svelte and Angular component filenames lacking a nearby same-name story. Follow imports and exports before reporting a gap. Central galleries, alternate naming, hidden folders, generated sources and custom indexers can change the conclusion. The walk skips symlinks, hidden directories other than `.storybook`, dependencies and common output directories.
- **Built inventory.** Supply the actual v4 or v5 `index.json`. Relative paths use `--root`. Select `--base` for the build's import paths inside a workspace. Run once per build. Compare exact IDs against each required state and inspect `sourceWithoutIndexedStory` and `unmatchedStoryImports`. Check globs, exclusions, virtual modules and package boundaries before treating a difference as drift. Docs and test-only entries cannot satisfy a required story.
- **Interpretation.** Exit 0 means the inventory ran and any requested IDs were present. Exit 1 means requested IDs were absent. Exit 2 indicates bad input, an unsupported format or a read failure. With no index, inclusion is unknown. A digest identifies the supplied index. It cannot establish build freshness, bundle identity or successful rendering. A skipped test stays unverified.

Trace one real consumer per shared behavior. Compare design guidance, component API, rendered application and gallery. Report each gap with the affected task, consequence, evidence, likely cause, smallest repair and independent check. Rank a misleading destructive action or an inaccessible recovery path ahead of cosmetic variation. For an audit-only request, stop after independent review of the findings and state what requires a build.

## 2. Define coverage before building

Use the host's established documentation. When authorized, keep the matrix under `.design-loop/features/<id>/` and link reusable decisions from `.design-loop/DESIGN.md`. Record **scenario · consumer · component · fixture · expected transition · actual story ID · check · evidence · reviewer**. Keep unknowns visible. Distinguish planned states, indexed states, rendered states, exercised interactions and independently verified outcomes.

| Example for an editor | Deterministic setup | Required observation |
| --- | --- | --- |
| Ready and pending | Draft with unsaved text, delayed response | Submit once. Repeated activation creates no second request. |
| Failed and retry | First request fails, second succeeds | Draft survives. Retry saves once and announces success. |
| Permission denied | Read-only role | The reason is discoverable and no write occurs. |
| Cancel and return | Change a selected item, dismiss the dialog | Original value remains and focus returns to the trigger. |
| Constrained layout | Long translated title, narrow viewport | Identity and primary action remain discernible and reachable. |

Adapt the matrix to product risk. Include empty, stale, partial, interrupted or high-volume states when they change a decision. Pair critical states with relevant themes, sizes and input modes. Document each exclusion. Avoid multiplying every prop combination into a story.

## 3. Build the smallest useful gallery

1. **Existing project.** Preserve its renderer, story format, package manager, lockfile and scripts. Reconcile duplicate galleries or stories before adding another. Repair discovery and broken fixtures first. Keep upgrades separate unless required for the task.
2. **Greenfield.** Check the target UI framework, runtime and dependency policy against the [installation guide](https://storybook.js.org/docs/get-started/install). Use a compatible approved version and the project's package manager in the owning package. Review generated scripts, dependency and configuration changes, sample files and external services. Restrict [story loading](https://storybook.js.org/docs/api/main-config/main-config) to intended sources. For a product without a compatible UI renderer, document the gap and exercise the native gallery or test harness.
3. **Match the host.** Reuse actual tokens, type, providers, routing and components. A React or Vue app may need a router and store decorator. Angular may need its application providers. Web Components may need custom-element registration. Reset stores and handlers between stories. Replace only external boundaries with synthetic deterministic fixtures. Prevent live writes, remote data calls and private data in static assets.
4. **Write Component Story Format (CSF) stories.** Follow nearby conventions. Give each component stable metadata and each meaningful state a named export or framework equivalent. Keep controls for safe variations. Include one composed scenario exercising the integration boundary. Use a delayed or rejected operation that can actually be triggered and recovered. Preserve existing IDs or document replacement links.
5. **Exercise behavior.** Use the installed version's [interaction API](https://storybook.js.org/docs/writing-tests/interaction-testing). For example, this modern `play` fragment assumes the retry fixture above and an `expect` import from `storybook/test`. Adapt role names, renderer and imports to the host.

```js
play: async ({ canvas, userEvent }) => {
  const draft = canvas.getByRole('textbox', { name: 'Title' })
  await userEvent.click(canvas.getByRole('button', { name: 'Save' }))
  await expect(await canvas.findByRole('alert')).toHaveTextContent('Could not save')
  await expect(draft).toHaveValue('North gate')
  await userEvent.click(canvas.getByRole('button', { name: 'Retry' }))
  await expect(await canvas.findByRole('status')).toHaveTextContent('Saved')
}
```

Use observable completion conditions, await interactions and assertions, and inspect outgoing calls for the correct object and count. Test keyboard entry, focus return, accessible names and error announcements. Record the actual [accessibility test configuration](https://storybook.js.org/docs/writing-tests/accessibility-testing), exclusions and findings. Where supported, `parameters.a11y.test = 'error'` makes violations fail the configured Vitest integration. A disabled, warning-only or missing check cannot demonstrate accessibility.

## 4. Verify the actual build independently

Build with the reviewed project command in a clean, permitted output directory. For a package with a `build-storybook` script using npm, run `npm run build-storybook`. Record the exact revision including relevant local changes, command, runtime, output location and exit result. Preserve earlier evidence. A failed build invalidates any claim based on a leftover index.

Give a fresh reviewer the task, accepted reference, fixture reset instructions, expected states and exact revision. Have them independently derive the coverage list and reproduce these checks before seeing the author's verdict.

1. Rebuild in isolation. Run the inventory against the newly generated [story index](https://storybook.js.org/docs/api/main-config/main-config-indexers) with required IDs. Inspect at least one added or changed story and a neighboring consumer for unintended drift.
2. Run the [browser helper](runtime.md#validate-a-rendered-workflow) on the reviewed static output when available. For manual checks, serve only that output on loopback using an approved local server. Use a clean browser context per scenario. Open [the isolated canvas](https://storybook.js.org/docs/sharing/embed) at `/iframe.html?id=<URL-encoded-story-id>&viewMode=story`. Confirm the intended UI is present and usable. Capture console exceptions, unexpected requests, failed assets and loading errors. Avoid running the same interaction twice when a play function already advanced the state.
3. Run the configured interaction and accessibility suites separately. Verify the intended cases actually ran. Exercise important paths manually with keyboard and representative viewports. Compare stable screenshots at matching fixture, theme, locale, zoom and size. Check the same state in the real application, including persistence or recovery beyond the mock.
4. Report **revision · story ID · expected · observed · command or browser steps · artifact · reviewer · verdict**. Separate build, membership, render, behavior, accessibility and host parity. Record blocked and unrun checks. The author cannot supply the independent verdict.

## 5. Maintain parity

When a consumer, API, design token or fixture changes, revisit affected rows. Rebuild, compare added and removed IDs against the previous accepted inventory and explain moves or removals. Keep critical IDs in the host's existing checks where authorized. Diagnose visual differences before accepting baselines. Preserve failures, repair the smallest cause and have a fresh reviewer repeat the failed path, primary task and adjacent state. After two unsuccessful repair attempts, surface the smallest reproduction and outstanding decision.
