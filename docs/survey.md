# Checking the host's product survey

After persistent init, the installed agent reads real code behind each production area and writes its account under `.design-loop/knowledge/`. The generated area maps and the independent review sample serve different purposes. Neither contributes a completed host account by itself.

To inspect progress directly, set `SKILL` to the installed `skills/design-loop` directory and `PRODUCT` to the approved application root.

```sh
node "$SKILL/scripts/engine.mjs" survey --root "$PRODUCT" --json
```

The command reads the current baseline, coverage ledger, expected survey pages and source evidence. It writes nothing. It returns the baseline state and digest, counts, all area IDs and paths, and the remaining area IDs. Results omit page text. For a read-only assessment without a saved baseline, use the host's in-chat account instead.

## Reading progress

A `current` baseline can have every area pending. If the baseline itself is `missing`, `stale` or `damaged`, resolve the baseline problem before interpreting progress. Empty totals in those states mean no trusted queue was available.

| Area state | Next action |
| --- | --- |
| `pending` | Open the area's generated page and trace a real task in source. |
| `invalid` | Inspect the reported reason. Check structure, citations, ownership, duplicates and unsafe links. Preserve existing owner files. |
| `stale` | Compare the earlier account against the current baseline and revisit affected callers before recording a new observation. |
| `unresolved` | Follow the stated next check. Keep uncertainty visible. |
| `source-checked` | The host reported a source check and the account passed structural and citation checks. Review its interpretation independently. |

The `remaining` queue contains every area outside `source-checked`. Compare counts with all production areas, including those without findings or independent assignments. The checker cannot determine whether a conclusion is true, a test ran or a reviewer was independent. It always reports `verification` as `not-assessed`. See [independent reviews](reviews.md) for receipts.

## Recording a task

Take the exact `key`, `path` and full baseline `digest` from the current result. Paths are product-relative. The key is the generated area page's basename without `.md`, including its twelve hexadecimal characters. A task spanning areas can share one page. Include one section per area, starting with the area whose key names the page. Keep one current section per area across all pages. Give each area its own observation and source.

Here is an illustrative structure with placeholders. The actual host must derive each observation from the current product.

```md
# Restoring a draft after navigation

## Area <area-key>

- Baseline <full-baseline-digest>
- State source-checked
- Task Return to a draft after checking a related record.
- Source `src/editor/Draft.tsx:43`
- Behavior The editor recreates its selection from the saved record ID when it mounts.
- Consequence Unsaved edits remain outside the restored record.
- Risk Leaving during a save can show an older draft on return. Compare the revision before restoring.
- Test `tests/editor.spec.ts:29` The assertion checks the saved ID after navigating back.
- Gap The assertion does not check pending edits. Interrupt a save and inspect the restored text.
```

Use an optional single title followed by `## Area` sections and one named bullet per line. Keep broader narrative and progress notes in a separately named index. Include `Task`, `Behavior`, `Consequence` and `Risk` for a source-checked section. Explain a relevant recovery or counterexample in `Risk`. Include `Test` with a cited test and an observation, or `Gap` with a concrete missing check, or both.

For an unresolved trace use the same area heading, digest, task and source. Replace the other fields with `State unresolved`, `Unknown` explaining the missing link, and `Next` naming a check that could settle it. If no source can be cited, leave the area pending and identify the blocker in the index.

Cite a nonblank one-based line from an indexed production file that the ledger assigns to that area. The ledger's `included` entries identify membership. Repeat `Source` for additional indexed locations, including consumers outside the area. Each citation must use the exact project-relative path and line in backticks. A `Test` citation should target a test directory or a conventional test, spec, e2e or cy filename. For other harnesses, describe the evidence boundary in `Gap`. Never paste source bodies, secrets or production records.

Preserve older sections under their original digest. After rechecking, append a fresh section to a host-owned page. Update only the host's own current work in progress. Never edit a generated or owner-maintained file to satisfy the checker. Survey Markdown pages remain separate from adopted lesson JSON. Use the [initialization procedure](../skills/design-loop/references/initialize.md) for the full host workflow.
