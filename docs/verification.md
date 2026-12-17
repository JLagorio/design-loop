# Verification report · 0.2.0 private beta

Separate reviewers exercised fresh copies of the plugin, isolated test projects and synthetic browser fixtures. Results cover the versions and paths below. They are engineering checks. No production application, work data, real scheduling system, or participant study was used.

## Native clients

| Client tested | Local install, discovery, upgrade and removal | Independent invocation check |
| --- | --- | --- |
| Codex CLI 0.172.0-alpha.2 | Passed | `$design-loop:design-loop` expanded the skill body and request. The shorter form did not force expansion. |
| Claude Code 2.1.351 | Passed | `/design-loop` expanded the skill body and request. The namespaced command was registered as well. |
| Gemini CLI 0.74.0 | Passed | Interactive `/design-loop:design-loop` activated the skill and supplied the request. The short form and headless slash command were unreliable. |
| Antigravity CLI 1.5.32 | Passed including strict validation | Prompt execution required an authenticated session. Only packaging, registration and lifecycle are verified. |

Each client used a disposable user profile. Upgrade checks used a temporary higher-version fixture, not a published release. Both product directories retained the same files across install, repeated install, upgrade and removal. Local test endpoints received the expanded instructions and user arguments for the first three clients. They returned no real model work. The source for installs was a local checkout. Private GitHub clone authentication, remote marketplace delivery, desktop clients and live provider behavior remain unverified. A connected GitHub account here does not automatically authorize the coding client on a separate machine.

To repeat the native installation and discovery subset, start in the plugin checkout with Node and each corresponding client on PATH. Each script creates its own temporary profile.

```sh
bash tests/hosts/codex.sh
bash tests/hosts/claude.sh
bash tests/hosts/google.sh
```

The Google script accepts `gemini` or `agy` to exercise one client. These scripts do not send prompts to a model. The separate local prompt expansion and upgrade experiments above are not part of those scripts.

## Product scope, decisions and recall

Run `node --test tests/*.test.mjs` with Node 22.12 or newer. No package install is required for this suite.

- The metadata helper was tested on blank, populated, mixed-codebase and linked fixtures. A separate walkthrough scoped one app in a multi-product workspace, created two notes for an offline greenfield product and audited a synthetic retry workflow without modifying its source. The audit correctly distinguished a source-level concern from a demonstrated runtime failure.
- Fresh processes exercised a full sequence of reviewed alternatives, selection, prototype, approved design, implementation, verification and adoption. A lesson appeared only after adoption and only in the relevant product. Changed source, missing approval, retirement, replacement and malformed input were checked. A dependent review dated before its required decision is rejected. A current digest is evidence of unchanged bytes, never proof of identity or test quality.
- The legacy reader correctly selected critique for a valid task and paused at options for an altered design. A second test included nested attachments and Unicode decisions. It left v0.1 records unchanged. A positive compatibility check does not grant independent approval.
- The [verification protocol](../skills/design-loop/references/verification.md) requires actual separation. Hosts without a separate reviewer should return a pending result. A new role in the same conversation does not establish independence.

## Storybook

The [runnable example](../examples/storybook/README.md) uses Storybook 11.0.7, real HTML components, Vite, Chromium, Playwright and axe-core. Follow the example's clean install and check instructions. In the repository root, you can then verify index membership separately.

```sh
node skills/design-loop/scripts/storybook.mjs --root examples/storybook \
  --index storybook-static/index.json \
  --expect repair-desk-technician-assignment--error \
  --expect repair-desk-technician-assignment--undo
node tests/storybook-browser.mjs
node tests/storybook-visual.mjs
```

| Independent test | Outcome |
| --- | --- |
| Build and index | Fresh locked install and static build. Seven indexed story IDs. Missing, docs-only and test-only entries correctly failed expected-story checks. |
| Rendering and recovery | Seven stories at 320, 375, 440, 441, 768 and 1280 px in Chromium 158. No overflow or page errors. Tested keyboard, touch, cancellation, confirmation, retries, exact capacity, undo and reassignment. |
| Accessibility | Automated checks found an invalid status role on a heading. Fixed and retested. Component scans passed across both configured viewports. Separate 320 px checks of all seven states and the open dialog had no reported violations or incomplete rules. |
| Visual comparisons | All 14 baseline and candidate pairs matched in one controlled environment. The comparator tolerates up to 32 changed pixels only if channel differences also stay within 8 of 255. Boundary tests and a deliberate CSS change confirmed failures outside tolerance. Existing reference files were preserved. |
| Integration | Shared assignment states matched the separate repair prototype at 320 and 1280 px. Empty and failed-save fixtures are gallery-specific. |
| Negative controls | Broken play assertion, invalid accessibility role, unnamed button and changed header were detected. |

These checks cover a synthetic component and its example prototype. Other browser engines, native screen readers, human usability and real service integration require separate evidence in each host application.
