# Working with Design Loop

## Set up per application

Install from a separate source checkout. The destination can be a blank directory, an existing repository or a single app in a monorepo. Start the agent and run the CLI from that destination. Two sibling apps can have different rules and hosts.

| Path in the host | Ownership |
| --- | --- |
| `.design-loop/context.md` | The product owner and dl-setup record people, vocabulary, product map, constraints and evidence. |
| `.design-loop/design/system.md` | The design owner and dl-system record interaction and visual decisions, including proposed changes. |
| `.design-loop/features/<id>/` | Each feature has nine Markdown documents, a state record and an artifacts directory. |
| `.design-loop/kit/`, `.design-loop/loop.py`, `.design-loop/install.json` | Managed copies of the portable logic, instructions, templates and file manifest. |
| `.claude/skills/dl-*/`, `.agents/skills/dl-*/` | Selected project skill adapters for Claude Code and Codex respectively. Manual mode skips these copies. |
| `.design-loop/board.html` | Generated local snapshot. Refresh with the board command. |

The installer does not modify existing application instructions, dependencies or code. It refuses conflicts with destination files. For independent work projects, take only the approved toolkit source into each environment and initialize the app there. Never export an already configured app as a starter kit. Review where these local files will be backed up or committed before adding work material.

An agent can fill the setup documents with dl-setup and dl-system. To do it manually, open the two Markdown files in a text editor, follow the comment prompts under each heading and record genuine unknowns. Refer to an existing component library if present. A greenfield system can start with one primary layout and explicitly proposed values. Run the following from the host root after setup.

```sh
python3 .design-loop/loop.py check
python3 .design-loop/loop.py new edit-order --goal "Correct an order without losing the filtered list"
python3 .design-loop/loop.py status edit-order
```

## Run and revisit decisions

Use status to see the current skill, document and command. Do not remove template headings. Use S1 for success, S2 for an interruption and S3 for an adverse condition. Mention each ID explicitly in the brief, map, prototype, critique, design, build and verification notes. Carry any extra cases through all relevant steps.

1. Write the brief, then record it with `python3 .design-loop/loop.py advance edit-order`. Repeat for the map and four options. To bind a comparison page to the direction decision, add `--evidence options.html` when advancing options.
2. At **choose**, review the directions. Run the exact command printed by status with your chosen A–D, name and reason. For a hybrid, pick the base option and specify what to borrow and what wins if behavior conflicts. If none works, reopen options.
3. Save a runnable prototype under `.design-loop/features/edit-order/artifacts/`. Exercise the scripts. Record it with `advance edit-order --evidence prototype.html` after the executable path. Use `--evidence` again for each additional critical file. Include dependencies or package a self-contained reference.
4. Have a separate reviewer or fresh agent attempt the task. Record observed evidence. Advance critique with `--result pass` only after required checks pass. If the problem is in the prototype, reopen prototype, keep the failed trial and rerun it.
5. Specify the tested flow in detail, attach the high-fidelity reference via `--evidence` and stop at **approve**. Review the reference, exceptions and acceptance checks. Run the printed command with the current revision, name and reason. A declined design goes back to design.
6. Build the smallest complete slice in the real application. Map tests to scenarios, record the revision and advance build. Capture actual test output in the feature's artifacts directory. Verify needs both `--result pass` and evidence. A failed implementation goes back to build.
7. Record what should become a local convention and why. Advance learn. Apply approved system improvements separately. Run `python3 .design-loop/loop.py check edit-order --complete` to verify that all steps were recorded.

For instance, if cancellation loses an active filter after implementation, keep reproduction evidence in verify.md and reopen the prior build.

```sh
python3 .design-loop/loop.py reopen edit-order build --why "Cancel clears the active filter in S2"
python3 .design-loop/loop.py status edit-order
```

Reopening preserves the existing working files and moves superseded records into the history in state.json. Update affected files deliberately. Use version control or versioned filenames to retain the actual old bytes. Never manually advance state.json. If the approval itself was wrong, reopen approve. If the selected structure changed, return to options or choose.

## Know what the checks cover

The CLI checks required document sections, basic scenario labels, ordered steps, named decisions tied to the displayed revision, attachments and explicit pass declarations. It hashes recorded documents and attached files. The active brief depends on context.md. The active design depends on system.md. Changing either shared document can affect several in-flight tasks. Completed records retain their historical context and system digests when shared rules evolve. Editing an old feature document or attachment still marks that record stale.

Only files actually attached to a step are checked as evidence. Attach all relevant files. Application source changes are outside this digest, so record the tested revision and rerun tests for later builds. The CLI cannot judge whether alternatives are genuinely different or whether evidence supports the conclusion. Owner commands record an attestation. For enforced access control, use the host team's authenticated review process. Keep a single writer per feature and review shared changes before merging branches.

## Move between design and code

Use dl-handoff for an optional exchange. Prepare a local [brief](../kit/templates/handoff.md) with the selected structure, synthetic states, target viewports and the question under test. Inspect any material before sharing it through an approved channel. The toolkit never transmits it. Inspect the return, compare each transition and record differences before adoption. If no external tool is suitable, do the entire review with a local HTML prototype or a native playground.

Use existing Storybook stories or another component gallery to exercise key states if available. Use the application's actual test harness. For web projects, Playwright can replay the same task with the same data and viewport. For native projects, pair native automation with matched captures. A static image cannot establish that recovery works.

## Upgrade or adapt

Put product exceptions in context.md, system.md and feature decisions. For changes that should follow every project, modify the clean source toolkit on a reviewed branch and test it with both demos. From the source checkout, preview and apply an upgrade.

```sh
python3 loop.py upgrade ../my-app --dry-run
python3 loop.py upgrade ../my-app
```

The installer checks its recorded file hashes before replacing managed copies. If a managed file has local edits, compare it with the approved source and preserve the intentional edits before reconciling. Upgrades keep the chosen adapters, app context, system and feature records. They do not rewrite earlier feature documents, remove obsolete files or migrate incompatible schemas. Use a clean branch and review the diff. If you need to remove the toolkit, first retain required feature history, then review the managed paths in install.json and remove only toolkit-owned files under your project's change process.
