# Qualifying a native installation

Run the checks in a clean checkout of the plugin release with Node 24 and the client CLIs on PATH. These scripts create temporary user profiles and empty host projects, then remove them. Point `TMPDIR` at an absolute path with space for the plugin and any disposable project copies. Use a trusted plugin checkout only.

## Discover the installed code

```sh
bash tests/hosts/codex.sh
bash tests/hosts/claude.sh
bash tests/hosts/google.sh
```

The Google script accepts `gemini` or `agy` to select just one client. The default tests require no model. Each obtains the installed location, checks the version and skill against the checkout, then invokes the **installed engine** directly on a synthetic project with existing product notes and tiny scan batches. This catches packaging and path mistakes even when the checkout itself works.

| Client | Native discovery | Optional invocation check |
| --- | --- | --- |
| Codex | Marketplace install, enabled plugin and app-server skill listing | Separate read-only turns for `$design-loop:design-loop init`, a tagged comparison and strategy request and a Storybook setup request |
| Claude Code | Strict manifest validation, enabled plugin, startup registry and alias | `/design-loop init` with tools disabled |
| Gemini CLI | Extension install, enabled skill listing and installed path | Type `/design-loop:design-loop init` at the interactive prompt |
| Antigravity CLI | Strict validation, plugin install and enabled skill registration | Discovery and installed-engine checks only |

## Verify the complete skill reaches the client request

```sh
ACTIVATION_FIXTURE=1 bash tests/hosts/codex.sh
ACTIVATION_FIXTURE=1 bash tests/hosts/claude.sh
ACTIVATION_FIXTURE=1 bash tests/hosts/google.sh gemini
```

These optional probes use an empty project, a cleared environment, a local HTTP endpoint bound to 127.0.0.1, and fixed responses with no tool calls. They assert an actual turn carries the entire installed Markdown body after the front matter. A registered command alone can pass even when a client silently truncates the instructions. Repeat this check whenever the skill grows or a host changes. Request bodies are inspected in memory only. No application files enter a model request.

Gemini requires Linux with util-linux `script`, `stty` and the English interactive prompt. A startup prompt passed with `-i` or a headless `-p` request may send the slash command as ordinary text. The probe waits for the terminal to advertise its single installed skill. On a changed terminal UI, inspect the interactive flow before changing the test.

The fixtures exercise dispatch and instruction delivery. They give no evidence about live model reasoning, automatic tool selection, graphical clients, account policy or remote marketplace updates. Run a separate user-approved live session to evaluate those behaviors.

## Check upgrade and repeated init on an approved export

```sh
export PROJECT_COPY=/absolute/path/to/approved-clean-source-export
export BASELINE_ENGINE=/absolute/path/to/older-release/skills/design-loop/scripts/engine.mjs
bash tests/hosts/codex.sh
bash tests/hosts/claude.sh
bash tests/hosts/google.sh
```

Use an authorized, sanitized export of a supported product with at least one production area. Keep the export outside the test sandbox. The copy step skips Git metadata, local Design Loop state, dependency folders, SSH/GPG directories and dotenv files, and refuses linked or special files. It cannot identify every private file. No product build, tests, package install or application code execution is needed.

`BASELINE_ENGINE` is optional. Set it only to a trusted earlier bundled engine that supports persistent init, e.g. 0.5.0. The pilot creates an owner note and can seed the fresh copy with the previous engine before running the currently installed one. It checks the earlier report remains available, the owner's file survives, and the new baseline, navigation, survey queue and reconciliation report agree. With no source accounts or independent reviews supplied, the pilot requires `finish --write --require-complete` to save a partial report and exit 1. It then reruns init, checks reuse without a new run or rewritten reports, and verifies every copied source file still matches. This tests migration of project state. Each client installation itself is fresh.

Compare the `PILOT` JSON lines across clients for matching versions, digests and counts. Compare first and repeat times only under similar machine load. The commands print aggregate counts and a digest. Keep project-specific results local. A pending survey or a candidate pattern carries no independent review or approved lesson.
