# Competition read model

The competition list and detail endpoints read PostgreSQL only. They never call
an RPC provider, validate artwork onchain, or hydrate metadata during an HTTP
request. The existing API runtime still validates its chain connections at startup;
spell submission and settlement keep their live transaction checks.

`portal-competition-index` reads the chain and maintains one application
read-model table using the existing worker database role. It uses the shared indexer's confirmed cursor,
competition entries, batches, scores, and payouts. It derives rankings with the
contract's earlier-entry tie break and the 50/30/20 prize split. Configuration and
theme text that the events do not contain are hydrated at the same indexed block
in the background. Published slab references retain the existing provenance
checks before being included in the persisted result.

The entries endpoint, `GET /v1/portals/competitions/:id/entries`, returns the
same coherent snapshot for one competition, including every submitted entry.
Graded entries are ranked by score and submission order; pending entries follow
with null scores and ranks. Published artwork is included for entries beyond the
podium. List and summary endpoints omit this array to keep their responses small.
The consumer automatically refreshes older snapshots that lack the entries array,
without a schema migration or replay. Until that refresh completes, the entries
endpoint returns 503 while the existing standings remain available. Deploy the
updated consumer and API before the frontend entries link.

The consumer checks for indexed event/publication changes every five seconds.
Unchanged passes do not use RPC. It also refreshes contract metadata once a minute
and on startup. RPC uses the usual free-first budget gateway, with the background
route and existing limits. No AI provider or signing key is needed.

A complete snapshot is written atomically, carrying its source generation,
block number and hash, plus an event witness. Shared reads persist and verify
the source observation's covering block witness
against the indexer's canonical block table, even when a reorg changes only blocks
without competition events. The confirmed boundary itself need not have a row
in the sparse block table. Legacy reads use the ledger's replay generation.
Source unavailability and replaced snapshots fail closed. While a new indexed
update is being processed, readers may retain the prior coherent snapshot for up
to 30 seconds after the consumer's last successful check; they never combine new
standings with an old header. The API reports the snapshot's actual `asOfBlock`
and `asOfBlockHash`. It does not silently fall back to RPC on a missing table or
snapshot. Unchanged canonical data remains readable during RPC outages.

The same consumer also maintains the [active portal display](portal-status-read-model.md).
Its additive table must be migrated and populated before deploying the database-only
portal status endpoint.

## Release order

1. Run the existing `portals:migrate` command with the normal migration role.
   This adds `portal_v7_competition_read` to the application database and includes
   it in the existing worker-write/API-read grants. No shared Ponder schema,
   manifest, source identity, or historical indexing changes are required.
2. Start the new consumer with the portal worker's database/read-source settings,
   `PORTALS_COMPETITION_INDEX_ENABLED=true`, and the background RPC gateway.
   `pnpm --filter @protopals/yunipals-indexer portals:competitions --once` populates
   and verifies the initial snapshot. Run without `--once` as a supervised service.
   It must run independently of the AI grading worker so long AI jobs cannot
   delay competition updates.
3. Package using `build-application-worker.mjs --worker portal-competition-index
--outdir <fresh-directory>`. Deploy this consumer and the API together, after
   the initial snapshot succeeds. Verify list/detail responses, pagination,
   readiness, and effective gateway routing. Inspect the snapshot timestamp and
   the consumer's retry logs when updates stall.
4. A rollback may restore the previous API and stop the consumer. Leave the new
   table in place; no database reset or source replay is needed.

The read model is rebuildable from existing confirmed indexed history and
publication records. Its refreshes neither submit transactions nor change grades,
prizes, ownership, or the grading queue. Operator-specific commands and evidence
belong in the private operations repository.
