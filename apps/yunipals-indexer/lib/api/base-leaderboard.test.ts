import { PGlite } from "@electric-sql/pglite";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { populatePrivateWalletStats } from "../leaderboard/refresh.js";
import type { ProjectionInputSnapshot } from "../metadata/projection-snapshot.js";
import { migrations } from "../offchain/migrations.js";
import { app } from "./server.js";

const db = new PGlite();
vi.mock("../offchain/db.js", () => ({
  pool: {},
  apiPool: {
    query: (sql: string, values: unknown[]) => db.query(sql, values)
  }
}));

const bulk = `0x${"a".repeat(40)}`;
const rare = `0x${"b".repeat(40)}`;
const tied = `0x${"c".repeat(40)}`;
const board = "/v1/leaderboards/collector-score?chain=base";
const owner = `/v1/owners/${rare}/leaderboard?chain=base`;

beforeAll(async () => {
  for (const migration of migrations) await db.exec(migration);
  await db.exec(`
    INSERT INTO metadata.ens_identity(address, name, verified, chain_id, expires_at)
      VALUES ('${rare}', 'rare.eth', true, 1, now() + interval '1 day');
    BEGIN;
  `);
  const tokenRelation = `(SELECT
    CASE WHEN id=404 THEN 'ethereum' ELSE 'base' END AS collection,
    id::text AS token_id, 1 AS lifecycle, id=403 AS burned,
    CASE WHEN id<=400 THEN '${bulk}' WHEN id<=404 THEN '${rare}' ELSE '${tied}' END AS owner
    FROM generate_series(1,406) id)`;
  // Both rare wallets have a capped special and an egg without rarity.
  const metadataRelation = `(SELECT collection, token_id::numeric, lifecycle,
        CASE WHEN token_id IN ('402','406') THEN '{}'::jsonb
          ELSE jsonb_build_object('rarity',99999,'rarityCapped',
            CASE WHEN token_id IN ('401','405') THEN 10000 ELSE 1 END) END AS document,
        CASE WHEN token_id IN ('401','405') THEN '[{"trait_type":"Type","value":"A"},
          {"trait_type":"Special","value":"Yes"},{"trait_type":"Glitter","value":"Rainbow"}]'::jsonb
          ELSE '[{"trait_type":"Type","value":"B"}]'::jsonb END AS attributes
      FROM ${tokenRelation} tokens)`;
  await populatePrivateWalletStats(
    db as unknown as PoolClient,
    { tokenRelation, metadataRelation } as ProjectionInputSnapshot,
    new Date("2026-01-01T00:00:00Z")
  );
  await db.exec(`
    INSERT INTO leaderboard.wallet_stats SELECT * FROM next_wallet_stats;
    COMMIT;
  `);
}, 30_000);
afterAll(() => db.close());

describe("Base Score v2", () => {
  it("publishes v2 only for Base and keeps mixed scopes and OG on v1", async () => {
    const result = await db.query(
      `SELECT scope, score_version FROM leaderboard.wallet_stats
       WHERE score_version <> CASE WHEN scope='base' THEN 'base-score-v2' ELSE 'collector-score-v1' END
          OR (scope<>'base' AND collector_score <> round(1000*ln(1+total_rarity) +
            50*monster_count + 500*unique_types + 750*special_count + 250*glitter_count, 4))`
    );
    expect(result.rows).toEqual([]);
    const definitions = await (
      await app.request("/v1/leaderboards?chain=base")
    ).json();
    expect(definitions.collectorScore).toEqual({
      version: "base-score-v2",
      formula:
        "25*sqrt(totalRarity) + 50*sqrt(monsterCount) + 500*uniqueTypes + 750*sqrt(specialCount) + 250*sqrt(glitterCount)"
    });
    const og = await (
      await app.request("/v1/leaderboards/collector-score?category=og")
    ).json();
    expect(og.scoreVersion).toBe("collector-score-v1");
    expect(og.items).toMatchObject([{ owner: rare, monsterCount: 1 }]);
  });

  it("uses capped rarity, keeps unscored holdings and pages through a tie", async () => {
    const page = await (await app.request(board + "&limit=1")).json();
    expect(page.scoreVersion).toBe("base-score-v2");
    expect(page.items).toMatchObject([
      {
        owner: rare,
        rank: 1,
        score: "4570.7107",
        collectorScore: "4570.7107",
        monsterCount: 2,
        uniqueTypes: 2,
        totalRarity: "10000",
        ensName: "rare.eth"
      }
    ]);
    const next = await (
      await app.request(board + "&cursor=" + page.nextCursor)
    ).json();
    expect(next.items).toMatchObject([
      { owner: tied, rank: 1, score: "4570.7107" },
      { owner: bulk, rank: 2, score: "2000.0000" }
    ]);
    const stale = Buffer.from(
      JSON.stringify({
        owner: rare,
        scope: "base",
        score: "9999",
        monsterCount: 2
      })
    ).toString("base64url");
    expect((await app.request(board + "&cursor=" + stale)).status).toBe(400);
  });

  it("serves identical ranks and embedded scores before and after the first refresh", async () => {
    const paths = [board, owner, "/v1/leaderboards/monster-count?chain=base"];
    const read = async () => {
      const results = [];
      for (const path of paths)
        results.push(await (await app.request(path)).json());
      return results;
    };
    const refreshed = await read();
    expect(refreshed[1]).toMatchObject({
      collectorScore: "4570.7107",
      collectorScoreRank: 1,
      scoreVersion: "base-score-v2"
    });
    expect(refreshed[2].items[0]).toMatchObject({
      owner: bulk,
      score: "400",
      collectorScore: "2000.0000"
    });
    await db.exec("BEGIN");
    try {
      await db.exec(`UPDATE leaderboard.wallet_stats SET score_version='collector-score-v1',
        collector_score=monster_count*50 WHERE scope='base'`);
      expect(await read()).toEqual(refreshed);
    } finally {
      await db.exec("ROLLBACK");
    }
  });
});
