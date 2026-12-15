import { PGlite } from "@electric-sql/pglite";
import type { PoolClient } from "pg";
import { afterAll, beforeEach, expect, it } from "vitest";

import { ensurePerformanceIndexes } from "./api-indexes.js";

const db = new PGlite();
const client = db as unknown as PoolClient;

beforeEach(async () => {
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS metadata;
    DROP TABLE IF EXISTS metadata.token_search;
    CREATE TABLE metadata.token_search (
      collection text, token_id bigint, lifecycle integer, rarity_points numeric,
      rarity_points_capped numeric, metadata_available boolean
    );
  `);
}, 20000);

afterAll(() => db.close());

it("reuses renamed indexes after repeated legacy table replacements", async () => {
  await ensurePerformanceIndexes(client, "offline");
  for (let i = 0; i < 2; i++) {
    await db.exec(`
      CREATE TABLE metadata.token_search_build (LIKE metadata.token_search INCLUDING ALL);
      DROP TABLE metadata.token_search;
      ALTER TABLE metadata.token_search_build RENAME TO token_search;
    `);
    await ensurePerformanceIndexes(client, "concurrent");
    const result = await db.query(`
      SELECT count(*)::int AS copies FROM pg_index
      WHERE indrelid='metadata.token_search'::regclass
    `);
    expect(result.rows).toEqual([{ copies: 8 }]);
  }
});

it("rejects a name collision with the wrong sort order or predicate", async () => {
  await db.exec(`
    CREATE INDEX token_search_available_rarity_desc_idx
    ON metadata.token_search (rarity_points DESC, token_id, collection, lifecycle)
    WHERE NOT metadata_available;
  `);
  await expect(ensurePerformanceIndexes(client, "offline")).rejects.toThrow(
    "Missing valid rarity index for token_search_available_rarity_desc_idx"
  );
});
