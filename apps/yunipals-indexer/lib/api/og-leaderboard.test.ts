import { PGlite } from "@electric-sql/pglite";
import { Hono } from "hono";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chainSelection } from "./chains.js";
import { registerOgLeaderboardRoutes } from "./og-leaderboard.js";

const evm = `0x${"a".repeat(40)}`;
const baseOnly = `0x${"b".repeat(40)}`;
const solana = "1".repeat(31) + "a";
const solanaOther = "1".repeat(31) + "A";
const db = new PGlite();
function appFor(includeSolana = true) {
  const app = new Hono();
  registerOgLeaderboardRoutes(app, {
    pool: db as unknown as Pick<Pool, "query">,
    relation: "wallet_stats",
    solanaEnabled: () => includeSolana,
    ensJoin: (owner) =>
      `LEFT JOIN ens_identity selected_ens ON selected_ens.address=${owner}`,
    resolveOwner: async (owner) => ({
      owner: owner.toLowerCase(),
      ownerInput: owner,
      ownerName: null,
      resolvedAddresses: { ethereum: owner.toLowerCase() }
    })
  });
  return app;
}
const app = appFor();
const board = (query = "") =>
  app.request(`/v1/leaderboards/collector-score?category=og${query}`);
beforeAll(async () => {
  await db.exec(`CREATE TABLE wallet_stats(scope text,owner text,monster_count int,total_rarity numeric,unique_types int,special_count int,glitter_count int,collector_score numeric,updated_at timestamptz);
    CREATE TABLE ens_identity(address text,name text);
    CREATE SCHEMA solana_indexer;
    CREATE TABLE solana_indexer.wallet_stats (LIKE wallet_stats);
    ALTER TABLE solana_indexer.wallet_stats ADD published_run_id bigint;
    CREATE TABLE solana_indexer.sync_state(singleton boolean,published_run_id bigint);
    CREATE TABLE solana_indexer.scan_run(id bigint,completed_at timestamptz,manifest_checksum text,asset_count int,state text);
    CREATE TABLE solana_indexer.manifest(singleton boolean,checksum text,asset_count int);
    INSERT INTO solana_indexer.manifest VALUES(true,'sample',2);
    INSERT INTO solana_indexer.scan_run VALUES(1,now(),'sample',2,'published');
    INSERT INTO solana_indexer.sync_state VALUES(true,1);`);
  await db.query(
    `INSERT INTO wallet_stats VALUES
    ('ethereum+polygon+bnb',$1,10,200,2,1,1,500,now()),
    ('base',$1,999,99999,20,20,20,99999,now()),
    ('all',$1,1009,100199,22,21,21,100000,now()),
    ('base',$2,888,88888,20,20,20,88888,now())`,
    [evm, baseOnly]
  );
  await db.query("INSERT INTO ens_identity VALUES($1,'alice.eth')", [evm]);
  await db.query(
    `INSERT INTO solana_indexer.wallet_stats VALUES
    ('solana',$1,11,220,3,1,1,500,now(),1),
    ('solana',$2,5,100,2,0,0,300,now(),1)`,
    [solana, solanaOther]
  );
});
afterAll(() => db.close());

describe("OG category leaderboard", () => {
  it("ranks EVM OG and Solana together without Base, preserving case, ties and ENS", async () => {
    const response = await board();
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(
      result.items.map((row: { owner: string; rank: number }) => [
        row.owner,
        row.rank
      ])
    ).toEqual([
      [solana, 1],
      [evm, 1],
      [solanaOther, 2]
    ]);
    expect(result.items[1]).toMatchObject({
      score: "500",
      monsterCount: 10,
      walletNetwork: "evm",
      ensName: "alice.eth"
    });
    expect(result.items[0].walletNetwork).toBe("solana");
    const definitions = await (
      await app.request("/v1/leaderboards?category=og")
    ).json();
    expect(definitions.wallets).toBe(3);
    expect(definitions.chains).toEqual([
      "ethereum",
      "polygon",
      "bnb",
      "solana"
    ]);
  });
  it("paginates through both address formats and rejects another metric's cursor", async () => {
    const one = await (await board("&limit=1")).json();
    const two = await (await board(`&limit=1&cursor=${one.nextCursor}`)).json();
    const three = await (
      await board(`&limit=1&cursor=${two.nextCursor}`)
    ).json();
    expect([
      one.items[0].owner,
      two.items[0].owner,
      three.items[0].owner
    ]).toEqual([solana, evm, solanaOther]);
    expect(three.nextCursor).toBeNull();
    expect(
      (
        await app.request(
          `/v1/leaderboards/monster-count?category=og&cursor=${one.nextCursor}`
        )
      ).status
    ).toBe(400);
    expect((await board("&cursor=bad")).status).toBe(400);
    expect((await board("&chain=base")).status).toBe(400);
  });
  it("computes personal ranks against the full OG population", async () => {
    for (const [owner, rank] of [
      [evm, 1],
      [solanaOther, 2]
    ] as const) {
      const response = await app.request(
        `/v1/owners/${owner}/leaderboard?category=og`
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        owner,
        collectorScoreRank: rank
      });
    }
    expect(
      (await app.request(`/v1/owners/${baseOnly}/leaderboard?category=og`))
        .status
    ).toBe(404);
    const evmStats = await (
      await app.request(`/v1/owners/${evm}/leaderboard?category=og`)
    ).json();
    expect(evmStats.monsterCountRank).toBe(2);
  });
  it("invalidates pagination when either source publishes a new snapshot", async () => {
    const first = await (await board("&limit=1")).json();
    await db.exec(
      "UPDATE wallet_stats SET updated_at=updated_at+interval '1 second' WHERE scope='ethereum+polygon+bnb'"
    );
    expect((await board(`&cursor=${first.nextCursor}`)).status).toBe(409);
    const second = await (await board("&limit=1")).json();
    await db.exec(
      "UPDATE solana_indexer.scan_run SET id=2; UPDATE solana_indexer.sync_state SET published_run_id=2; UPDATE solana_indexer.wallet_stats SET published_run_id=2"
    );
    expect((await board(`&cursor=${second.nextCursor}`)).status).toBe(409);
  });
  it("refuses a stale or unpublished Solana snapshot instead of silently omitting Exomon", async () => {
    await db.exec(
      "UPDATE solana_indexer.scan_run SET completed_at=now()-interval '25 hours'"
    );
    expect((await board()).status).toBe(503);
    expect((await app.request("/v1/leaderboards?category=og")).status).toBe(
      503
    );
    expect(
      (await app.request(`/v1/owners/${evm}/leaderboard?category=og`)).status
    ).toBe(503);
    await db.exec("UPDATE solana_indexer.scan_run SET completed_at=now()");
    expect((await board()).status).toBe(200);
  });
  it("supports deployments without Solana and selects OG ownership readiness only", async () => {
    const result = await (
      await appFor(false).request(
        "/v1/leaderboards/collector-score?category=og"
      )
    ).json();
    expect(result.items.map((row: { owner: string }) => row.owner)).toEqual([
      evm
    ]);
    expect(result.chains).not.toContain("solana");
    expect(
      chainSelection("http://localhost/v1/leaderboards?category=og")?.scope
    ).toBe("ethereum+polygon+bnb");
    expect(
      chainSelection(
        `http://localhost/v1/owners/${evm}/leaderboard?category=og`
      )?.chains
    ).not.toContain("base");
    expect(
      chainSelection("http://localhost/v1/tokens?category=og")?.scope
    ).toBe("all");
  });
});
