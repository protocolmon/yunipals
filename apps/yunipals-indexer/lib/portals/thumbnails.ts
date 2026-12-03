import { publishedSlabSchema } from "./publication.js";
import type { PortalAssets } from "./assets.js";
import type { PortalStore } from "./store.js";

/** Backfill previews from already published slabs, without chain reads or AI.
 * Compare-and-set keeps a concurrent replacement/reorg from attaching a preview
 * to another publication. The original slab and grade are never changed. */
export async function backfillPortalThumbnails(runtime: {
  store: PortalStore;
  assets: PortalAssets;
}) {
  const { store, assets } = runtime;
  let after = "0";
  let updated = 0;
  while (true) {
    const { rows } = await store.db.query<{ request: string; slab: unknown }>(
      `SELECT request_id::text AS request,result->'slab' AS slab
       FROM portal_v1_publication WHERE deployment=$1 AND request_id>$2::numeric
       AND result->'slab' IS NOT NULL AND result->'slab'->'thumbnail' IS NULL
       ORDER BY request_id LIMIT 100`,
      [store.deployment, after]
    );
    if (!rows.length) return { updated };
    for (const row of rows) {
      after = row.request;
      const slab = publishedSlabSchema.parse(row.slab);
      const thumbnail = await assets.putThumbnail(slab.hash.slice(2));
      const result = await store.db.query(
        `UPDATE portal_v1_publication SET
          result=jsonb_set(result,'{slab,thumbnail}',$4::jsonb),
          artifact_hashes=ARRAY(SELECT DISTINCT unnest(artifact_hashes || ARRAY[$5]::text[]))
         WHERE deployment=$1 AND request_id=$2 AND result->'slab'->>'hash'=$3
           AND result->'slab'->'thumbnail' IS NULL RETURNING request_id`,
        [
          store.deployment,
          row.request,
          slab.hash,
          JSON.stringify(thumbnail),
          thumbnail.hash.slice(2)
        ]
      );
      updated += result.rows.length;
    }
  }
}
