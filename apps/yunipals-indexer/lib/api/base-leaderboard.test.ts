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
    DISCARD TEMP;
  `);
}, 30_000);
afterAll(() => db.close());

describe("Base Score v3.1", () => {
  it("publishes v3.1 only for Base and keeps mixed scopes and OG on v1", async () => {
    const result = await db.query(
      `SELECT scope, score_version FROM leaderboard.wallet_stats
       WHERE score_version <> CASE WHEN scope='base' THEN 'base-score-v3.1' ELSE 'collector-score-v1' END
          OR (scope<>'base' AND collector_score <> round(1000*ln(1+total_rarity) +
            50*monster_count + 500*unique_types + 750*special_count + 250*glitter_count, 4))`
    );
    expect(result.rows).toEqual([]);
    const definitions = await (
      await app.request("/v1/leaderboards?chain=base")
    ).json();
    expect(definitions.collectorScore).toEqual({
      version: "base-score-v3.1",
      formula:
        "25*sqrt(variantRarity + 0.05*completedSetRarity) + 50*sqrt(variants) + 500*uniqueTypes + 750*sqrt(specialVariants) + 250*sqrt(glitterVariants) + 25*completedSlots + min(10000, fusionBonus)"
    });
    const og = await (
      await app.request("/v1/leaderboards/collector-score?category=og")
    ).json();
    expect(og.scoreVersion).toBe("collector-score-v1");
    expect(og.items).toMatchObject([{ owner: rare, monsterCount: 1 }]);
  });

  it("uses capped rarity, keeps unscored holdings and pages through a tie", async () => {
    const page = await (await app.request(board + "&limit=1")).json();
    expect(page.scoreVersion).toBe("base-score-v3.1");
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
      { owner: bulk, rank: 2, score: "575.0000" }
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

  it("uses every active copy for scarcity but only the best copy per wallet for rarity", async () => {
    const tokenRelation = `(SELECT 'base' AS collection, id::text AS token_id, 1 AS lifecycle,
      id=4 AS burned, CASE WHEN id=3 THEN '${rare}' ELSE '${bulk}' END AS owner
      FROM generate_series(1,4) id)`;
    const metadataRelation = `(SELECT collection, token_id::numeric, lifecycle,
      jsonb_build_object('rarityCapped', CASE WHEN token_id='1' THEN 1 ELSE 100 END) AS document,
      '[{"trait_type":"Type","value":"Rainbow Unisheep"},
        {"trait_type":"Color","value":"Dark Rainbow"},
        {"trait_type":"Glitter","value":"Rainbow Glitter"},
        {"trait_type":"Horn","value":"Silver Edge"}]'::jsonb AS attributes
      FROM ${tokenRelation} tokens)`;
    await db.exec("BEGIN");
    try {
      await populatePrivateWalletStats(
        db as unknown as PoolClient,
        { tokenRelation, metadataRelation } as ProjectionInputSnapshot,
        new Date("2026-01-01T00:00:00Z")
      );
      const result = await db.query(
        "SELECT monster_count,total_rarity::text,collector_score::text FROM next_wallet_stats WHERE scope='base' ORDER BY owner"
      );
      // 50 size + 500 type + 250 glitter + 25 * sqrt(100 * 2 * (1 + 1 / sqrt(3))).
      expect(result.rows).toEqual([
        { monster_count: 2, total_rarity: "101", collector_score: "1244.0369" },
        { monster_count: 1, total_rarity: "100", collector_score: "1244.0369" }
      ]);
    } finally {
      await db.exec("ROLLBACK");
    }
  });

  it("uses the published version for ranks, embedded scores and cursors during cutover", async () => {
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
      scoreVersion: "base-score-v3.1"
    });
    expect(refreshed[2].items[0]).toMatchObject({
      owner: bulk,
      score: "400",
      collectorScore: "575.0000"
    });
    let oldCursor: string;
    let v3Cursor: string;
    await db.exec("BEGIN");
    try {
      await db.exec(`UPDATE leaderboard.wallet_stats SET score_version='base-score-v3',
        collector_score=CASE WHEN owner='${bulk}' THEN 3000.0000 ELSE collector_score END WHERE scope='base'`);
      const v3 = await read();
      expect(v3[0].scoreVersion).toBe("base-score-v3");
      expect(v3[1].scoreVersion).toBe("base-score-v3");
      expect(v3[2].items[0].collectorScore).toBe("3000.0000");
      const v3Info = await (
        await app.request("/v1/leaderboards?chain=base")
      ).json();
      expect(v3Info.collectorScore.formula).toContain("bestFusionBonus");
      v3Cursor = (await (await app.request(board + "&limit=1")).json())
        .nextCursor;
      expect((await app.request(board + "&cursor=" + v3Cursor)).status).toBe(
        200
      );
      await db.exec(`UPDATE leaderboard.wallet_stats SET score_version='base-score-v2',
        collector_score=CASE WHEN owner='${bulk}' THEN 2000.0000 ELSE collector_score END WHERE scope='base'`);
      const previous = await read();
      expect(previous[0].scoreVersion).toBe("base-score-v2");
      expect(previous[1].scoreVersion).toBe("base-score-v2");
      expect(previous[2].items[0].collectorScore).toBe("2000.0000");
      const definitions = await (
        await app.request("/v1/leaderboards?chain=base")
      ).json();
      expect(definitions.collectorScore.version).toBe("base-score-v2");
      const page = await (await app.request(board + "&limit=1")).json();
      oldCursor = page.nextCursor;
      await db.exec(`UPDATE leaderboard.wallet_stats SET score_version='collector-score-v1',
        collector_score=monster_count*50 WHERE scope='base'`);
      expect(await read()).toEqual(previous);
    } finally {
      await db.exec("ROLLBACK");
    }
    expect((await app.request(board + "&cursor=" + v3Cursor)).status).toBe(400);
    expect((await app.request(board + "&cursor=" + oldCursor)).status).toBe(
      400
    );
  });
});
