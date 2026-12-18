# Storybook automation

For “set up Storybook” or a gallery that stopped after a few examples, use [full setup and recovery](storybook-setup.md). The commands here work on individual pieces of that plan.

Ask Design Loop for **storybook audit** inside the approved application. A plain init includes a static plan. An audit can also run without prior setup and without writing files. The native client should keep application edits and project execution separate from that audit.

## Read the plan

Set `SKILL` to the installed directory containing `SKILL.md`, and `PRODUCT` to the selected package root. For a workspace with separate Storybooks, run the audit at each owning package before generating files.

```sh
node "$SKILL/scripts/engine.mjs" storybook --root "$PRODUCT" --json
```

The plan combines the source graph, production consumers, linked CSF exports and state candidates inferred from local prop types. Unlinked components appear first. Compare the number of consuming files, affected tasks, existing stories and required providers. The `ready` count means the engine can propose a fixture. It says nothing about whether it will render successfully.

State matching is case-insensitive by export name. Inspect different names for the same state, object spreads, custom renders, decorators and filtered exports before writing. Other renderers, MDX, alias boundaries and dynamically generated stories may need manual pairing. A source link, a built index entry, a successful interaction and application parity are separate observations.

## Review one candidate

Select an exact `target` from the returned plan. In this example the application already supplies a React renderer and Storybook with `storybook/test` support.

```sh
target='src/ui/Toggle.tsx#Toggle'
node "$SKILL/scripts/engine.mjs" storybook --root "$PRODUCT" --target "$target" --stage --json
```

The inert draft lives in `.design-loop/storybook/drafts/` with a `.txt` suffix. Its import is relative to the proposed final location. The result supplies the destination, proposed states and content digest. Review the complete draft and its dependencies. Confirm that every state uses synthetic data and cannot call a real account, service, filesystem or native command. Add the owning providers and mocks where necessary.

- Local function exports with simple inline or named TypeScript props and parameterless functions can produce a draft. The engine also handles several type aliases and intersections. A local React dependency signal is required.
- State candidates include long labels, checked, disabled, pending, error, size and variant when the API supports them. The engine varies one input at a time. It leaves combinations and real recovery behavior to the host.
- Critical missing inputs, external prop contracts, generic wrappers, overlays needing portals and complex callbacks may block automatic generation. Supply the reviewed adapter or fixture by hand. Optional unsupported props are omitted.
- A single native checkbox, switch or button with a supported callback gets an interaction probe for a named control and one callback. Disabled and checked probes inspect the corresponding DOM state. Other stories get a basic mount check. Confirm the real transition and persistence separately. A generated assertion can fail when the implementation uses a different contract.

For an authorized addition, rerun the selection with `--write`. A new adjacent `*.design-loop.stories.tsx` or `*.design-loop.stories.jsx` file is created exclusively. Existing files remain intact. Compare the returned digest with the reviewed draft and inspect the actual diff before executing anything.

```sh
node "$SKILL/scripts/engine.mjs" storybook --root "$PRODUCT" --target "$target" --write --json
```

## Compile and verify

**Only run these commands on a trusted, approved package and reviewed fixtures.** A build runs local JavaScript, including project config, plugins and their dependencies. A browser check loads local tooling and runs the selected stories. Neither is a sandbox for untrusted code. For a package without Storybook, agree on the renderer and dependency changes first. The command installs nothing.

```sh
node "$SKILL/scripts/engine.mjs" storybook --root "$PRODUCT" --target "$target" --compile --axe --widths 375,1280 --json
```

The compiler requires a package-root `.storybook/main` and a project-local Storybook binary. It invokes Node directly with telemetry disabled, a restricted environment and a fresh output directory under `.design-loop/cache/`. Its timeout is five minutes. The result includes the path, installed version, exit code and a digest of the build output stream. A failed build never falls back to an old index. Inspect package setup and run the trusted project's own build for detailed diagnostics when needed.

For an existing approved build, select explicit story IDs or omit the selection for every indexed story. For generated stories, use `--target` to require every generated ID and its source import path. Use the separate [browser command](browser.md) when you need render-only results or visual baselines.

```sh
node "$SKILL/scripts/engine.mjs" storybook --root "$PRODUCT" --build storybook-static --ids 'settings-toggle--ready,settings-toggle--disabled' --axe --json
```

The command rechecks source and profile fingerprints, hashes static assets before and after inspection, and reports a case per requested width and story. A prebuilt gallery has unknown freshness. A new compilation records which approved build ran. Neither proves that a custom build used every input. Missing IDs, mismatched ownership, altered assets and incomplete interactions prevent success. `played` requires passing play functions for the selected cases, successful browser checks and any requested axe checks. Include the exact commands, case counts, failed checks, limitations and independent replay in the handoff.
