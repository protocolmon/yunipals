# Large-wallet collection reads

The collector endpoint can reuse the existing validated metadata read cache when
`YUNIPALS_READ_CACHE=1` and generation projections are configured. Enable this
setting on the collector API process as well as the main API. Keep the existing
read-cache worker running; no ownership replay or leaderboard rebuild is needed.

The collector's restricted database role needs SELECT on the same cache and proof
relations as the main API, including `metadata_projection.read_epoch`,
`read_guard`, `read_set`, `read_member`, `read_preparation`, and (for unified
ownership) `yunipals_indexer_control.chain_anchor`. Retain its existing canonical
ownership, publication and projection read grants. Grant only missing read
permissions through the operator's release tooling; cache writes and ownership
of these tables are not required. Verify the effective process environment and
role permissions before accepting a rollout. Installing the code alone without
enabling the collector's cache does not activate the optimized path.

Each request selects the active generation in its read transaction. Cached
rarity and trait proofs retain the existing revision, publication, lifecycle,
Base-event and ownership checks. Invalid caches fall back to correlated canonical
validation. Current owners, burns and hidden-token anchors are still read live;
only the bounded page receives full metadata enrichment. Each database statement
has a three-second deadline, allowing large filtered wallets some headroom while
keeping failures bounded.

Verify first/next/previous pages, both rarity directions, exact token searches,
trait and rarity filters, and hidden holdings against representative large and
small wallets. The PostgreSQL rarity suite also compares cached collector pages
with canonical reads across cache-invalidating changes:

```sh
pnpm --filter @protopals/yunipals-indexer test:rarity:postgres
```

Use the disposable database required by that suite. Do not run its fixture setup
against an application database.

The website displays result counts only after a successful collection read.
Loading and errors do not imply an empty wallet. Leaderboard freshness comes from
the published snapshot timestamp; Refresh checks for a newer published snapshot
and does not promise a fixed recalculation interval. Scoring and ranking rules are
unchanged.
