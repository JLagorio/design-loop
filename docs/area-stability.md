# Refreshing a single feature

After a persistent init, each production area has a page under `.design-loop/areas/`. Use `.design-loop/audits/coverage.json` to look up the exact path under `productionAreas[].page`. Every page links back to that ledger for the baseline digest, overall coverage and current omissions.

The area header contains a short fingerprint over sorted module paths and their original byte hashes. This identifies changes within the mapped area, including source edits that leave its declarations unchanged. The page also shows entry modules with direct test evidence and the number of importing or re-exporting modules in other areas when present. The local fingerprint is a reading aid. It cannot establish runtime correctness or independent sign-off.

## What changes after an edit

- Editing one component refreshes its own area page. An unrelated page stays byte-identical when its local modules and displayed evidence are unchanged.
- New consumers, stories, test references, state selections and dependency targets can refresh a provider or consumer page without changing its local source fingerprint. Check the cited evidence for the specific relationship.
- The six project-wide notes retain the current baseline stamp. Edited owner notes remain protected. The complete current generated versions live in `reports/current/`.
- The [host survey](survey.md) has its own evidence requirements. A stable generated page does not automatically renew a prior human or agent observation. Consult `survey` after re-indexing.

File locations, line numbers and links are generated from the current graph. Local findings use stable severity and location ordering so a change to another area's priority does not reorder them. This makes a small change easier to inspect while keeping the project-level [coverage and priorities](area-coverage.md) current.

The regression test in [area-stability.test.ts](../tests/engine/area-stability.test.ts) checks file bytes and modification times through a single-area edit and revert, then verifies that a newly linked consumer and test can refresh the affected pages.
