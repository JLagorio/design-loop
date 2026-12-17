# Design Loop

A portable workflow for a solo product builder who wants to explore several ways to solve a task, see one work, and decide what gets built.

Bring the same **13 skills** to each application. Give each app its own vocabulary, constraints, design system, feature history and evidence. The toolkit has no model dependency, network calls, telemetry or package install. The local CLI uses Python 3.9+ and the standard library. Your chosen agent and design tools run separately.

## Try it in five minutes

From this repository, create two disposable projects in new directories.

```sh
python3 loop.py demo field-notes ../notes-trial
python3 loop.py demo repair-desk ../repair-trial
```

Each command prints paths to open locally in a browser. No server is needed.

| Try | Look for | Where the example stops |
| --- | --- | --- |
| [Field Notes](examples/field-notes/options.md) | Switch four phone wireframes between capture, interruption and failed save. Which makes an unfinished observation easiest to recover? | You choose a direction. |
| [Repair desk](examples/repair-desk/prototype.md) | Search for Nikon, choose Maya, cancel, confirm, undo. Try the lighting ticket with no capacity. | A simulated owner picked A. The interactive prototype awaits critique. |

Both examples use invented data. The installer leaves them out of your application.

## Bring it to your project

Keep the toolkit checkout beside your app. Replace `../my-app` with the app root. Preview first if the repository already has agent instructions.

```sh
python3 loop.py init ../my-app --name "My app" --agent both --dry-run
python3 loop.py init ../my-app --name "My app" --agent both
cd ../my-app
```

Choose `claude`, `codex`, `both` (default) or `manual`. Start your coding agent in the app and give it this request.

> Use dl-guide to set up Design Loop for this project. Read the existing product and code first. Interview me only about decisions the project cannot answer. Establish the product map and interaction rules. Pick one frequent, consequential task with me. Show four structurally different ways to do it with the same realistic scenarios. Tell me which you recommend and what it sacrifices. Stop for my choice before prototyping.

For a new product, add one sentence describing who has the problem and what they need to accomplish. For manual use, read [dl-guide](kit/skills/dl-guide/SKILL.md) and follow the same files and commands. The CLI manages state. A person or agent performs the design work.

## How a feature moves

| Stage | Skills | Result |
| --- | --- | --- |
| Set up once per app | [dl-setup](kit/skills/dl-setup/SKILL.md), [dl-system](kit/skills/dl-system/SKILL.md) | Product context, visual rules, page types and interactions |
| Explore | [dl-frame](kit/skills/dl-frame/SKILL.md), [dl-map](kit/skills/dl-map/SKILL.md), [dl-explore](kit/skills/dl-explore/SKILL.md) | Task, workflow map, four comparable options and **your choice** |
| Test | [dl-prototype](kit/skills/dl-prototype/SKILL.md), [dl-critique](kit/skills/dl-critique/SKILL.md) | A runnable trial with interruptions, errors and recovery |
| Design | [dl-design](kit/skills/dl-design/SKILL.md), optional [dl-handoff](kit/skills/dl-handoff/SKILL.md) | High-fidelity reference, interaction contract and **your approval** |
| Deliver | [dl-build](kit/skills/dl-build/SKILL.md), [dl-verify](kit/skills/dl-verify/SKILL.md) | A working slice in the host app, tested against the approved reference |
| Improve | [dl-learn](kit/skills/dl-learn/SKILL.md) | An evidence-backed proposal for what the app should reuse or change |

**Two decisions stay with you.** The agent stops at direction selection and at design approval. Review the materials and run the owner command shown by status. If an approved input or attached reference changes, progress pauses for review. Reopening an earlier step retires downstream decisions and preserves their history.

## Resume tomorrow

Run these from the host application's root. The board is an offline HTML snapshot of outstanding decisions, revision requests, next commands and feature history. Regenerate it after changes.

```sh
python3 .design-loop/loop.py status
python3 .design-loop/loop.py board
python3 .design-loop/loop.py check
```

Keep one feature in implementation and one or two in exploration. Give each a distinct ID. A fresh agent can start from the board, read the current records and continue the same task.

## Keep project data under your control

The CLI writes locally. Your agent, design tool, version control and hosting service have their own data policies. Use approved environments and synthetic fixtures. Keep app records in the appropriate host project. Review what you commit. The CLI records named decisions and checks files. It cannot authenticate the reviewer, judge visual quality, control edits outside the workflow or prove a test was run.

- [Operator guide](docs/working-guide.md) covers decisions, failure paths, optional Claude Design exchange, working offline and upgrades.
- [Review prompts](docs/review-prompts.md) give concrete ways to challenge the design and validate a build.
- Run `python3 -m unittest discover -s tests -v` from this checkout to verify the toolkit.
