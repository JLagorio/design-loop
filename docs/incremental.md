# Incremental application discovery

Run the normal plugin init again after a change. When a refresh is needed, the engine reuses verified file-level syntax facts and resolves the current graph across every batch. No extra service, watcher, package installation or project configuration is needed.

## Reading a run

The transient JSON response includes `indexing` on persistent and read-only runs. The counts describe the discovery pass only.

| Field | Meaning |
| --- | --- |
| `examined` | Indexed sources considered during discovery. |
| `reused` | Matching cached records decoded against validated inputs. |
| `parsed` | Fresh extraction attempts, including files that only support markup indexing. |
| `removed` | Previously indexed paths absent from this scan, including new omissions. Check coverage before interpreting a deletion. |
| `uncacheable` | Freshly processed files that require another extraction next time, such as unsupported syntax or normalized names without an exact source span. |
| `invalid` | Matching records rejected because of damaged integrity checks or malformed payloads. The engine reparses them. |
| `replayed` | Optional. True only when the host returns an independently validated, unchanged baseline. A complete set of current cache rows must match the verified source hashes and extractor version. |

`examined` equals `reused + parsed`. A single edited file can change many downstream relationships. A manifest-only edit can change links while every file-local record is reused. Coverage, graph edges, findings, output fingerprints and review status are separate from the counts above.

## What happens during a refresh

1. [Discovery](../packages/discovery/README.md) applies current exclusions and hashes the original bytes of every eligible source. Changes to contents invalidate a record even if size and modification time were preserved. File renames also invalidate it because paths affect conventions.
2. The [local index](../packages/store/index-cache.ts) matches each path hash, content hash and extractor revision, including parser versions. It reuses technical facts about exports, imports, declarations, selectors, JSX renders, styles and token references. A cold project or an older database starts with a full extraction.
3. [Resolution](import-resolution.md) rereads local metadata, rebuilds dependency edges, follows barrels and workspace packages, and reconnects styles and stories. New targets may satisfy an existing import. Removed targets must no longer receive edges.
4. Design, architecture, workflow and documentation passes still perform their own checks on the current project. A warm run can spend most of its time in these passes. A cache hit cannot certify host investigation, rendered behavior or test success.
5. Successful persistent init updates the `discovery_index` table in the same SQLite transaction as the baseline record. A failed publication rolls back index changes. Unchanged rows stay untouched. Read-only init and audit can consume an existing index without creating, advancing or repairing it.

## Local data and limits

The table in `.design-loop/state.sqlite` stores path and byte hashes, the extractor revision, an integrity checksum and structural facts. String values use numeric vocabulary IDs or offsets into the currently verified source or relative path. The index stores no source snapshots, raw import strings, comments, configuration bodies, token values or UI copy. Other product records, including human notes and generated registries, intentionally contain relative filenames and identifiers. Keep the local database private.

A checksum detects corruption. It cannot authenticate a database replaced by an untrusted party. Use an owner-controlled workspace. A malformed or inaccessible database remains a storage error. Preserve the database and review history before addressing storage failures.

The engine reads the current source to rehydrate cached records. It retains encoded records, symbol tables and graph data in memory. Peak memory depends on graph and file complexity. Unsupported sources and coverage gaps remain visible in `audits/coverage.json`.

## Maintainer regression checks

Run `node --import tsx --test tests/engine/index-cache.test.ts` after installing the repository's development dependencies. Tests compare cached and fresh results across aliases, package exports, file changes, encoding changes, token references, damaged records, rollback and identical reruns. Increment the format revision when file-local extraction semantics change. A relinking-only change requires no syntax cache migration.

## Reviewing impact

Use `changes` after init. The last successful transition is retained in `audits/coverage.json` alongside per-file hashes and imports. An unchanged refresh keeps that transition. The first scan after migrating from a ledger without these hashes establishes a new reference. Edited, added and relinked sources seed a reverse traversal through imports and reexports. Tests in the resulting set are candidates for reruns. Removed paths are counted and omitted from the new scope. Metadata changes conservatively include the full current graph.

Use `survey --next 5` to request the next five accounts, with affected areas ordered first. Repeat with current results until no pending, invalid or stale accounts remain. Unresolved areas remain visible in the counts. Never treat a warm parse cache as proof that a previous diagnosis still applies.

## Dense inputs and stable notes

When a large file has many distinct names, a lexical pass locates common identifiers, CSS custom properties and quoted module specifiers together. An exact substring check handles remaining names. This optimization changes how spans are found, while the stored data continues to refer only to matching input bytes. [Per-area pages](area-stability.md) use local fingerprints and evidence to limit unrelated file churn.
