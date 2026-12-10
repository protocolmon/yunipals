import { PGlite } from "@electric-sql/pglite";
import { Hono } from "hono";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vitest";
import {
  competitionIndexSchema,
  indexCompetitions,
  indexedCompetitions
} from "../lib/portals/competition-index.js";
import { PortalLedgerStore } from "../lib/portals/ledger-store.js";
import { registerPortalRoutes } from "../lib/portals/routes.js";
import type { PortalRuntime } from "../lib/portals/runtime.js";

const db = new PGlite();
const addr = (n: string) => `0x${n.repeat(40)}`;
const hash = (n: string) => `0x${n.repeat(64)}`;
const ledger = new PortalLedgerStore(db as never, "test");
const cursor = {
  block: "100",
  hash: hash("a"),
  generation: "original",
  competition: addr("2")
};
let revision = { ...cursor };
let header = { entries: 3n, batches: 1n, accepting: true, batchSize: 111n };
const read = async ({ functionName }: { functionName: string }) => {
  const values: Record<string, unknown> = {
    competition: addr("2"),
    CONTRIBUTION: 500000n,
    RULES_HASH: hash("f"),
    BATCH_SIZE: header.batchSize,
    entryCount: header.entries,
    batchCount: header.batches,
    totalLiability: header.entries * 500000n,
    usdc: addr("3"),
    grading: addr("1"),
    pendingCount: 0n,
    admissionHash: hash("b"),
    admissionsOpen: header.accepting,
    balanceOf: 999999999n,
    getTheme: {
      title: "Open imagination",
      brief: "Create a spell",
      hash: hash("c")
    },
    getBatch: { completed: 3, rubric: hash("f") }
  };
  if (!(functionName in values))
    throw new Error(`Unexpected RPC: ${functionName}`);
  return values[functionName];
};
const readContract = vi.fn(read);
const getBlock = vi.fn(async () => ({ hash: revision.hash }));
const runtime = {
  ledger: Object.assign(ledger, {
    cursor: async () => revision,
    requiresReplay: async () => false
  }),
  store: { db, deployment: "test" },
  chain: {
    deployment: { grading: addr("1") },
    client: { readContract, getBlock }
  },
  assets: {
    thumbnailUri: (value: string) => `https://example.test/${value}.png`
  }
} as unknown as PortalRuntime;
beforeAll(async () => {
  await ledger.migrate();
  await db.exec(competitionIndexSchema);
  await db.exec(
    "CREATE TABLE portal_v1_publication(deployment text,request_id numeric,result jsonb,token_id numeric)"
  );
});
beforeEach(async () => {
  vi.clearAllMocks();
  readContract.mockReset().mockImplementation(read);
  revision = { ...cursor };
  header = { entries: 3n, batches: 1n, accepting: true, batchSize: 111n };
  await db.exec(
    "TRUNCATE portal_v7_competition_read,portal_v1_publication,portal_v2_ledger_event,portal_v3_competition_entry,portal_v3_competition_batch,portal_v3_competition_prize,portal_v5_state"
  );
  await event(100);
  await db.query(
    "INSERT INTO portal_v3_competition_batch(deployment,batch_id,funded,completed,pool) VALUES('test',1,3,3,1500000)"
  );
  for (const [id, score] of [
    [1, 360],
    [2, 360],
    [3, 380]
  ])
    await db.query(
      "INSERT INTO portal_v3_competition_entry(deployment,entry_id,batch_id,request_id,submitter,amount,score) VALUES('test',$1,1,$1,$2,500000,$3)",
      [id, addr("4"), score]
    );
});
afterAll(() => db.close());
async function event(block: number) {
  await db.query(
    "INSERT INTO portal_v2_ledger_event(deployment,transaction_hash,log_index,block_number,block_hash,transaction_index,source,event_type,token_id,args) VALUES('test',$1,0,$2,$3,0,$4,'CompetitionResult',0,'{}')",
    [hash(block === 100 ? "a" : "b"), block, revision.hash, addr("2")]
  );
}
function app() {
  const app = new Hono();
  registerPortalRoutes(app, {
    runtime: async () => runtime,
    enabled: () => true
  });
  return app;
}

describe("indexed competition HTTP reads", () => {
  it("serves list and detail from PostgreSQL even with unavailable RPC, preserving rankings and prizes", async () => {
    await indexCompetitions(runtime);
    readContract.mockClear();
    getBlock.mockClear();
    readContract.mockRejectedValueOnce(new Error("RPC offline"));
    const response = await app().request("/v1/portals/competitions");
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.competition.batchSize).toBe("111");
    expect(
      data.batches[0].leaders.map((l: { entryId: string }) => l.entryId)
    ).toEqual(["3", "1", "2"]);
    expect(
      data.batches[0].leaders.map((l: { amount: string }) => l.amount)
    ).toEqual(["27750000", "16650000", "11100000"]);
    expect(data.batches[0].pool).toBe("1500000");
    expect((await app().request("/v1/portals/competitions/1")).status).toBe(
      200
    );
    expect(readContract).not.toHaveBeenCalled();
    expect(getBlock).not.toHaveBeenCalled();
    readContract.mockReset();
  });
  it("lists every entry, including zero scores and pending grades, without request-time RPC", async () => {
    header.entries = 6n;
    await db.exec(
      "UPDATE portal_v3_competition_batch SET funded=6,completed=5,pool=3000000"
    );
    for (const [id, score] of [
      [4, 100],
      [5, null],
      [6, 0]
    ])
      await db.query(
        "INSERT INTO portal_v3_competition_entry(deployment,entry_id,batch_id,request_id,submitter,amount,score) VALUES('test',$1,1,$1,$2,500000,$3)",
        [id, addr("4"), score]
      );
    await indexCompetitions(runtime);
    vi.clearAllMocks();
    const response = await app().request("/v1/portals/competitions/1/entries");
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(
      data.batch.entries.map(
        (entry: {
          entryId: string;
          rank: number | null;
          score: number | null;
        }) => [entry.entryId, entry.rank, entry.score]
      )
    ).toEqual([
      ["3", 1, 380],
      ["1", 2, 360],
      ["2", 3, 360],
      ["4", 4, 100],
      ["6", 5, 0],
      ["5", null, null]
    ]);
    expect(
      data.batch.entries.every(
        (entry: { artwork: unknown }) => entry.artwork === null
      )
    ).toBe(true);
    const list = await (await app().request("/v1/portals/competitions")).json();
    expect(list.batches[0]).not.toHaveProperty("entries");
    expect(
      (await app().request("/v1/portals/competitions/9/entries")).status
    ).toBe(404);
    expect(
      (await app().request("/v1/portals/competitions/invalid/entries")).status
    ).toBe(400);
    expect(readContract).not.toHaveBeenCalled();
    expect(getBlock).not.toHaveBeenCalled();
  });
  it("refreshes older snapshots to include entries even without new events", async () => {
    await indexCompetitions(runtime);
    await db.exec(
      "UPDATE portal_v7_competition_read SET snapshot = snapshot #- '{batches,0,entries}'"
    );
    expect(
      (await app().request("/v1/portals/competitions/1/entries")).status
    ).toBe(503);
    expect((await app().request("/v1/portals/competitions")).status).toBe(200);
    expect((await indexCompetitions(runtime)).changed).toBe(true);
    const response = await app().request("/v1/portals/competitions/1/entries");
    expect(response.status).toBe(200);
    expect((await response.json()).batch.entries).toHaveLength(3);
  });
  it("fails closed before initial indexing without falling back to RPC", async () => {
    expect((await app().request("/v1/portals/competitions")).status).toBe(503);
    expect(readContract).not.toHaveBeenCalled();
    expect(getBlock).not.toHaveBeenCalled();
  });
  it("does not refresh chain metadata when the indexed history and artwork are unchanged", async () => {
    await indexCompetitions(runtime);
    vi.clearAllMocks();
    revision.block = "110";
    expect(await indexCompetitions(runtime)).toEqual({ changed: false });
    expect(readContract).not.toHaveBeenCalled();
    expect(getBlock).not.toHaveBeenCalled();
  });
  it("rejects snapshots from replaced history or a different release", async () => {
    await indexCompetitions(runtime);
    await db.query("UPDATE portal_v2_ledger_event SET block_hash=$1", [
      hash("d")
    ]);
    await expect(indexedCompetitions(runtime)).rejects.toThrow("being indexed");
    await db.query("UPDATE portal_v2_ledger_event SET block_hash=$1", [
      cursor.hash
    ]);
    revision.generation = "new-release";
    await expect(indexedCompetitions(runtime)).rejects.toThrow("being indexed");
  });
  it("keeps a coherent snapshot during the next pass but rejects stalled updates", async () => {
    await indexCompetitions(runtime);
    revision.block = "101";
    await event(101);
    expect((await indexedCompetitions(runtime)).asOfBlock).toBe("100");
    await db.exec(
      "UPDATE portal_v7_competition_read SET updated_at=now()-interval '31 seconds'"
    );
    await expect(indexedCompetitions(runtime)).rejects.toThrow("being indexed");
  });
  it("retains the previous snapshot when chain and indexed counts disagree", async () => {
    await indexCompetitions(runtime);
    revision.block = "101";
    await event(101);
    header.entries = 4n;
    await expect(indexCompetitions(runtime)).rejects.toThrow(
      "counts do not reconcile"
    );
    expect((await indexedCompetitions(runtime)).asOfBlock).toBe("100");
  });
  it("rejects an orphaned boundary even if no competition event changed", async () => {
    await indexCompetitions(runtime);
    const check = vi
      .spyOn(ledger, "canonicalBoundary")
      .mockResolvedValue(false);
    await expect(indexedCompetitions(runtime)).rejects.toThrow("being indexed");
    check.mockRestore();
  });
  it("indexes newly published artwork without a new chain event", async () => {
    await indexCompetitions(runtime);
    const asset = { hash: hash("d"), uri: "https://example.test/card.png" };
    const result = {
      artwork: asset,
      reportHash: hash("e"),
      requestBinding: hash("f"),
      scores: [90, 90, 90, 90]
    };
    runtime.chain.result = vi
      .fn()
      .mockResolvedValue({ ...result, completedAt: 1n });
    await db.query(
      `INSERT INTO portal_v5_request(deployment,request_id,token_id,submitter,portal_id,input_version,commitment,requested_block,completed_version,artwork_hash,report_hash,scores)
      VALUES('test',1,509,$1,1,0,$2,99,1,$3,$4,$5)`,
      [
        addr("4"),
        hash("f"),
        asset.hash,
        result.reportHash,
        JSON.stringify(result.scores)
      ]
    );
    const publication = {
      result,
      slab: {
        ...asset,
        cardName: "Glass Dreamweaver",
        manifest: asset,
        renderer: "test",
        rawArtworkHash: asset.hash,
        version: "1"
      }
    };
    await db.query(
      "INSERT INTO portal_v1_publication VALUES('test',1,$1,509)",
      [JSON.stringify(publication)]
    );
    expect((await indexCompetitions(runtime)).changed).toBe(true);
    const model = await indexedCompetitions(runtime);
    expect(model.batches[0].leaders[1]?.artwork).toMatchObject({
      name: "Glass Dreamweaver",
      image: asset.uri,
      tokenId: "509"
    });
    expect(model.batches[0].entries?.[1]?.artwork).toMatchObject({
      name: "Glass Dreamweaver",
      image: asset.uri,
      tokenId: "509"
    });
    expect(runtime.chain.result).toHaveBeenCalled();
    vi.mocked(runtime.chain.result).mockClear();
    await app().request("/v1/portals/competitions");
    expect(runtime.chain.result).not.toHaveBeenCalled();
  });
  it("handles settlement and zero-based payout ranks", async () => {
    header.batchSize = 3n;
    await db.exec(
      'UPDATE portal_v3_competition_batch SET ready=true,winners=\'["3","1","2"]\''
    );
    await db.query(
      "INSERT INTO portal_v3_competition_prize VALUES('test',1,0,$1,750000)",
      [addr("4")]
    );
    await indexCompetitions(runtime);
    const data = await indexedCompetitions(runtime);
    expect(data.batches[0].settled).toBe(true);
    expect(data.batches[0].leaders.map((l) => l?.paid)).toEqual([
      true,
      false,
      false
    ]);
  });
  it("supports pagination and validates missing or invalid IDs without RPC", async () => {
    await indexCompetitions(runtime);
    const model = (
      await db.query<{ snapshot: { batches: unknown[] } }>(
        "SELECT snapshot FROM portal_v7_competition_read"
      )
    ).rows[0].snapshot;
    model.batches = Array.from({ length: 8 }, (_, i) => ({
      ...(model.batches[0] as object),
      id: String(8 - i)
    }));
    await db.query("UPDATE portal_v7_competition_read SET snapshot=$1", [
      JSON.stringify(model)
    ]);
    const first = await (
      await app().request("/v1/portals/competitions")
    ).json();
    expect(first.nextBefore).toBe("3");
    const second = await (
      await app().request("/v1/portals/competitions?before=3")
    ).json();
    expect(second.batches.map((b: { id: string }) => b.id)).toEqual(["2", "1"]);
    expect(second.nextBefore).toBeNull();
    expect(
      (await app().request("/v1/portals/competitions?before=0")).status
    ).toBe(400);
    expect((await app().request("/v1/portals/competitions/9")).status).toBe(
      404
    );
  });
});
