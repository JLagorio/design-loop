# Rehearse an upgrade and recover a prior release

Design Loop 0.6 adds `design-system/catalog.json` and `storybook/plan.json` to its managed project map. The 0.5.0 engine rejects unknown entries in the SQLite ownership manifest. Pointing the old engine directly at a newer map can give a stale status and an `Unrecognized product map record` error during init. Preserve both versions and restore a matched pair.

## Before upgrading

1. Record the installed plugin version and trusted source revision, application revision and any uncommitted changes. Retain the complete previous plugin package. Capture the current `status`, `history` and `survey` locally, including baseline digest, outstanding reviews and area counts.
2. Stop all sessions and other writers using the selected application. Use a consistent, offline application snapshot. If SQLite has an active journal, WAL or shared memory file, get a consistent snapshot with the database closed or use a database-aware backup process. Never delete sidecars to make a copy pass.
3. Preserve all of `.design-loop/`, including hidden files, ignored caches, `state.sqlite`, generated pages, configuration, handoff packets, owner notes, learning records and uncommitted work. Git alone can omit ignored files. Keep the copy private and outside the application. Use a new destination. Check that the relative paths and file checksums match before upgrading. Keep an untouched original backup.
4. Rehearse the new release on a separate copy. Check the version, source coverage, review state and owner notes. Resolve any changed or stale descriptions of the application before relying on new conclusions.

## Restore without merging generations

1. Stop writers again. Make a separate verified snapshot of the newer state, including edits made after the upgrade. Record any application changes such as newly created stories. Restoring plugin state leaves application code untouched.
2. Reinstall the prior trusted package using the [native client instructions](working-guide.md#install-once-per-client-profile) in a separate profile or from a pinned local checkout. Reopen the client and check its selected version before invoking the skill.
3. Prepare a verified working copy of the **entire** pre-upgrade directory. Stage this copy and a new, unused holding location outside the application on the same local filesystem. Move the active `.design-loop/` to the holding location. Rename the staged copy into the vacant `.design-loop/` location. If the second rename fails, move the parked directory back to the vacant location. If any destination is occupied, stop and preserve all directories.
4. Use the prior release's read-only status checks. Compare the baseline digest, recent runs, owner notes and survey counts with the offline record. If application sources changed, a stale baseline is expected. Reproduce against the saved application revision on a separate checkout before refreshing. Never combine a database from one generation with pages or cache entries from another.
5. Keep both backups until you have reviewed the result. To return to the newer release, preserve any work done under the older release, restore the newer directory as a unit, activate its matching plugin and repeat the read-only checks. Review subsequent human changes individually. Newer receipts, learning results and code changes require their own validation.

Without a verified pre-upgrade snapshot, preserve the current checkout and state. Use a clean, isolated copy of the application with the older plugin to generate a separate baseline. This cannot recover historical evidence. Avoid hand-editing the SQLite manifest, deleting extra files or forcing a rebuild over the only copy.

## Maintainer qualification

The [rollback harness](../tests/hosts/rollback.mjs) uses two already-built, trusted engine bundles. It requires no plugin installation or application build. Set `OLD` to a 0.5.x engine and `NEW` to a release with the expanded manifest.

```sh
node tests/hosts/rollback.mjs "$OLD" "$NEW"
node tests/hosts/rollback.mjs "$OLD" "$NEW" "$PREPARED_SNAPSHOT"
```

With two arguments it creates a synthetic application. The optional third argument must point to an approved, sanitized, offline snapshot. It can include an existing matching 0.5 map and survey. The harness rejects links, nonregular files, checkout metadata, dependency directories, common private settings and Design Loop SQLite sidecars. Review the snapshot before use, including ignored files. It is copied in full. The system temporary directory must be outside this snapshot and have space for multiple copies.

The harness runs the engines only against disposable copies. It verifies the upgrade, a refused direct downgrade in a separate probe, restoration of the original state, unchanged prior-version replay and reactivation of the parked candidate. It checks file hashes, retained owner work, recent history, survey state and unchanged product bytes. Its checks cover relative paths, empty directories and file contents. Client marketplace rollback, concurrent writes, permissions, extended attributes, native app execution and machine failure during a directory switch are outside this test.
