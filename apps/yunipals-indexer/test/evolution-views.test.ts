import { PGlite } from "@electric-sql/pglite";
import { Hono } from "hono";
import { zeroAddress } from "viem";
import { expect, it, vi } from "vitest";
import type { EvolutionReader } from "../../../packages/yunipals-indexer-server/src/evolution.js";
import type { EvolutionAssetRuntime } from "../lib/evolution/assets.js";
import { registerEvolutionRoutes } from "../lib/evolution/routes.js";

it("serves confirmed adventures, ancestry and availability without starting a chain client", async () => {
  const db = new PGlite();
  const address = (digit: string) => "0x" + digit.repeat(40);
  const cards = address("1"),
    evolution = address("2"),
    adventures = address("3"),
    grading = address("4"),
    owner = address("5");
  const deployment = "8453:" + evolution;
  const ownershipSourceId = "boosters:boostermonsters";
  const ctx = {
    schema: "fixture",
    block: 100n,
    hash: "0x" + "1".repeat(64),
    timestamp: 86401,
    cards,
    evolution,
    adventures,
    ownershipSourceId,
    deployment,
    release: {
      manifest: {
        sources: [
          { id: "portals:8453:grading", address: grading, enabled: true }
        ]
      }
    }
  };
  const runtime = vi.fn(async () => {
    throw new Error("Unexpected RPC runtime");
  });
  const reader = {
    snapshot: vi.fn(
      async (fn: (db: PGlite, ctx: unknown) => Promise<unknown>) => fn(db, ctx)
    ),
    projection: vi.fn(async () => ({ value: null }))
  } as unknown as EvolutionReader;
  const app = new Hono();
  registerEvolutionRoutes(app, {
    enabled: () => true,
    runtime,
    assetRuntime: () => ({ reader }) as EvolutionAssetRuntime
  });
  const get = async (path: string) => app.request("/v1/evolution/" + path);
  try {
    await db.exec(`CREATE SCHEMA fixture;
      CREATE TABLE fixture.canonical_event(source_id text, chain_id integer, address text,
        name text, args text, block_number bigint, transaction_index integer, log_index integer);
      CREATE TABLE fixture.evolution_projection_version(deployment text,domain text,entity text,value jsonb,block_number bigint,transaction_index integer,log_index integer);
      CREATE TABLE fixture.booster_type(id text,pack_type_id text,metadata_base_uri text);
      CREATE TABLE fixture.booster_monster(id text,token_id text,original_key text,variant_id integer,monster_type integer,color integer,horn integer,glitter integer,is_original boolean,mint_block bigint,type_key text);
      INSERT INTO fixture.booster_type VALUES ('pack','1','https://example.test/variants/');`);
    async function event(
      source: string,
      contract: string,
      name: string,
      args: object,
      block = 90
    ) {
      await db.query(
        "INSERT INTO fixture.canonical_event VALUES ($1,8453,$2,$3,$4,$5,0,0)",
        [source, contract, name, JSON.stringify(args), block]
      );
    }
    async function projection(
      domain: string,
      id: string,
      value: object,
      block = 90
    ) {
      await db.query(
        "INSERT INTO fixture.evolution_projection_version VALUES ($1,$2,$3,$4,$5,0,0)",
        [
          deployment,
          domain,
          `${deployment}:${domain}:${id}`,
          JSON.stringify(value),
          block
        ]
      );
    }
    for (const id of ["1", "2", "3"]) {
      const key = `8453:${cards}:${id}`;
      await db.query(
        "INSERT INTO fixture.booster_monster VALUES ($1,$2,$1,42,1,1,1,1,true,1,'pack')",
        [key, id]
      );
      await event(ownershipSourceId, cards, "CardFactsRecorded", {
        tokenId: id,
        sequence: 0,
        mintedAt: "123"
      });
      await event(ownershipSourceId, cards, "Transfer", {
        tokenId: id,
        to: id === "3" ? owner : zeroAddress
      });
    }
    await event(ownershipSourceId, cards, "Transfer", {
      tokenId: "4",
      to: owner
    });
    await event(
      ownershipSourceId,
      cards,
      "Transfer",
      { tokenId: "4", to: zeroAddress },
      101
    );
    await event("portals:8453:grading", grading, "GradingRequested", {
      tokenId: "3",
      requestId: "7"
    });
    await event(
      "portals:8453:grading",
      grading,
      "GradingCompleted",
      { tokenId: "3", requestId: "7" },
      101
    );
    await projection("card", "3", {
      pendingAdventure: "8",
      nextAdventureAt: "12345",
      reservedBy: adventures,
      transferLocked: true
    });
    await projection("card", "4", {
      level: 3,
      parentA: "1",
      parentB: "2",
      sources: ["1", "2", "0", "0"],
      sourceCount: 2,
      artVersion: "1",
      finish: 1,
      metadataURI: "https://example.test/fusion.json"
    });
    await projection("card", "4", { level: 0 }, 101);
    await projection("job", "1", {
      sponsored: true,
      parentB: "2",
      sponsoredSerumsUsed: "5"
    });
    await projection(
      "job",
      "1",
      { sponsored: true, parentB: "2", sponsoredSerumsUsed: "5" },
      95
    );
    await event(
      "evolution:8453:adventures",
      adventures,
      "CrewAdventuresEnabled",
      {}
    );
    await event("evolution:8453:adventures", adventures, "DailyCrewRequested", {
      day: "1",
      requestId: "5"
    });
    await event("evolution:8453:adventures", adventures, "DailyCrewReady", {
      day: "1",
      requestId: "5",
      color: 3,
      monsterType: 4
    });
    await event("evolution:8453:evolution", evolution, "RequestsPaused", {
      paused: true
    });
    await event(
      "evolution:8453:evolution",
      evolution,
      "RequestsPaused",
      { paused: false },
      101
    );
    expect(await (await get("overview")).json()).toMatchObject({
      adventurePaused: false,
      evolutionPaused: true,
      serumRemaining: 995,
      fusionRemaining: 999,
      crew: { day: 1, enabled: true, ready: true, color: 3, monsterType: 4 }
    });
    expect(await (await get("cards/4/view")).json()).toMatchObject({
      block: "100",
      card: {
        owner,
        level: 3,
        finish: 1,
        metadataURI: "https://example.test/fusion.json",
        history: { parents: [{ tokenId: "1" }, { tokenId: "2" }] },
        sources: [{ tokenId: "1", mintedAt: 123 }, { tokenId: "2" }]
      }
    });
    expect(await (await get("cards/3/view")).json()).toMatchObject({
      card: {
        owner,
        graded: false,
        pendingGrade: "7",
        pendingAdventure: "8",
        transferLocked: true,
        nextAdventureAt: 12345,
        metadataURI: "https://example.test/variants/42.json"
      }
    });
    expect((await get("cards/1/view")).status).toBe(404);
    expect((await get("jobs/1")).status).toBe(200);
    expect((await get("adventures/1")).status).toBe(200);
    vi.mocked(reader.snapshot).mockRejectedValue(new Error("Index not ready"));
    expect((await get("cards/4/view")).status).toBe(503);
    expect((await get("overview")).status).toBe(503);
    expect(runtime).not.toHaveBeenCalled();
  } finally {
    await db.close();
  }
});
