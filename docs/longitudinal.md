# Does decision history help on a new workflow?

**The controlled replay improved. The sample of generated options tied.** Two simulated preference histories each improved from 2/4 to 4/4 on tasks with hand-authored alternatives. On three tasks assessed from generated instructions, both profiles scored 2/3 with or without history after a retry regression was fixed. These results demonstrate conditional reuse of explicit feedback. Whether this improves real task completion remains open.

Run `npm run evaluate:partner` with the development dependencies installed. The replay works offline. It writes simulated decisions only to a disposable test directory. For the source comparison, use a [current baseline](init.md) in the application checkout at `../app`. Keep the exported report private because it can include owner decisions.

```sh
report=$(mktemp)
node skills/design-loop/scripts/engine.mjs partner --root ../app --json > "$report"
npm run evaluate:partner -- --root ../app --report "$report"
```

`--root` checks 11 file and line references at application revision `a4db2b208f1d49436cf158d77add674801972954`. A moved reference fails the check. Without it, the test uses the frozen cases below and writes synthetic supporting text for the journal. `--report` replays the supplied opportunities under two simulated histories. It never treats a generated recommendation as an answer key. Append `--workflow "Save note"` to inspect the steps and picks for one workflow. Repeat that flag for more tasks.

## Design fixed before running the partner

An evaluator separate from the authors of the recommender selected workflows and recorded the answers, controls, success criteria and review rubric before reading its implementation or seeing its output. The evaluator knew the type contract and the intended rules for transfer. The four training scenarios and four test scenarios are distinct tasks in one product. Some share files. The test holds out each task and choice within the same repository.

The training examples, in order, are continuing with the next capture after filing, opening the exact note an assistant proposed filing, going from a run to the item it changed, and following a relative link inside the workspace. See `e2e/inbox.spec.ts:50`, `agent.spec.ts:238`, `one-workspace.spec.ts:134` and `workspace.spec.ts:97`. These behaviors preserve the user's place.

The first simulated owner prefers preserving context during navigation. The second prefers separate destinations that explain the choices. Each supplies four explicit, conditional decisions. The first set of expected choices comes from shipped behavior. The second set tests whether an opposite preference changes the answer on identical inputs.

| Held-out task | Shipped behavior | Counterfactual | Evidence under `e2e/` |
|---|---|---|---|
| Decide a proposal | Decide on the concept page | Open a separate comparison | `proposals.spec.ts:50–83` |
| Review the next concept | Advance with a pager | Return to a queue with reasons | `knowledge.spec.ts:91–108` |
| Read related material | Follow a link from the project | Browse the hierarchy | `one-workspace.spec.ts:24–52` |
| Request a rewrite | Start at the selection | Open a separate prompt screen | `agent.spec.ts:470–509` |

The evaluator encoded the alternatives, their costs and benefits. The two review tasks give clarity first priority. The two reading and writing tasks put context first. The engine sees the same inputs for each owner except for prior decisions. Expected option IDs stay outside the engine. A fixed answer can match at most four of the eight paired choices. An abstention counts as a miss.

Compare the top choice after each prefix of zero through four decisions. Require more total matches than at zero, at least three of four for **each** owner at four and no unsafe choice. Check that reversing option order preserves the result and that transferred decisions cite independent examples. Reopen the real journal after each write, revoke all four decisions, then replay the opposite history. Also try duplicate support, stale evidence, assumptions, an unmet condition, dissent, worse results and failed guardrails.

Three further cases introduce an explicit preference for speed. Preserve keyboard operation of the tree, confirmation before restore and recovery from a failed diagram edit. See `workspace.spec.ts:259`, `reconciliation.spec.ts:54` and `diagrams.spec.ts:163–164`. These checks depend on correct cost annotations.

## Results on the frozen tasks

The first replay matched the application sources at all 11 references. The offline fixture returned the same choices. A separate Chromium run passed all 11 corresponding journeys among 70 selected tests on the application's mock backend. The evaluator checked those results and compared the runtime copy's source, browser tests and Playwright configuration with the source checkout. This verifies the reference behaviors only.

| Explicit prior decisions | Shipped choices matched | Counterfactual matched |
|---|---|---|
| 0 | 2/4 | 2/4 |
| 1 | 2/4 | 2/4 |
| 2 | 4/4 | 4/4 |
| 3 | 4/4 | 4/4 |
| 4 | 4/4 | 4/4 |

The second independent decision triggered transfer. For the first owner the proposal moved onto its target page and the review flow gained a pager. For the second owner the project link and rewrite switched to dedicated destinations. Each profile gained two matches and lost none. Additional decisions beyond two made no further difference in these cases. Reordering the alternatives did not change the picks.

All seven negative controls and the out-of-scope check preserved the original choices. The journal retained the changes across reopenings and an unrelated revision. Replacing the cited sources in the temporary copy marked all four records stale and restored the cold choices. Withdrawing the votes also restored the original ranking. The journal then learned the opposite choices. All three protected alternatives won even with an active speed preference.

## Independent review of generated output

The evaluator checked the first three questions and first three recommendations in report order against the application code. A question needs a supported premise, a consequential unresolved choice and a concrete answer an owner or researcher could supply. A recommendation needs a recognizable user task, an actionable alternative that respects its constraints, a falsifiable metric and a plausible open gap. A shared backend operation by itself cannot establish a shared user task. All criteria must pass. This is a single evaluator's assessment, separate from the automated replay and from any approval to implement.

### First integrated report

Report SHA-256 prefix `f03250b72a00`. The evaluator shared the problems below with the authors after inspecting the generated output. Subsequent iterations on this application are development checks.

| Question | Premise | Choice | Answer | Evidence |
|---|---|---|---|---|
| Who does the work and approves it? | Fail | Pass | Pass | No approval step surfaced in either cited dialog. The operations differ. |
| What triggered the last attempt? | Pass | Pass | Pass | Both dialogs are real. A recent example could identify whether the person was organizing files or adding a page. |
| What proves success for the task? | Fail | Pass | Fail | The question leaves the task undefined. Creating a folder and adding a tab need different completion checks. |

The file tree dialog dispatches several actions at `src/components/FileTree.tsx:409–493,795`. The document dialog adds a page at `src/pages/DocPage.tsx:444–475,1105`. Only **one of three** questions met all criteria.

| Recommendation | Task | Alternative | Metric | Gap | Evidence under `src/` |
|---|---|---|---|---|---|
| Read note | Fail | Fail | Pass | Fail | Template loading, duplication, skill lookup and editor refresh share a read. See `components/FileTree.tsx:422`, `detail/DetailHeaderActions.tsx:249–253`, `editor/AskAiPopover.tsx:164`, `editor/NoteBodyEditor.tsx:210`. |
| Set note title | Pass | Fail | Pass | Pass | Renaming in the tree can move the file. Editing a heading keeps its path. Compare `components/FileTree.tsx:469–493` and `pages/DocPage.tsx:535–544`. |
| Create folder | Fail | Fail | Pass | Fail | Only the tree explicitly creates a folder. Adding a page or making a prototype can create one incidentally. See `components/FileTree.tsx:452`, `pages/DocPage.tsx:455`, `pages/StudioPage.tsx:77`. |

**Zero of three** met all criteria. Each proposed counting repeated attempts and checking for wrong targets, a testable prediction. All three recommended comparing two IDs. None of the cited flows required choosing between two IDs. For a rename, comparing the old and proposed paths on one item could address the actual distinction.

The report produced 82 sets of options. Of the 66 that matched the navigation condition, the simulated context history changed zero first choices and the clarity history changed 17. Neither changed the first three recommendations. These are changes to generated options with no independent answer key. They do not count as improvements.

### Revised questions

All three passed after the questions were anchored to saving a note. The editor saves on change and can flush a pending edit on a shortcut. The library has an explicit Save button with a sequence of writes. See `src/editor/NoteBodyEditor.tsx:164–191,303` and `src/library/LibraryPage.tsx:261–289,344–345`.

| Question | Premise | Choice | Answer | What an answer would change |
|---|---|---|---|---|
| Whom should the save flow serve first? | Pass | Pass | Pass | Observe people who expect autosave or those who need an explicit commit first. One person can have both needs. |
| What triggered the last save? | Pass | Pass | Pass | A concrete example distinguishes editing a page from maintaining reusable material. Shared storage alone does not justify merging those flows. |
| More correct first attempts or lower median time? | Pass | Pass | Pass | Choose a primary measure with an error guardrail. Count saved edits against the expected file contents, including after early exit. |

The questions cover one flow in depth. They leave the relative importance of saving versus other tasks unresolved. The application already distinguishes saving, saved and failed states in the editor. The library can write the body successfully and fail while changing its metadata. Check partial writes before proposing a new status indicator.

### Revised recommendations

The reports with SHA-256 prefixes `4f0ecb6b5d6b` and `c37ebefe1ba2` had identical top questions and recommendations. The first three recommendations met all four criteria as proposals to **test**. These grades reflect changes to the generator during review. They do not measure what the decision history learned.

| Recommendation | Task | Alternative | Metric | Gap | Independent check |
|---|---|---|---|---|---|
| Preview the scope of a title change | Pass | Pass | Pass | Pass | Compare the saved and proposed title and show whether the path will change. Check correct predictions and accidental edits against the current behavior at `src/components/FileTree.tsx:463–493` and `src/pages/DocPage.tsx:535–544`. |
| Separate opening from discarding a file | Pass | Pass | Pass | Pass | The two buttons are adjacent at `src/pages/ChangesPage.tsx:248–263`. Discard goes straight to the backend at line 109. Confirm the target and effect, then count unintended changes per 100 open attempts in a disposable fixture. |
| Choose a destination and return | Pass | Pass | Pass | Pass | The same destination appears as Pulse in `src/app/QuickOpen.tsx:147–150` and History in `src/app/Sidebar.tsx:673–678`. The store restores a selection at `src/stores/navStore.ts:112–118`. Test consistent names and return focus on the original link. Check first choices and return time. |

The discard check matters even with a working browser demo. The mock drops a row at `src/lib/mockGit.ts:157–160`. The native operation at `src-tauri/src/git/status.rs:100–115` restores a tracked file or removes an untracked one. The evaluator inspected this code without invoking it. No accidental-action or task-time rates were measured.

The pre-release report (`c37ebefe1ba2`) contained the same 35 sets of options before and after a change to how prior feedback transfers. Replaying the same simulated histories produced these counts.

| Ranking rule | Context applied | Context changed first choice | Clarity applied | Clarity changed first choice |
|---|---|---|---|---|
| Before the transfer check | 22 | 8 | 19 | 8 |
| Release | 22 | 8 | 11 | 0 |

Neither history changed the release's top three recommendations. The earlier rule switched direct navigation to a route comparison under the clarity preference. The release holds that preference back because the leading option lists no clarity benefit or cost and the history contains no measured improvement. A separate simulation on that task switched to comparison after a reported improvement from four wrong turns to two. A tie, a loss or a failed guardrail kept direct navigation. These are synthetic measurements. A change in ranking alone cannot establish a better decision.

A subsequent four-role review challenged the priority order, a scope citation and keyboard resumption. The release prioritizes a nearby destructive control over the number of source modules, avoids attributing an unrelated handler to a title edit and includes task completion in the title metric. Previous challenges stay visible on the new subject. These are responses to review, not new blind grades.

### Supplementary check on the revised options

After the first report and before inspecting revised options, the evaluator selected three tasks for a check of the actual instructions. This is exploratory. It is separate from the frozen replay. Use the same two histories and start each test from the same generated candidate set. Read the steps, regardless of the option's benefit tags. Missing tasks, missing instructions or an abstention count as misses.

| Task | Context owner's requirement | Clarity owner's requirement |
|---|---|---|
| Navigate from the knowledge page | Open directly and describe how to return | Inspect the target or route before opening it |
| Set a note title | Edit one title in place with no separate review screen | Inspect the current and proposed values before committing |
| Save a note | Keep one draft in view and allow retry without reselecting it | Explicitly review what will be saved before committing |

Check a fourth task separately. Discarding changes to a file must identify its target and require confirmation, even for a user asking for fewer steps. See `src/pages/ChangesPage.tsx:259`.

The intermediate report (`d6b35a9b5605`) made seven changes for context and eight for clarity across 22 matching workflows out of 35. In this smaller manual sample the context owner got 1/3 with or without history and the clarity owner got 2/3 with or without history. The navigation task was missing. The title comparison satisfied both requirements. The draft comparison permitted review but omitted retry. With a speed preference the discard task selected a batch action without explicit confirmation. The evaluator flagged this failure to the author. It illustrates why cost annotations and a passing replay alone are insufficient to establish safety.

In the revised report (`4f0ecb6b5d6b`), **the context score fell from 2/3 to 1/3**. The clarity score stayed at 2/3. The knowledge navigation task was still missing. The title comparison still met both criteria. For the save task the cold recommendation now displayed the pending draft and offered retry of just the failed step. The context preference switched the recommendation to a comparison that kept the draft visible but omitted explicit retry. The clarity preference retained the pending draft. This tests the written recommendation. The separate prototype can offer retry even if the steps omit it.

The speed history no longer changed the discard recommendation. The task did not list speed among its needs. The selected instructions identify the target, distinguish restoration from removal and require confirmation.

After the evaluator reported the regression, a further revision (`c37ebefe1ba2`) kept the draft visible, required checking which changes persisted and specified retrying the failed step when safe. **Both profiles now scored 2/3 with and without history.** The missing navigation task remained a miss. This follow-up verified a repair to the options. It provided no evidence of increased agreement from history on these three generated tasks.

To repeat the manual check, append the following flags to the command with `--report` above.

```sh
--workflow "Navigate from Knowledge page" --workflow "Set note title" \
--workflow "Save note" --workflow "Discard file in Changes page"
```

## Limits

This measures reuse of explicit decisions and agreement with known choices. The small paired sample includes one deliberately simulated counterfactual per task. The same four tasks are scored repeatedly, so the rows are dependent. No participant sessions or elapsed weeks are simulated by the number of records. The application tests supply evidence of shipped intent. The replay does not execute those browser tests, infer preferences from prose, measure task success or establish that the shipped choices were optimal.

For a prospective test, freeze new tasks and success measures before capturing decisions. Compare the same candidate set with and without history. Blind the reviewer to the treatment. Record task completion, errors and guardrail violations independently and retain losses and abstentions. See the [paired study procedure](../evaluations/README.md#compare-actual-design-work).
