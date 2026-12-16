import type { Pool } from "pg";
import type { CollectionSlug } from "../constants.js";
import { sqlIdentifier } from "../offchain/sql.js";
import { ArchiveReader } from "./source/read.js";
import { metadataLookupId } from "./source/bindings.js";
import { selectedRelease } from "./resolve.js";
import type { UriResolver } from "./publish.js";
import { metadataError } from "./publication.js";
import { chainReadiness } from "./chain-readiness.js";
import { boundedRead } from "./bounded-read.js";

/** URI observations are evidence, never instructions to fetch metadata over HTTP. */
export async function auditArchiveUris(
  pool: Pool,
  readSchema: string,
  resolveUri: UriResolver,
  limit = 128,
  collection?: CollectionSlug
) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 512)
    throw new Error("Invalid URI audit limit");
  const release = await selectedRelease(pool),
    schema = sqlIdentifier(readSchema);
  // Walk eligible rows oldest-first. Keep token reads scoped to a single key
  // so a small sample does not materialize the whole live ownership view.
  const rows = await boundedRead(
    pool,
    "20s",
    async (client) =>
      (
        await client.query(
          `SELECT m.collection,m.token_id::text,m.lifecycle,p.asset_key
    FROM (
      SELECT collection,token_id,lifecycle,uri_checked_at FROM metadata.token_metadata
      WHERE ($3::text IS NULL OR collection=$3)
        AND (uri_checked_at IS NULL OR uri_checked_at<now()-interval '7 days')
      ORDER BY uri_checked_at NULLS FIRST,collection,token_id OFFSET 0
    ) m
    JOIN LATERAL(SELECT asset_key FROM metadata.token_publication
      WHERE collection=m.collection AND token_id=m.token_id AND lifecycle=m.lifecycle
        AND release_id=$1 AND asset_key IS NOT NULL OFFSET 0) p ON true
    JOIN LATERAL(SELECT 1 FROM ${schema}.token
      WHERE collection=m.collection AND token_id=m.token_id::text AND lifecycle=m.lifecycle AND NOT burned OFFSET 0) t ON true
    WHERE NOT EXISTS(SELECT 1 FROM metadata.chain_readiness recovery WHERE recovery.collection=m.collection AND recovery.state<>'ready')
    ORDER BY m.uri_checked_at NULLS FIRST,m.collection,m.token_id LIMIT $2`,
          [release, limit, collection ?? null]
        )
      ).rows
  );
  async function audit(row: (typeof rows)[number]) {
    let uri: string;
    try {
      uri = await resolveUri(row.collection, row.token_id);
    } catch {
      return;
    }
    let verified = false;
    let lookupId: string | undefined;
    try {
      lookupId = metadataLookupId(uri);
    } catch {
      /* An unsupported URI requires reconciliation, never HTTP retrieval. */
    }
    if (lookupId)
      try {
        verified =
          (await new ArchiveReader(pool, release).lookup(lookupId)).assetKey ===
          row.asset_key;
      } catch (error) {
        if (metadataError(error).status === "retry") throw error;
      }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT pg_advisory_xact_lock_shared(hashtext('metadata:chain-recovery'))"
      );
      if (!(await chainReadiness(client, [row.collection])).ready) {
        await client.query("ROLLBACK");
        return;
      }
      if (
        !(
          await client.query(
            "SELECT 1 FROM metadata_source.archive_release WHERE release_id=$1 AND state='active' FOR SHARE",
            [release]
          )
        ).rowCount
      ) {
        await client.query("ROLLBACK");
        return;
      }
      if (verified) {
        await client.query(
          `UPDATE metadata.publication_job SET status='pending',reason=NULL,next_attempt_at=now(),updated_at=now()
          WHERE collection=$1 AND token_id=$2 AND lifecycle=$3 AND release_id=$4 AND reason='token_uri_changed'`,
          [row.collection, row.token_id, row.lifecycle, release]
        );
        await client.query(
          `UPDATE metadata.token_metadata SET token_uri=$4,uri_provenance='current_token_uri_call',uri_checked_at=now(),audit_status='onchain_resolved'
          WHERE collection=$1 AND token_id=$2 AND lifecycle=$3`,
          [row.collection, row.token_id, row.lifecycle, uri]
        );
      } else {
        // Fence already claimed jobs before invalidating the visible projection.
        await client.query(
          `UPDATE metadata.publication_job SET status='reconciliation_required',reason='token_uri_changed',lease_token=NULL,lease_until=NULL,updated_at=now()
          WHERE collection=$1 AND token_id=$2 AND lifecycle=$3 AND release_id=$4`,
          [row.collection, row.token_id, row.lifecycle, release]
        );
        await client.query(
          `UPDATE metadata.token_publication SET publication_status='reconciliation_required',publication_error='token_uri_changed'
          WHERE collection=$1 AND token_id=$2 AND lifecycle=$3 AND release_id=$4`,
          [row.collection, row.token_id, row.lifecycle, release]
        );
        await client.query(
          `UPDATE metadata.token_metadata SET attributes='[]',document=NULL,name=NULL,description=NULL,image=NULL,animation_url=NULL,
          content_hash=NULL,uri_checked_at=now(),audit_status='uri_reconciliation_required' WHERE collection=$1 AND token_id=$2 AND lifecycle=$3`,
          [row.collection, row.token_id, row.lifecycle]
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  for (let offset = 0; offset < rows.length; offset += 8) {
    const results = await Promise.allSettled(
      rows.slice(offset, offset + 8).map(audit)
    );
    const failed = results.find((result) => result.status === "rejected");
    if (failed?.status === "rejected") throw failed.reason;
  }
  return rows.length;
}

// A stalled provider must not retain an audit batch or publication lease.
// Only the read races the timer. Late RPC responses cannot trigger writes.
export function boundedUriResolver(
  resolve: UriResolver,
  timeoutMs = 35_000
): UriResolver {
  return async (collection, tokenId) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error("token_uri_timeout")),
        timeoutMs
      );
    });
    try {
      return await Promise.race([resolve(collection, tokenId), timeout]);
    } finally {
      clearTimeout(timer);
    }
  };
}
