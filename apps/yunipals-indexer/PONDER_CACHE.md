# Ponder block cache maintenance

Run these commands manually from `apps/yunipals-indexer` on Node 24. No job starts on deployment. The cache command is for a planned outage on PostgreSQL 16 with the unified four-chain layout and Ponder 0.17.5. Rehearse this exact version on a disposable restore before scheduling maintenance. Measure the build, digest comparisons, WAL growth, rollback, restart and time to catch up with live heads.

## Plan a single cache rewrite

Use dedicated environment variables. Never put connection strings on the command line. Supply the actual database names and the active physical Ponder schema separately so a connection to a different database or release fails closed.

| Variable | Required access |
| --- | --- |
| `PONDER_MAINTENANCE_DATABASE_URL` | Indexer database, trusted maintenance role with DDL, ownership, grant, lock, temp and read access to all relevant schemas |
| `PONDER_MAINTENANCE_MARKET_URL` | Matching market database, read access to canonical sales, checkpoints and shared consumers |
| `DB`, `MARKET_DB`, `APP_SCHEMA`, `READ_SCHEMA` | Shell variables for the commands below. The logical read schema must expose the current ownership `source_boundary(text)` function |

```sh
pnpm ponder:cache plan --database "$DB" --schema "$APP_SCHEMA" \
  --market-database "$MARKET_DB"
```

Planning reads the current cache and builds temporary tables, then rolls back. Budget for a full scan and temporary disk writes. Review the per-chain totals, retained rows, cutoff heights, original size and estimated working space. The estimate uses three times the retained row bytes, an allowance per retained key and additional scratch room. It is a planning estimate for a shared filesystem. Check actual free space and WAL retention, replication slots, backup jobs, temporary tablespaces, long transactions and other users of each underlying volume. A remote SQL connection cannot check filesystem capacity. Reserve operating headroom separately and monitor continuously. Cancel the transaction early if the reserve is threatened.

The [selection](scripts/ponder-cache/prepare.sql) retains existing headers from the latest 14 days, covered interval edges, rows outside complete intervals, heights within 4,096 blocks of saved checkpoints and referenced headers. It checks hashes, event and transaction references, continuous coverage and recovery positions on the other chains. Sparse historical headers remain available without advertising complete block coverage. Explicit historical syncs may need archive RPC access. Existing log coverage, application records and checkpoint tables are never pruned.

## Pause, build and switch

1. Verify a recent recoverable database backup on separate storage. Record the current release, chain heads, consumer checkpoints and reader health privately. Ensure the operator can stop restarts and resume all services.
2. Pause all writers sharing the sync database, observers, consumers, market writers, replays, backfills, pruning and release migrations. Drain readers and long-lived connections. Shut Ponder down cleanly so the active schema is unlocked. Reads from the two databases are not atomic. The external writer pause is essential.
3. Recheck capacity and set `AVAILABLE_GIB` to the measured usable working space after reserves. The flags below attest to operator checks. They do not create a backup, pause processes or measure the server.

```sh
pnpm ponder:cache apply --database "$DB" --schema "$APP_SCHEMA" \
  --market-database "$MARKET_DB" --available-gib "$AVAILABLE_GIB" \
  --backup-verified --writers-paused
```

The command repeats the plan under writer locks, builds a logged replacement with its primary key and matching permissions, and checks each retained row by chain, height and SHA-256 of its PostgreSQL binary record. The original, the new table and the verification data coexist. The build rechecks market references before switching. The switch requires immediate exclusive locks and updates block intervals in the same transaction. Any pre-commit failure rolls back the build. If the connection drops during commit, inspect `yunipals_cache_rollback.state` and the active table identity before deciding how to continue.

## Validate and choose one outcome

Restart the indexer, observer and consumers on the same release. Keep backfills and further deployments paused. Compare the observed and indexed heights and hashes on all four chains with current heads. Check the public collection and marketplace readers, logs and replication. Wait for the real catch-up. HTTP health alone can turn green earlier.

```sh
pnpm ponder:cache verify --database "$DB" --schema "$APP_SCHEMA" \
  --read-schema "$READ_SCHEMA"
```

Verification checks the retained digests, the rollback identity, append-only interval growth and fresh ownership readiness on all four chains. Check downstream consumer checkpoints against the pre-maintenance values. If a boundary regresses, wait for the consumers to catch up before relinquishing rollback. Keep the rollback copy until the operation has been accepted.

**Rollback.** Pause and drain the writers again. Use this path while changes since the switch are limited to appended headers and growing coverage.

```sh
pnpm ponder:cache rollback --database "$DB" --schema "$APP_SCHEMA" --writers-paused
```

The transaction transfers new headers, merges their coverage into the original block ranges, retains log progress and restores the original table. Restart services and check heads and readers again. Historical refills, reorgs affecting retained headers, missing data or a release change can invalidate this rollback. On refusal keep both tables, preserve the current database and investigate using the verified backup. Never force a swap by editing checkpoints.

**Release.** After successful verification and acceptance, this separate command repeats the checks and **permanently drops the original table** and its verification data. This is the point at which storage is returned. WAL files may remain allocated for reuse. Check free space and service health again.

```sh
pnpm ponder:cache release --database "$DB" --schema "$APP_SCHEMA" \
  --read-schema "$READ_SCHEMA" --release-verified
```

## Tests

Run `pnpm test:ponder:postgres` with the existing isolated local `PONDER_DEPENDENCY_TEST_DATABASE_URL` fixture. It resets the disposable Ponder schemas, clones that test database for cache tests and removes the clone on completion. Its role needs permission to create the disposable database. Do not run these tests against an application database.
