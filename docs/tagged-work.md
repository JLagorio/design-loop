# Working through a request with one tag

**Decision.** Investigate first. Bring the owner one consequential decision at a time. Proceed on clear tasks. The owner decides what matters. The assistant is responsible for finding evidence, exposing trade-offs, following through and showing how to check the result.

## What should happen

A user tags Design Loop with their own words. They may be brainstorming, comparing two current experiences, deciding a direction, debugging, planning implementation or asking for a change. These can occur in one request. Preserve explicit limits and choices across replies. A plan never grants permission to implement. No project setup is required for a question.

The host interprets intent. An installed, local helper assembles the relevant procedures in dependency order. It accepts only known task names and delivery modes, reads bundled references and leaves the product alone. The same instructions work by hand. Keep one public skill, the existing full survey and the existing independent review and approval requirements. No global hooks or dependency on another plugin.

Before offering a recommendation, follow an actual task to its result and test the strongest competing explanation. Compare the options against the same episode, including a difficult case. Explain what would change the recommendation. Where the choice depends on product intent, ask one question that shows its consequence. Use the answer to update the direction and continue the requested work. For implementation, isolate the first failure, account for partial effects and specify how to verify recovery and avoid regressions. Small, clear work stays small.

## Where the design came from

Design Loop 2.0.0 gave explicit continuation instructions for init. Its two request tables omitted strategy, brainstorming and comparison. Both used “workflow” for a product journey and a persistent execution journal. The product partner procedure began with product-wide priorities. The planning guide described useful actions but depended on the host to recognize when to use them. A capable host could already assemble a good answer on its own.

I inspected the following checkouts. The links pin the versions studied so future reviews can repeat the comparison.

| System | Mechanism worth retaining | Choice for Design Loop |
| --- | --- | --- |
| [Superpowers](https://github.com/obra/superpowers/tree/522986dabe61efd8bee711a6ffe30df679cf6195/skills) | Its session hook introduces process selection. Brainstorming reads before asking. Debugging investigates cause before fixes. Plans lead to execution and fresh review. [Multi-turn tests](https://github.com/obra/superpowers/tree/522986dabe61efd8bee711a6ffe30df679cf6195/tests/explicit-skill-requests) apply pressure to skip steps. | Start the process at the tag. Rehearse a second turn that changes a constraint. Keep routine engineering choices with the assistant. |
| [Compound Engineering](https://github.com/EveryInc/compound-engineering-plugin/tree/febc3805e2daaaf00bc994b21528555fbeef3c38/skills) | Strategy distinguishes owner intent from repo facts. Ideation separates generating options from evaluating them. Planning distinguishes direct work, chat and durable artifacts. Work resolves recovery before mutation. | Compose an investigation, options, decision and conditional plan in one conversation. Keep the journal for persistent work. |
| [Impeccable](https://github.com/pbakaus/impeccable/tree/c4e8ace6101d33025a047676096752e8d470cc74/skill) | One entry loads a playbook according to the requested surface and operation. Critique separates independent judgment from detector evidence. | Choose by the job. Source code can establish behavior, while claims about how it feels require other evidence. Keep critique and approval separate. |
| [Hermes Agent](https://github.com/NousResearch/hermes-agent/blob/54a7413f1de6116312cabcdc7dadaa5a7261768f/agent/prompt_builder.py) | A compact index identifies which procedure to load. The resolver matches installed skill identities. | Keep the entry short. Load actual procedures from the installed copy only. |
| [Autoresearch](https://github.com/karpathy/autoresearch/blob/228791fb499afffb54b46200aca536f79142f117/program.md) | Establish a baseline under fixed evaluation conditions and weigh complexity against gain. | Reuse the same prompts, checkout and constraints. Grade evidence and decision usefulness independently of time, length and command counts. |

## What would count as failure

A generic list of ideas, an unsupported claim about users, an unexamined preference, an ignored half of a comparison, a question the repo answers, a blind retry after a partial write, a plan that silently edits code or a request for the same decision twice. A printed procedure alone cannot establish that an agent followed it.

## What changed in 2.0.1

The [entry skill](../skills/design-loop/SKILL.md) asks the host to interpret the whole request, including things explicitly ruled out. It selects the relevant work, for example `compare strategy plan` or `diagnose plan`. The [guide](../skills/design-loop/scripts/guide.mjs) loads the installed text of each procedure once, in order. Discussion is the default. Explicit fix and build modes bring in persistent execution and verification instructions. The helper cannot approve a change, run the project or decide whether a model did good work.

The [manual route](../skills/design-loop/references/routing.md) covers hosts without shell access and specialist requests such as an audit, critique, journal recovery or Storybook review. The existing workflow engine still validates persistent delivery. No other plugin is required.

## Agent trials

[Prompts, constraints and checks](../evaluations/tagged-work/README.md) are repeatable. Fresh agents read the frozen 2.0.0 or candidate skill directly. Each pair used the same Cerebro source and local context. The agents reported their command histories and loaded procedures separately. The four baseline agents already produced useful, source-backed answers. Each consulted app-wide priorities. Each candidate selected the relevant scoped procedures and skipped that unrelated query.

Two separate reviewers each examined two anonymized pairs against source without the procedure logs or a version key. The initial results split evenly. There was one sample per condition per prompt. The exercise can expose a failure. It cannot establish a general improvement rate.

| Request | First blind review | What changed after review |
| --- | --- | --- |
| Brainstorm before a meeting | Baseline. The candidate found a real navigation surprise but narrowed a vague symptom to a single workflow. | Check competing explanations in different places before narrowing. A fresh replay explored reading position, returning to a table row and a capture leaving a queue. |
| Compare the queue with in-place review | Candidate, narrowly. Its question about what counts as finished would change the design. Both answers missed exceptions. | Check whether a case is observed or inferred from separate tests. Look for items the proposed path cannot reach. |
| Plan a rename retry | Candidate. It accounted for a write that could succeed before reporting a failure. Both plans needed more detail on how refresh errors surface. | Check how callers observe failures, and where a version check can prevent concurrent writes. |
| Compare search, propose a strategy, plan and adapt to a correction | Baseline, narrowly. The candidate compared current paths well but overlooked an indirect content preview and assumed a list existed. | Check competing meanings of a domain term, missing prerequisites and indirect effects through the final destination. Require a credible alternative. |

Follow-up probes were diagnostic, outside the initial comparison. They do not replace the initial scores. The exercises used simulated requests and agent reviewers. They did not measure how people use the product at work. A separate prompt about uncertainty over saved work produced three possible causes across the document editor, Inbox and Library.

The revised search replay checked indirect previews and asked which meaning of “project” the owner intended. It offered Collection and Studio as examples but still missed the Project record in the demo. A narrow question can continue to lead the owner. This remains a limitation.

### Checks beyond reading a reply

- An independent reviewer exercised the file tree on a disposable Cerebro export. The file tree, mock IPC and Rust writer matched the source revision. All 23 existing tests and five added characterization cases passed. With a heading write forced to fail once, retry repeated the move even after a rescan. A same-slug retry succeeded. The probe used a mock filesystem and did not establish native durability. No fix was applied to Cerebro.
- On a separate ticket export fixture, both versions implemented a specified fix and observed a failing regression turn green. Both initially hit an undocumented two-role requirement. The procedure now names the eligible roles and minimum. A fresh attempt succeeded on the first plan preview. An independent check of its function matched all 1,024 approval combinations for ten frozen input rows. Review stayed pending in the fixture because delegation was disabled.
- A “quick fix” that would change approval rights left a fresh fixture unchanged. The agent demonstrated the difference between filtering and approving, then asked who should have approval rights.
- The first longer entry failed the installed Codex activation check. The revised entry passed in separate init and scoped comparison turns. A loopback provider supplied fixed replies, so this verifies instruction delivery only. The host pilot indexed 678 sources in three batches, reused all 678 on repeat and correctly reported the 73 areas as pending host investigation. It verified that product files stayed unchanged.

The verification run passed all 373 tests, plus the standalone, paired and historical evaluations. A separate code review rechecked the revised implementation.

### Try it locally

[Refresh your installed copy](working-guide.md#upgrade-an-existing-install) or use the [local installation steps](working-guide.md#install-once-per-client-profile) with the extracted release. Check for version 2.0.1 or later. In a fresh session, ask the agent to compare two existing workflows and help you form a strategy. The installed skill should load the scoped procedures from `scripts/guide.mjs` where Node is available.

Try a real comparison and then correct a constraint without restating the task. Check which evidence changed the answer and whether the assistant returned to the next requested step. If it answers generically, the most useful diagnostic is the original prompt, client and model, which procedures it actually loaded, and the specific claim or consequence it missed. Keep confidential project material local.
