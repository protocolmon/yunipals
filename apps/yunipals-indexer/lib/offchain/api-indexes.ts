import type { PoolClient } from "pg";

// Use PostgreSQL's canonical key spelling (ASC NULLS LAST is the default).
const rarityIndexes = [
  [
    "collection_rarity_desc",
    "collection, rarity_points DESC NULLS LAST, token_id, lifecycle"
  ],
  ["collection_rarity_asc", "collection, rarity_points, token_id, lifecycle"],
  [
    "rarity_desc",
    "rarity_points DESC NULLS LAST, token_id, collection, lifecycle"
  ],
  ["rarity_asc", "rarity_points, token_id, collection, lifecycle"],
  [
    "collection_capped_rarity_desc",
    "collection, rarity_points_capped DESC NULLS LAST, token_id, lifecycle"
  ],
  [
    "collection_capped_rarity_asc",
    "collection, rarity_points_capped, token_id, lifecycle"
  ],
  [
    "capped_rarity_desc",
    "rarity_points_capped DESC NULLS LAST, token_id, collection, lifecycle"
  ],
  ["capped_rarity_asc", "rarity_points_capped, token_id, collection, lifecycle"]
].map(([suffix, keys]) => ({
  name: `token_search_available_${suffix}_idx`,
  definition: `ON metadata.token_search USING btree (${keys}) WHERE metadata_available`
}));

// LIKE INCLUDING ALL gives copied indexes new names on every legacy refresh.
// Match the actual access method, key order, null ordering and predicate.
async function availableDefinitions(client: PoolClient) {
  const { rows } = await client.query<{ definition: string }>(`
    SELECT substring(pg_get_indexdef(indexrelid) FROM 'ON metadata[.]token_search USING .*$') AS definition
    FROM pg_index
    WHERE indrelid='metadata.token_search'::regclass
      AND indisvalid AND indisready AND indislive`);
  return new Set(rows.map((row) => row.definition));
}

export async function ensurePerformanceIndexes(
  client: PoolClient,
  mode: "concurrent" | "offline"
) {
  const existing = await availableDefinitions(client);
  for (const { name, definition } of rarityIndexes) {
    if (existing.has(definition)) continue;
    const concurrently = mode === "concurrent" ? "CONCURRENTLY " : "";
    await client.query(
      `CREATE INDEX ${concurrently}IF NOT EXISTS ${name} ${definition}`
    );
  }
  // IF NOT EXISTS can also skip an invalid index or a name on a retired table.
  const verified = await availableDefinitions(client);
  for (const { name, definition } of rarityIndexes) {
    if (!verified.has(definition)) {
      throw new Error(`Missing valid rarity index for ${name}`);
    }
  }
  return rarityIndexes.length;
}
