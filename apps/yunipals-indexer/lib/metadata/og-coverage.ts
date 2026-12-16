import type { Pool } from "pg";
import {
  collections,
  ZERO_ADDRESS,
  type CollectionSlug
} from "../constants.js";
import { safeErrorMessage } from "../safe-error.js";
import { sqlIdentifier } from "../offchain/sql.js";
import {
  baseMetadataEventsRelation,
  baseMetadataScanRelation,
  nativeBaseMetadataReads
} from "./base-mode.js";
import { boundedRead } from "./bounded-read.js";
import type { chainReadiness } from "./chain-readiness.js";
import { rendererVersion } from "./render/snapshot.js";
import { publicationAvailableSql } from "./publication.js";

// Last observed OG mint and total zero-address transfers, including burned
// tokens. These are replay checks, never end blocks for the event indexer.
export const ogHistory = {
  ethereum: { lastMint: 21_640_142, mints: 36_686, missing: 5 },
  base: { lastMint: 27_898_793, mints: 440_194, missing: 0 },
  polygon: { lastMint: 65_887_107, mints: 15_970, missing: 0 },
  bnb: { lastMint: 47_224_183, mints: 580_093, missing: 70 }
} as const;

type Coverage = {
  mints: number;
  lastMint: number | null;
  published: number;
  missing: number;
};

export function covered(collection: CollectionSlug, result: Coverage) {
  const expected = ogHistory[collection];
  return (
    result.mints === expected.mints &&
    result.lastMint === expected.lastMint &&
    result.missing <= expected.missing &&
    result.published + result.missing === expected.mints
  );
}

export async function inspectOgCoverage(
  pool: Pool,
  readSchema: string,
  release: string,
  collection: CollectionSlug
) {
  const schema = sqlIdentifier(readSchema);
  return boundedRead(pool, "30s", async (client) => {
    // Keep this a bounded bulk join. The logical ownership views apply the
    // registered source boundary but have poor per-collection row estimates.
    await client.query("SET LOCAL jit=off");
    await client.query(
      "SET LOCAL enable_nestloop=off; SET LOCAL enable_mergejoin=off; SET LOCAL enable_incremental_sort=off; SET LOCAL work_mem='32MB'"
    );
    const base = collection === "base";
    const result = await client.query<Coverage>(
      `WITH mints AS MATERIALIZED (
        SELECT token_id, lifecycle, transaction_hash, log_index, block_number
        FROM ${schema}.transfer_event WHERE collection=$1 AND "from"=$3
      ), anchors AS MATERIALIZED (
        SELECT e.* FROM mints e
        JOIN ${schema}.token_lifecycle l ON l.collection=$1 AND l.token_id=e.token_id AND l.lifecycle=e.lifecycle
          AND l.mint_transaction_hash=e.transaction_hash AND l.mint_block=e.block_number
      ), publications AS MATERIALIZED (
        SELECT token_id,lifecycle,mint_transaction_hash,mint_log_index,asset_key,chain_event_key,chain_event_block_hash
        FROM (SELECT p.*,d.document,d.content_hash FROM metadata.token_publication p
          JOIN metadata.token_metadata d USING(collection,token_id,lifecycle)
          WHERE p.collection=$1 AND p.release_id=$2 AND p.renderer_version=$4) doc
        WHERE ${publicationAvailableSql("doc", "archive")}
      ), checked AS (
        SELECT count(*)::int AS published FROM anchors e
        JOIN publications p ON p.token_id=e.token_id::numeric AND p.lifecycle=e.lifecycle
          AND p.mint_transaction_hash=e.transaction_hash AND p.mint_log_index=e.log_index
        JOIN metadata_source.lifecycle_binding b ON b.release_id=$2 AND b.chain_id=$5 AND b.contract_address=$6
          AND b.token_id=e.token_id AND b.mint_transaction_hash=e.transaction_hash
          AND b.mint_log_index=e.log_index AND b.asset_key=p.asset_key
        ${
          base
            ? `JOIN (SELECT DISTINCT ON (event.token_id) event.token_id,event.transaction_hash,event.log_index,event.block_hash
          FROM ${baseMetadataEventsRelation()} event JOIN ${baseMetadataScanRelation()} scan
          ON scan.name='base_metadata_v1' AND scan.chain_id=event.chain_id AND scan.contract_address=event.contract_address
          WHERE event.block_number<scan.next_block
          ORDER BY event.token_id,event.block_number DESC,event.transaction_index DESC,event.log_index DESC) latest
          ON latest.token_id=e.token_id AND p.chain_event_key=latest.transaction_hash||':'||latest.log_index::text
          ${nativeBaseMetadataReads() ? "AND p.chain_event_block_hash=latest.block_hash" : ""}`
            : ""
        }
      )
      SELECT count(*)::int AS mints, max(block_number)::int AS "lastMint",
        (SELECT published FROM checked) AS published,
        (SELECT count(*)::int FROM anchors a JOIN metadata.token_publication p
          ON p.collection=$1 AND p.token_id=a.token_id::numeric AND p.lifecycle=a.lifecycle
          AND p.release_id=$2 AND p.renderer_version=$4 AND p.source_kind='archive'
          AND p.mint_transaction_hash=a.transaction_hash AND p.mint_log_index=a.log_index
          WHERE p.publication_status='unavailable' AND p.publication_error='source_missing' AND p.asset_key IS NULL) AS missing
      FROM mints`,
      [
        collection,
        release,
        ZERO_ADDRESS,
        rendererVersion,
        String(collections[collection].chainId),
        collections[collection].address
      ]
    );
    return result.rows[0];
  });
}

export const OG_AUDIT_INTERVAL_MS = 24 * 60 * 60 * 1000;
const BACKFILL_RECHECK_MS = 15 * 60 * 1000;

// Cache only within this worker. Restarts, archive switches and recovery
// checkpoints always require new evidence before discovery can be skipped.
export function createOgScanPolicy(
  inspect: (collection: CollectionSlug, release: string) => Promise<Coverage>
) {
  const checks = new Map<
    CollectionSlug,
    {
      release: string;
      verified: number;
      scan: boolean;
      expires: number;
    }
  >();
  return async (
    collection: CollectionSlug,
    release: string,
    readiness: Awaited<ReturnType<typeof chainReadiness>>
  ) => {
    const row = readiness.collections.find((r) => r.collection === collection);
    const checkpoint = readiness.source
      ? readiness.source.collections.find((r) => r.collection === collection)
          ?.block_number
      : row?.checkpoint_block;
    const verified =
      row?.verified_at == null ? NaN : new Date(row.verified_at).getTime();
    if (
      !readiness.ready ||
      !Number.isFinite(verified) ||
      !(Number(checkpoint) >= ogHistory[collection].lastMint)
    ) {
      checks.delete(collection);
      return true;
    }
    const previous = checks.get(collection);
    if (
      previous?.release === release &&
      previous.verified === verified &&
      Date.now() < previous.expires
    )
      return previous.scan;
    let scan = true;
    try {
      const result = await inspect(collection, release);
      scan = !covered(collection, result);
      console.info(
        "OG metadata coverage",
        JSON.stringify({
          collection,
          ...result,
          mode: scan ? "backfill" : "daily"
        })
      );
    } catch (error) {
      console.error(
        "OG coverage check deferred",
        collection,
        safeErrorMessage(error)
      );
    }
    checks.set(collection, {
      release,
      verified,
      scan,
      expires: Date.now() + (scan ? BACKFILL_RECHECK_MS : OG_AUDIT_INTERVAL_MS)
    });
    return scan;
  };
}
