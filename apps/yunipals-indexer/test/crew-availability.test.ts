import { PGlite } from "@electric-sql/pglite";
import {
  afterAll,
  beforeAll,
  beforeEach,
  afterEach,
  describe,
  expect,
  it,
  vi
} from "vitest";
import { Hono } from "hono";
import type { EvolutionAssetRuntime } from "../lib/evolution/assets.js";
import type { EvolutionReader } from "../../../packages/yunipals-indexer-server/src/evolution.js";
import { crewAvailability } from "../lib/evolution/crewAvailability.js";
import { registerEvolutionRoutes } from "../lib/evolution/routes.js";
import type { EvolutionRuntime } from "../lib/evolution/runtime.js";
import type { FusionCandidate } from "@protopals/yunipals-market-core/serums";

const day = 20000;
const owner = `0x${"2".repeat(40)}`;
const hash = `0x${"1".repeat(64)}`;
const rules = { day, color: 1, monsterType: 3 };
const card = (id: number, mask: number, newborn = false): FusionCandidate => ({
  tokenId: String(id),
  level: 0,
  sources: [
    {
      tokenId: String(id),
      originalTokenId: "1",
      sequence: 0,
      packTypeId: "1",
      variantId: 1,
      isOriginal: false,
      glitter: 0,
      color: mask & 1 ? 1 : 2,
      horn: mask & 2 ? 2 : 1,
      monsterType: mask & 4 ? 3 : 4,
      mintedAt: (day - (newborn ? 0 : 1)) * 86400 + 1
    }
  ]
});

describe("crew availability", () => {
  it("requires distinct cards, correct slots and an actual newborn base card", () => {
    const check = crewAvailability(rules);
    check.add(card(1, 7, true));
    check.add(card(1, 7, true));
    expect(check.result()).toEqual({
      canFormCrew: false,
      missingSlots: [],
      needsNewborn: false,
      needsDistinct: true
    });
    check.add(card(2, 1));
    expect(check.result().canFormCrew).toBe(false);
    check.add(card(3, 2));
    expect(check.result().canFormCrew).toBe(true);
    const fused = crewAvailability(rules);
    fused.add({ ...card(1, 1, true), level: 1 });
    fused.add(card(2, 2));
    fused.add(card(3, 4));
    expect(fused.result()).toEqual({
      canFormCrew: false,
      missingSlots: [],
      needsNewborn: true,
      needsDistinct: false
    });
  });
  it("does not treat an unrelated newborn or a newborn that cannot fit a distinct assignment as sufficient", () => {
    const check = crewAvailability(rules);
    [card(1, 1), card(2, 6), card(3, 1, true), card(4, 0, true)].forEach(
      check.add
    );
    expect(check.result().canFormCrew).toBe(false);
    const missing = crewAvailability(rules);
    [card(1, 1), card(2, 2), card(3, 0, true)].forEach(missing.add);
    expect(missing.result()).toEqual({
      canFormCrew: false,
      missingSlots: [2],
      needsNewborn: true,
      needsDistinct: true
    });
  });
  it("matches exhaustive assignments for every combination of three trait masks", () => {
    for (let a = 0; a < 8; a++)
      for (let b = 0; b < 8; b++)
        for (let c = 0; c < 8; c++) {
          const masks = [a, b, c];
          const check = crewAvailability(rules);
          masks.forEach((mask, i) => check.add(card(i + 1, mask, i === 0)));
          const possible = [0, 1, 2].some((i) =>
            [0, 1, 2].some((j) =>
              [0, 1, 2].some(
                (k) =>
                  i !== j &&
                  i !== k &&
                  j !== k &&
                  !!(masks[i] & 1) &&
                  !!(masks[j] & 2) &&
                  !!(masks[k] & 4)
              )
            )
          );
          expect(check.result().canFormCrew).toBe(possible);
        }
  });
});

describe("indexed adventure picker and crew availability", () => {
  const db = new PGlite();
  const app = new Hono();
  const cards = "0x" + "3".repeat(40);
  const grading = "0x" + "4".repeat(40);
  const source = "boosters:boostermonsters";
  const deployment = "8453:" + owner;
  const ctx = {
    release: {
      id: "fixture",
      schema: "fixture",
      manifest: {
        sources: [
          {
            id: source,
            address: cards,
            enabled: true,
            events: ["CardFactsRecorded"]
          },
          { id: "portals:8453:grading", address: grading, enabled: true }
        ]
      }
    },
    deployment,
    schema: "fixture",
    cards,
    ownershipSourceId: source,
    adventures: owner,
    evolution: owner,
    block: 100n,
    hash,
    timestamp: day * 86400 + 100
  };
  const query = vi.fn((sql: string, params: unknown[]) =>
    db.query(sql, params)
  );
  const reader = {
    snapshot: async (fn: (db: unknown, ctx: unknown) => unknown) =>
      fn({ query }, ctx)
  } as unknown as EvolutionReader;
  const supportsSingularity = vi.fn(async () => false);
  const runtime = vi.fn(
    async () =>
      ({
        store: { deployment },
        chain: {
          supportsSingularity,
          client: { getBlock: async () => ({ hash }) }
        }
      }) as unknown as EvolutionRuntime
  );
  registerEvolutionRoutes(app, {
    enabled: () => true,
    runtime,
    assetRuntime: () => ({ reader }) as EvolutionAssetRuntime
  });
  const picker = (params = "") =>
    app.request(`/v1/evolution/owners/${owner}?view=picker${params}`);
  const availability = (date = day, account = owner) =>
    app.request(`/v1/evolution/crew/availability?owner=${account}&day=${date}`);
  async function event(name: string, args: object, block = 90) {
    const [id, address] = name.startsWith("Grading")
      ? ["portals:8453:grading", grading]
      : name.includes("Crew")
        ? ["evolution:8453:adventures", owner]
        : [source, cards];
    await db.query(
      "INSERT INTO fixture.canonical_event VALUES ($1,8453,$2,$3,$4,$5,0,0)",
      [id, address, name, JSON.stringify(args), block]
    );
  }
  async function state(token: string, value: object, block = 90) {
    await db.query(
      "INSERT INTO fixture.evolution_projection_version VALUES ($1,'card',$2,$3,$4,0,0)",
      [deployment, deployment + ":card:" + token, JSON.stringify(value), block]
    );
  }
  beforeAll(async () => {
    await db.exec(`CREATE SCHEMA fixture;
      CREATE TABLE fixture.chain_block(chain_id integer,block_number bigint,block_hash text);
      INSERT INTO fixture.chain_block VALUES (8453,100,'${hash}');
      CREATE TABLE fixture.canonical_event(source_id text, chain_id integer, address text,
        name text, args text, block_number bigint, transaction_index integer, log_index integer);
      CREATE TABLE fixture.evolution_projection_version(deployment text,domain text,entity text,value jsonb,block_number bigint,transaction_index integer,log_index integer);
      CREATE TABLE fixture.booster_type(id text,pack_type_id text,metadata_base_uri text);
      CREATE TABLE fixture.booster_monster(id text,token_id text,original_key text,variant_id integer,monster_type integer,color integer,horn integer,glitter integer,is_original boolean,mint_block bigint,type_key text);
      INSERT INTO fixture.booster_type VALUES ('pack','1','https://example.test/');`);
    await event("CrewAdventuresEnabled", {});
    await event("DailyCrewRequested", { day, requestId: "5" });
    await event("DailyCrewReady", { ...rules, requestId: "5" });
    for (let i = 1; i <= 15; i++) {
      const tokenId = String(i);
      await event("Transfer", { tokenId, to: owner });
      await event("CardFactsRecorded", {
        tokenId,
        sequence: i,
        mintedAt: day * 86400 + (i === 3 ? 1 : -1)
      });
      await db.query(
        "INSERT INTO fixture.booster_monster VALUES ($1,$2,$3,42,$4,$5,$6,0,false,1,'pack')",
        [
          `8453:${cards}:${tokenId}`,
          tokenId,
          `8453:${cards}:1`,
          i === 3 ? 3 : 1,
          i === 1 ? 1 : 2,
          i === 2 ? 2 : 1
        ]
      );
    }
  }, 15000);
  beforeEach(async () => {
    await db.exec("BEGIN");
    ctx.block = 100n;
    ctx.hash = hash;
    vi.clearAllMocks();
  });
  afterEach(async () => {
    await db.exec("ROLLBACK");
  });
  afterAll(async () => {
    await db.close();
  });

  it("uses four SQL queries for twelve cards and pins later pages to the same branch", async () => {
    await event("Transfer", { tokenId: "13", to: grading }, 101);
    await state("14", { reservedBy: owner }, 101);
    await event("GradingCompleted", { tokenId: "15", requestId: "7" }, 101);
    const first = await (await picker()).json();
    expect(first.cards).toHaveLength(12);
    expect(query).toHaveBeenCalledTimes(4);
    expect(first.cards[0]).not.toHaveProperty("history");
    ctx.block = 101n;
    ctx.hash = "0x" + "7".repeat(64);
    const after = "&after=" + first.nextAfter;
    expect(await (await picker(after)).json()).toMatchObject({
      block: "100",
      hash,
      nextAfter: null,
      cards: [
        { tokenId: "13", owner },
        { tokenId: "14", reservedBy: null },
        { tokenId: "15", graded: false }
      ]
    });
    expect((await picker(after + "&compatibleWith=1")).status).toBe(409);
    await db.exec("UPDATE fixture.chain_block SET block_hash='changed'");
    expect((await picker(after)).status).toBe(409);
    expect(runtime).not.toHaveBeenCalled();
  });
  it("matches adjacent cards across pages and excludes graded and reserved partners", async () => {
    const match = "&compatibleWith=13";
    const first = await (await picker(match)).json();
    expect(first.cards.map((c: { tokenId: string }) => c.tokenId)).toEqual([
      "12"
    ]);
    const next = await (
      await picker(match + "&after=" + first.nextAfter)
    ).json();
    expect(next.cards.map((c: { tokenId: string }) => c.tokenId)).toEqual([
      "14"
    ]);
    await state("12", { reservedBy: owner });
    await event("GradingCompleted", { tokenId: "14", requestId: "7" });
    expect((await (await picker(match)).json()).cards).toEqual([]);
    expect(
      (await (await picker(match + "&after=" + first.nextAfter)).json()).cards
    ).toEqual([]);
    expect(runtime).not.toHaveBeenCalled();
  });
  it("matches second fusions by ordered ancestry and uses the latest indexed metadata", async () => {
    await db.exec(
      `UPDATE fixture.booster_monster SET original_key='8453:${cards}:9' WHERE token_id='9'`
    );
    for (const [token, sources] of [
      ["1", ["2", "3"]],
      ["4", ["5", "6"]],
      ["7", ["9", "8"]]
    ] as const) {
      await state(token, {
        level: 1,
        sources,
        sourceCount: 2,
        metadataURI: "https://example.test/fused.json"
      });
    }
    const result = await (await picker("&compatibleWith=1")).json();
    expect(result.cards).toMatchObject([
      {
        tokenId: "7",
        level: 1,
        metadataURI: "https://example.test/fused.json",
        sources: [{ tokenId: "9" }, { tokenId: "8" }]
      }
    ]);
    expect(runtime).not.toHaveBeenCalled();
  });
  it("distinguishes unsupported cards from missing index coverage", async () => {
    await db.exec(
      `DELETE FROM fixture.canonical_event WHERE name='CardFactsRecorded' AND args::jsonb->>'tokenId'='1'`
    );
    const page = await (await picker()).json();
    expect(page.cards).toHaveLength(11);
    await db.exec("DELETE FROM fixture.booster_monster WHERE token_id='2'");
    expect((await picker()).status).toBe(503);
    expect((await availability()).status).toBe(503);
    expect(runtime).not.toHaveBeenCalled();
  });
  it("stops at the first successful crew batch and fails closed on missing source coverage", async () => {
    await db.exec(`INSERT INTO fixture.canonical_event
      SELECT '${source}',8453,'${cards}','Transfer',
        json_build_object('tokenId',n::text,'to','${owner}')::text,90,0,n
      FROM generate_series(16, 200) AS n`);
    expect(await (await availability()).json()).toMatchObject({
      canFormCrew: true
    });
    expect(query).toHaveBeenCalledTimes(6);
    const events = ctx.release.manifest.sources[0].events!;
    try {
      events.pop();
      expect((await availability()).status).toBe(503);
      expect((await picker()).status).toBe(503);
    } finally {
      events.push("CardFactsRecorded");
    }
    expect(runtime).not.toHaveBeenCalled();
  });
  it("only checks the collection policy for possible Singularity pairs", async () => {
    await db.exec(`UPDATE fixture.booster_monster SET original_key='8453:${cards}:9', color=1 WHERE token_id='9';
      UPDATE fixture.canonical_event SET args=jsonb_set(args::jsonb,'{sequence}','1')::text
      WHERE name='CardFactsRecorded' AND args::jsonb->>'tokenId'='9'`);
    const match = "&compatibleWith=1";
    expect((await (await picker(match)).json()).cards).toHaveLength(1);
    expect(supportsSingularity).toHaveBeenCalledExactlyOnceWith(100n);
    supportsSingularity.mockResolvedValueOnce(true);
    expect((await (await picker(match)).json()).cards).toMatchObject([
      { tokenId: "2" },
      { tokenId: "9" }
    ]);
    supportsSingularity.mockRejectedValueOnce(new Error("RPC unavailable"));
    expect((await picker(match)).status).toBe(503);
  });
  it("uses the indexed daily draw, skips missing birth days and rejects stale or invalid requests", async () => {
    expect((await availability(day + 1)).status).toBe(409);
    expect((await availability(day, "bad")).status).toBe(400);
    expect(await (await availability()).json()).toMatchObject({
      canFormCrew: true,
      day
    });
    await event("Transfer", { tokenId: "3", to: grading }, 95);
    query.mockClear();
    expect(await (await availability()).json()).toMatchObject({
      needsNewborn: true,
      canFormCrew: false
    });
    expect(query).toHaveBeenCalledTimes(3);
    expect(runtime).not.toHaveBeenCalled();
  });
  it("rejects locks, cooldowns, reservations and pending or completed actions", async () => {
    let block = 91;
    for (const value of [
      { reservedBy: owner },
      { pendingEvolution: "1" },
      { pendingAdventure: "1" },
      { transferLocked: true },
      { nextAdventureAt: String(ctx.timestamp + 1) }
    ]) {
      await state("3", value, block++);
      expect(await (await availability()).json()).toMatchObject({
        canFormCrew: false,
        missingSlots: [2]
      });
    }
    await state("3", { nextAdventureAt: String(ctx.timestamp) }, block++);
    expect(await (await availability()).json()).toMatchObject({
      canFormCrew: true
    });
    for (const name of ["GradingRequested", "GradingCompleted"]) {
      await event(name, { tokenId: "3", requestId: "7" }, block++);
      expect(await (await availability()).json()).toMatchObject({
        canFormCrew: false,
        missingSlots: [2]
      });
    }
    expect(runtime).not.toHaveBeenCalled();
  });
});
