import { PGlite } from "@electric-sql/pglite";
import type { PoolClient } from "pg";
import { expect, it, vi } from "vitest";
import {
  comicArenaAbi,
  arenaComicsAbi
} from "../../../packages/yunipals-market-core/src/comicArenaAbi.js";
import {
  arenaDeploymentId,
  nextArenaTournamentId
} from "../../../packages/yunipals-market-core/src/arenaProtocol.js";
import {
  readArenaComics,
  readArenaRandomnessRefund
} from "../../../packages/yunipals-indexer-server/src/arena.js";
import type { IndexerReader } from "../../../packages/yunipals-indexer-server/src/readers.js";
import { comicArenaSources } from "../lib/unified/sources.js";
import { applyArenaEvent } from "../lib/arena/state.js";
import type { ArenaTournament } from "../../../packages/yunipals-market-core/src/arena.js";

vi.mock("../../../packages/yunipals-indexer-server/src/releases.js", () => ({
  readBoundRuntime: async () => ({
    chains: [{ chainId: 8453, completeThroughBlock: 100n }]
  })
}));
vi.mock("../../../packages/yunipals-indexer-server/src/status.js", () => ({
  readIndexerSourceStatus: async () => ({
    readiness: { reason: "ready" },
    anchor: { number: "100" }
  })
}));
const contract = `0x${"1".repeat(40)}`,
  collection = `0x${"2".repeat(40)}`,
  champion = `0x${"3".repeat(40)}`,
  buyer = `0x${"4".repeat(40)}`;
const hash = `0x${"a".repeat(64)}`,
  abiHash = `0x${"b".repeat(64)}`;

it("validates fresh arena and collection configuration and sequential IDs", () => {
  expect(comicArenaSources({})).toBeNull();
  expect(() => comicArenaSources({ UNIFIED_COMIC_ARENA: contract })).toThrow();
  expect(() =>
    comicArenaSources({
      UNIFIED_COMIC_ARENA: contract,
      UNIFIED_COMICS_COLLECTION: contract,
      UNIFIED_COMIC_ARENA_START_BLOCK: "1"
    })
  ).toThrow();
  expect(
    comicArenaSources({
      UNIFIED_COMIC_ARENA: contract,
      UNIFIED_COMICS_COLLECTION: collection,
      UNIFIED_COMIC_ARENA_START_BLOCK: "1"
    })?.collection
  ).toBe(collection);
  expect(nextArenaTournamentId("2", "comic", 3)).toBe(3n);
  expect(() => arenaDeploymentId(contract, "video", 3)).toThrow();
  const state = {
    id: "2",
    phase: "settled",
    winners: [0, 2, 0],
    seats: [{ player: champion }],
    treasury: buyer,
    islandBeneficiary: collection,
    videoHash: null
  } as ArenaTournament;
  const result = applyArenaEvent(
    state,
    "PayoutsReleased",
    { id: 2n, comicHash: hash },
    "comic"
  );
  expect(result.credits.map((c) => c.amount)).toEqual([
    6000000n,
    1000000n,
    1000000n
  ]);
  expect(() =>
    applyArenaEvent(
      result.state,
      "PayoutsReleased",
      { id: 2n, comicHash: hash },
      "comic"
    )
  ).toThrow();
});

it("public comic SQL follows transfers, retains champion, rejects missing proof and computes refunds", async () => {
  const database = new PGlite();
  const arena = {
    id: `arena:8453:${contract}`,
    feature: "arena",
    chainId: 8453,
    address: contract,
    startBlock: "1",
    abiHash,
    enabled: true,
    contractName: "YunipalsComicArena",
    events: comicArenaAbi.filter((i) => i.type === "event").map((i) => i.name)
  };
  const comic = {
    ...arena,
    id: `arena-comics:8453:${collection}`,
    address: collection,
    contractName: "ArenaComics",
    events: arenaComicsAbi.filter((i) => i.type === "event").map((i) => i.name)
  };
  const db = {
    query: async (text: string, values?: unknown[]) => {
      const r = await database.query(text, values);
      return { ...r, rowCount: r.rows.length };
    }
  } as unknown as PoolClient;
  const reader = {
    release: {
      id: hash,
      schema: "comic_test",
      manifest: { sources: [arena, comic] }
    },
    snapshot: async (
      _id: unknown,
      _policy: unknown,
      read: (db: PoolClient, context: unknown) => Promise<unknown>
    ) =>
      read(db, {
        status: { readiness: { reason: "ready" }, anchor: { number: "100" } }
      })
  } as unknown as IndexerReader;
  const definition = {
    contract,
    contractVersion: 3 as const,
    mediaKind: "comic" as const,
    startBlock: "1",
    abiHash
  };
  try {
    await database.exec(`CREATE SCHEMA comic_test;
   CREATE TABLE comic_test.canonical_event(id text,source_id text,name text,args text,block_number bigint,block_hash text,abi_hash text);
   CREATE TABLE comic_test.arena_comic(collection text,token_id text,owner text,last_event_id text,block_number bigint,block_hash text);
   CREATE TABLE comic_test.arena_tournament(deployment text,tournament_id text,state jsonb,block_number bigint);`);
    await db.query(
      "INSERT INTO comic_test.canonical_event VALUES('transfer',$1,'Transfer',$2,10,$3,$4),('award',$5,'ComicPublished',$6,10,$3,$4)",
      [
        comic.id,
        JSON.stringify({ tokenId: "1", to: champion }),
        hash,
        abiHash,
        arena.id,
        JSON.stringify({
          tokenId: "1",
          collection,
          champion,
          comicHash: hash,
          metadataURI: "https://example.test/metadata.json"
        })
      ]
    );
    await db.query(
      "INSERT INTO comic_test.arena_comic VALUES($1,'1',$2,'transfer',10,$3)",
      [collection, champion, hash]
    );
    await db.query(
      "INSERT INTO comic_test.arena_tournament VALUES($1,'1',$2,10)",
      [arenaDeploymentId(contract, "comic", 3), { videoHash: hash }]
    );
    expect(
      (await readArenaComics(reader, definition, champion)).items[0]?.champion
    ).toBe(champion);
    await db.query("UPDATE comic_test.arena_comic SET owner=$1", [buyer]);
    expect((await readArenaComics(reader, definition)).items).toHaveLength(0);
    await db.query(
      "UPDATE comic_test.canonical_event SET args=$1 WHERE id='transfer'",
      [JSON.stringify({ tokenId: "1", to: buyer })]
    );
    expect(
      (await readArenaComics(reader, definition, champion)).items
    ).toHaveLength(0);
    const owned = (await readArenaComics(reader, definition, buyer)).items[0]!;
    expect(owned.owner).toBe(buyer);
    expect(owned.champion).toBe(champion);
    await db.query(
      "INSERT INTO comic_test.canonical_event VALUES('refund',$1,'RandomnessRefundCredited',$2,20,$3,$4),('claim',$1,'RandomnessRefundClaimed',$5,21,$3,$4)",
      [
        arena.id,
        JSON.stringify({ player: buyer, amount: "100" }),
        hash,
        abiHash,
        JSON.stringify({ player: buyer, amount: "40" })
      ]
    );
    expect(
      (await readArenaRandomnessRefund(reader, definition, buyer)).amount
    ).toBe("60");
    await db.query("UPDATE comic_test.arena_comic SET block_number=101");
    expect((await readArenaComics(reader, definition)).items).toHaveLength(0);
  } finally {
    await database.close();
  }
});
