# Technician assignment in Storybook

This optional example isolates one decision from the [repair desk](../repair-desk/prototype.md). Can a dispatcher tell a tentative choice from a saved assignment and recover from an interruption? The component uses native HTML controls, synthetic tickets and in-memory reservations. The queue and actual scheduling service are outside the component.

## Run locally

Use Node 22.12+ and npm. Run these commands from this directory. The [lockfile](package-lock.json) pins the dependency tree for this sample. Use your host project's dependency workflow when adapting it.

```sh
npm ci --no-audit --no-fund
npm run dev
```

Open [Ready](http://127.0.0.1:6006/?path=/story/repair-desk-technician-assignment--ready). Choose Maya and press **Assign repair**. Press Escape, verify the draft, then confirm and undo. Stop the server with Ctrl+C. The scripts disable Storybook telemetry and bind the server to loopback. Package and browser installation require access to the relevant downloads or an approved cache.

## Inspect the stories

The [CSF stories](src/assignment.stories.js) render the [component](src/assignment.js) and run a play function in each canvas. The story ID prefix is `repair-desk-technician-assignment--`.

| Suffix | State to inspect |
| --- | --- |
| `ready` | R-1042 needs 90 minutes. Two technicians qualify. Theo lacks the specialty and Luis is fully booked. |
| `blocked` | R-1046 needs 150 minutes. The only lighting technician has 90. |
| `empty` | No one is on shift. The ticket remains visible with an explanation. |
| `cancel` | Cancel closes review and leaves Maya selected with 4h free. |
| `error` | The first save fails. Retry with **Assign repair** and confirm without reselecting Maya. |
| `success` | The receipt shows 90 minutes reserved and 2h 30m remaining. Undo has focus. |
| `undo` | Reversal restores the original availability and returns focus to Maya. |

## Check the built UI

```sh
npx playwright install chromium
npm run check
```

If you have an approved local Chromium executable, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to its absolute path and skip the browser download. Use `npm run build` for the static site alone.

The check rebuilds `storybook-static/`, verifies all seven IDs in its index and serves the build on loopback. Chromium opens each story in a fresh context at 1280 × 800 and 375 × 812. Missing or failed plays, invisible cards, horizontal overflow, console or page errors, failed requests and HTTP errors fail the check.

After each play, the locally installed axe-core runs its default rules on the rendered `article.repair`. Violations fail the command. Incomplete rules are listed for manual review. The scope covers 14 end states. Storybook navigation, the transient open dialog and pages in the host application are outside these scans. Check keyboard access, announcements, focus order and task comprehension separately.

## Review a visual change

Start from a trusted revision. Choose new folders under an existing directory outside the checkout. These commands rebuild the gallery each time. Keep evidence away from `storybook-static/`, which Storybook cleans during builds.

```sh
npm run visual:record -- ../../../repair-reference
```

Inspect all 14 PNGs and approve the reference before changing the component. Run the comparison on the candidate revision with the same installed fonts and browser.

```sh
npm run visual:compare -- ../../../repair-reference ../../../repair-candidate
```

- Recording and comparison each require a fresh destination. The commands never update a reference in place. Missing screenshots or an incompatible manifest fail the comparison.
- The manifest fixes Chromium version, platform, story IDs, viewport sizes, light theme, reduced motion, locale, time zone and device scale. Use the same rendering environment for both runs.
- The check compares decoded full-page screenshots. Size changes fail. For focus-ring rasterization noise it reports and tolerates differences only when **at most 32 pixels** in an image changed **and** every channel changed by **at most 8 out of 255**. A larger area or a stronger change fails.
- A failed comparison retains candidate images and a magenta `.diff.png` mask for each same-size mismatch. Review each discrepancy before proposing new reference images.

## Exercise the checks themselves

From this directory in the complete repository, run these after building.

```sh
node ../../tests/storybook-browser.mjs
node ../../tests/storybook-visual.mjs
```

The first script checks keyboard cancellation, an exact-capacity assignment and a 320 px retry. The second uses disposable folders. It verifies unchanged renders match, existing folders cannot be overwritten, axe catches an unnamed button and a changed header produces exactly one mismatched view. Both mutations occur only in temporary browser contexts.

When adapting this to an application, render its real component, replace the fixtures and specify expected outcomes in each play function. Update the IDs in [check.mjs](check.mjs). Keep browser results separate from human review of the full workflow.
