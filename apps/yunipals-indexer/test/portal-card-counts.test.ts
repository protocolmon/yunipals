import { PGlite } from "@electric-sql/pglite";
import { Hono } from "hono";
import { registerBoosterRoutes } from "../lib/api/booster-routes.js";
import {
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
  it,
  expect,
  vi
} from "vitest";
import {
  registerPortalCardCountRoutes,
  readPortalCardCounts
} from "../lib/api/portal-card-counts.js";

const addr = (n: number) => `0x${String(n).repeat(40)}`;
const owner = addr(1),
  cards = addr(2),
  grading = addr(3),
  collection = addr(4),
  registry = addr(5),
  engine = addr(6);
const deployment = {
  monsters: cards,
  registry,
  engine,
  wrapper: addr(7),
  startBlock: 1
} as const;
const key = (address: string, id: number | string) => `8453:${address}:${id}`;
const db = new PGlite();
let ready = true;
const query = vi.fn(async (sql: string, params?: unknown[]) => {
  // PGlite is a single connection. All route SQL still executes in PostgreSQL.
  if (sql === "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY")
    return db.query("BEGIN");
  return db.query(sql, params);
});
const client = { query, release: vi.fn() };
const pool = { connect: vi.fn(async () => client) };
const app = new Hono();
const readSnapshot = async () =>
  ready
    ? {
        ready: true as const,
        indexedBlock: "100",
        indexedBlockHash: null,
        indexedTimestamp: "1800000000",
        buildId: "test",
        requestsPaused: false,
        lastBoosterEvent: null
      }
    : ({ ready: false, reason: "booster_index_catching_up" } as const);
registerPortalCardCountRoutes(app, {
  pool: pool as never,
  schemaName: "eligibility",
  readSnapshot
});
registerBoosterRoutes(app, {
  pool: { ...pool, query } as never,
  schemaName: "eligibility",
  readSnapshot
});
const request = (ids = "1", wallet = owner) =>
  app.request(
    `/v1/boosters/portal-card-counts?owner=${wallet}&grading=${grading}&collection=${collection}&portalIds=${ids}`
  );
// Ponder projection value columns use PostgreSQL json, not jsonb. Keep the
// fixture types identical so JSONB-only query functions require an explicit cast.
beforeAll(async () => {
  await db.exec(`CREATE SCHEMA eligibility;
    CREATE TABLE eligibility.booster_monster(id text PRIMARY KEY,token_id text,collection text,type_key text,owner text,
      color int,monster_type int,horn int,glitter int,is_original boolean,burned boolean);
    ALTER TABLE eligibility.booster_monster ADD original_key text, ADD request_key text, ADD minted_to text,
      ADD variant_id integer DEFAULT 1, ADD mint_block bigint DEFAULT 50;
    CREATE INDEX owner_idx ON eligibility.booster_monster(owner);
    CREATE TABLE eligibility.booster_type(id text PRIMARY KEY,pack_type_id text,registry text,engine text,
      metadata_base_uri text DEFAULT 'https://example.test/');
    CREATE TABLE eligibility.booster_card_facts(id text PRIMARY KEY,sequence int);
    CREATE TABLE eligibility.portal_eligibility_config(id text PRIMARY KEY,collection text,cards text,pack_type_id text);
    CREATE TABLE eligibility.portal_eligibility_portal(id text PRIMARY KEY,sequence_start int,sequence_length int,
      color_gate int,type_gate int,original_only boolean,glitter_gate boolean,diamond_gate boolean,retired boolean);
    CREATE TABLE eligibility.portal_projection(id text PRIMARY KEY,value json);
    CREATE TABLE eligibility.evolution_projection(id text PRIMARY KEY,value json);
    CREATE TABLE eligibility.portal_eligibility_pending(id text PRIMARY KEY,request_id text);
    CREATE TABLE eligibility.indexer_source(id text PRIMARY KEY,definition text);
    CREATE TABLE eligibility.canonical_event(source_id text,block_number bigint,transaction_index int,log_index int);
    CREATE INDEX event_order ON eligibility.canonical_event(source_id,block_number,transaction_index,log_index);`);
});
beforeEach(async () => {
  for (const [name, value] of Object.entries({
    BOOSTER_REGISTRY: registry,
    BOOSTER_ENGINE: engine,
    BOOSTER_MONSTERS: cards,
    BOOSTER_WRAPPER: addr(7),
    BOOSTER_DEPLOYMENT_BLOCK: "1"
  }))
    vi.stubEnv(name, value);
  await db.exec(`TRUNCATE eligibility.booster_monster,eligibility.booster_type,eligibility.booster_card_facts,
    eligibility.portal_eligibility_config,eligibility.portal_eligibility_portal,eligibility.portal_eligibility_pending,
    eligibility.indexer_source,eligibility.canonical_event,eligibility.portal_projection,eligibility.evolution_projection;`);
  await db.query("INSERT INTO eligibility.booster_type VALUES($1,'1',$2,$3)", [
    key(registry, 1),
    registry,
    engine
  ]);
  await db.query(
    "INSERT INTO eligibility.portal_eligibility_config VALUES($1,$2,$3,'1')",
    [grading, collection, cards]
  );
  for (const [id, address, event] of [
    ["boosters:boostermonsters", cards, "CardFactsRecorded"],
    ["boosters:boosterregistry", registry, "TypeActivated"],
    ["boosters:boosterengine", engine, "RequestCompleted"],
    ["portals:8453:collection", collection, "PortalMinted"],
    ["portals:8453:grading", grading, "Initialized"]
  ]) {
    await db.query("INSERT INTO eligibility.indexer_source VALUES($1,$2)", [
      id,
      JSON.stringify({
        address,
        enabled: true,
        events:
          id === "portals:8453:grading"
            ? [event, "GradingRequested", "GradingCompleted"]
            : [event]
      })
    ]);
    await db.query(
      "INSERT INTO eligibility.canonical_event VALUES($1,100,0,0)",
      [id]
    );
  }
  await portal(1);
  ready = true;
  query.mockClear();
  pool.connect.mockClear();
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => db.close());
async function portal(
  id: number,
  start = 260,
  length = 10,
  original = false,
  glitter = false,
  diamond = false,
  retired = false
) {
  await db.query(
    "INSERT INTO eligibility.portal_eligibility_portal VALUES($1,$2,$3,0,0,$4,$5,$6,$7)",
    [key(collection, id), start, length, original, glitter, diamond, retired]
  );
}
async function card(
  id: number,
  sequence: number | null,
  options: {
    owner?: string;
    type?: string;
    burned?: boolean;
    color?: number;
    monster?: number;
    glitter?: number;
    horn?: number;
    original?: boolean;
  } = {}
) {
  await db.query(
    "INSERT INTO eligibility.booster_monster VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
    [
      key(cards, id),
      String(id),
      cards,
      key(registry, options.type ?? 1),
      options.owner ?? owner,
      options.color ?? 1,
      options.monster ?? 1,
      options.horn ?? 1,
      options.glitter ?? 0,
      options.original ?? sequence === 0,
      options.burned ?? false
    ]
  );
  if (sequence !== null)
    await db.query("INSERT INTO eligibility.booster_card_facts VALUES($1,$2)", [
      key(cards, id),
      sequence
    ]);
}
it("counts all portals in one aggregate; matches wraparound, exact endpoints, originals and trait gates", async () => {
  for (const [id, seq] of [260, 263, 0, 5, 6, 259].entries())
    await card(id + 1, seq);
  await portal(2, 0, 1, true);
  await portal(3, 0, 100, false, true);
  await portal(4, 0, 100, false, false, true);
  await portal(5, 260, 1);
  await portal(6, 0, 100, false, false, false, true);
  await card(7, 3, { glitter: 1, horn: 2 });
  const response = await request("1,2,3,4,5,6");
  expect(response.status).toBe(200);
  expect(
    (await response.json()).items.map((x: { count: number }) => x.count)
  ).toEqual([5, 1, 1, 1, 1, 0]);
  expect(
    query.mock.calls.filter(([sql]) => sql.startsWith("WITH config"))
  ).toHaveLength(1);
});
it("excludes wrong owner, burned, unsupported pack, missing facts, wrong traits and pending spells", async () => {
  await card(1, 0);
  await card(2, 1, { owner: addr(8) });
  await card(3, 1, { burned: true });
  await card(4, null);
  await db.query("INSERT INTO eligibility.booster_type VALUES($1,'2',$2,$3)", [
    key(registry, 2),
    registry,
    engine
  ]);
  await card(5, 1, { type: "2" });
  await card(6, 1, { color: 2 });
  await card(7, 1, { monster: 2 });
  await card(8, 1);
  await db.query(
    "INSERT INTO eligibility.portal_eligibility_pending VALUES($1,'9')",
    [key(grading, 8)]
  );
  expect((await (await request()).json()).items[0].count).toBe(1);
  // Completion and transfer become visible on the next indexed read.
  await db.exec("DELETE FROM eligibility.portal_eligibility_pending");
  expect((await (await request()).json()).items[0].count).toBe(2);
  await db.query(
    "UPDATE eligibility.booster_monster SET owner=$1 WHERE id=$2",
    [addr(8), key(cards, 1)]
  );
  expect((await (await request()).json()).items[0].count).toBe(1);
});
it("keeps known empty wallets distinct from unknown portals, deployments and unavailable indexes", async () => {
  expect((await (await request()).json()).items[0].count).toBe(0);
  expect((await request("2")).status).toBe(503);
  ready = false;
  expect((await request()).status).toBe(503);
  ready = true;
  await db.exec("DELETE FROM eligibility.portal_eligibility_config");
  expect((await request()).status).toBe(503);
});
it("refuses an old source manifest or partially indexed block", async () => {
  await db.exec(
    "UPDATE eligibility.canonical_event SET block_number=101 WHERE source_id='portals:8453:grading'"
  );
  expect((await request()).status).toBe(503);
  await db.exec(
    "UPDATE eligibility.canonical_event SET block_number=100; DELETE FROM eligibility.indexer_source WHERE id='boosters:boostermonsters'"
  );
  expect((await request()).status).toBe(503);
});
it("validates inputs before opening a connection and releases failed snapshots", async () => {
  for (const ids of [
    "",
    "0",
    "01",
    "1,1",
    "1,2,3,4,5,6,7,8,9,10,11,12",
    "1');DROP TABLE x;--"
  ])
    expect((await request(ids)).status).toBe(400);
  expect((await request("1", "invalid")).status).toBe(400);
  expect(pool.connect).not.toHaveBeenCalled();
  ready = false;
  expect((await request()).status).toBe(503);
  expect(client.release).toHaveBeenCalled();
});
it("bounds work to one wallet even with a large unrelated collection", async () => {
  await db.query(
    `INSERT INTO eligibility.booster_monster
    SELECT 'other:'||n,n::text,$1,$2,$3,1,1,1,0,false,false FROM generate_series(1,100000) n`,
    [cards, key(registry, 1), addr(8)]
  );
  await db.query(
    `INSERT INTO eligibility.booster_monster
    SELECT '8453:'||$1||':'||n,n::text,$1,$2,$3,1,1,1,0,false,false FROM generate_series(100001,110000) n`,
    [cards, key(registry, 1), owner]
  );
  await db.query(
    `INSERT INTO eligibility.booster_card_facts SELECT id,1 FROM eligibility.booster_monster WHERE owner=$1`,
    [owner]
  );
  for (let i = 2; i <= 11; i++) await portal(i);
  await db.exec("ANALYZE eligibility.booster_monster");
  const started = performance.now();
  const result = await readPortalCardCounts(
    client as never,
    "eligibility",
    deployment as never,
    {
      owner,
      grading,
      collection,
      portalIds: Array.from({ length: 11 }, (_, i) => String(i + 1))
    }
  );
  expect(result.every((row) => row.count === 10000)).toBe(true);
  const duration = performance.now() - started;
  process.stdout.write(
    `Eligibility aggregate: 10,000 wallet cards / 110,000 total / 11 portals: ${Math.round(duration)}ms (PGlite)\n`
  );
  const call = query.mock.calls
    .filter(([sql]) => sql.startsWith("WITH config"))
    .at(-1)!;
  const plan = await db.query<{ "QUERY PLAN": string }>(
    "EXPLAIN " + call[0],
    call[1]
  );
  expect(plan.rows.map((row) => row["QUERY PLAN"]).join("\n")).toContain(
    "owner_idx"
  );
}, 20000);

it("excludes completed grades across portals and owners while keeping first-time cards", async () => {
  await card(1, 0);
  await card(2, 0);
  await card(3, 0);
  await card(4, 0);
  for (const [id, version, deploymentKey] of [
    [1, "1", `8453:${collection}:${grading}`],
    [2, "3", `8453:${collection}:${grading}`],
    [3, null, `8453:${collection}:${grading}`],
    [4, "1", `8453:${collection}:${addr(9)}`]
  ]) {
    await db.query("INSERT INTO eligibility.portal_projection VALUES($1,$2)", [
      `${deploymentKey}:request:${id}`,
      JSON.stringify({
        token_id: String(id),
        completed_version: version,
        submitter: addr(8),
        portal_id: "99"
      })
    ]);
  }
  const response = await request();
  expect(response.status).toBe(200);
  expect((await response.json()).items[0].count).toBe(2);
});

async function enableEvolution() {
  for (const [id, address, event] of [
    ["evolution:8453:cards", cards, "FusionMinted"],
    ["evolution:8453:adventures", addr(8), "AdventureRequested"],
    ["evolution:8453:evolution", addr(9), "EvolutionRequested"]
  ])
    await db.query("INSERT INTO eligibility.indexer_source VALUES($1,$2)", [
      id,
      JSON.stringify({ address, enabled: true, events: [event] })
    ]);
}
async function evolutionCard(id: number, value: Record<string, unknown>) {
  await db.query(
    "INSERT INTO eligibility.evolution_projection VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET value=excluded.value",
    [
      `8453:${addr(9)}:card:${id}`,
      JSON.stringify({ tokenId: String(id), owner, burned: false, ...value })
    ]
  );
}
it("counts fusion ancestry with one joint witness, original eligibility and no duplicate NFT counts", async () => {
  await enableEvolution();
  await card(1, 0, { burned: true });
  await card(2, 1, { burned: true, color: 2, monster: 2, glitter: 1, horn: 2 });
  await evolutionCard(1000, { level: 1, parentA: "1", parentB: "2" });
  await portal(2, 0, 1, true);
  await portal(3, 0, 264, false, true, true);
  const counts = async () =>
    (await (await request("1,2,3")).json()).items.map(
      (x: { count: number }) => x.count
    );
  // The shiny blue aqua cannot lend its glitter/horn to the plain red dragon.
  expect(await counts()).toEqual([1, 1, 0]);
  await card(3, 260, { burned: true, glitter: 1, horn: 2 });
  await card(4, 261, { burned: true, glitter: 1, horn: 2 });
  await evolutionCard(1000, {
    level: 1,
    parentA: "1",
    parentB: "2",
    burned: true,
    owner: null
  });
  await evolutionCard(1001, {
    level: 1,
    parentA: "3",
    parentB: "4",
    burned: true,
    owner: null
  });
  await evolutionCard(2000, { level: 2, parentA: "1000", parentB: "1001" });
  // Both shiny ancestors match; the four-card result still counts once.
  expect(await counts()).toEqual([1, 1, 1]);
  await evolutionCard(2000, {
    level: 2,
    parentA: "1000",
    parentB: "1001",
    owner: addr(8)
  });
  expect(await counts()).toEqual([0, 0, 0]);
});
it("excludes reserved, pending and graded fusions and reserved base cards", async () => {
  await enableEvolution();
  await card(1, 0, { burned: true });
  await card(2, 1, { burned: true });
  await card(3, 2);
  const fusion = { level: 1, parentA: "1", parentB: "2" };
  await evolutionCard(1000, fusion);
  const count = async () => (await (await request()).json()).items[0].count;
  expect(await count()).toBe(2);
  await evolutionCard(1000, { ...fusion, reservedBy: addr(9) });
  await evolutionCard(3, { reservedBy: addr(8) });
  expect(await count()).toBe(0);
  await evolutionCard(1000, fusion);
  await db.query(
    "INSERT INTO eligibility.portal_eligibility_pending VALUES($1,'8')",
    [key(grading, 1000)]
  );
  expect(await count()).toBe(0);
  await db.exec("DELETE FROM eligibility.portal_eligibility_pending");
  await db.query("INSERT INTO eligibility.portal_projection VALUES($1,$2)", [
    `8453:${collection}:${grading}:request:8`,
    JSON.stringify({ token_id: "1000", completed_version: "1" })
  ]);
  expect(await count()).toBe(0);
});
it("refuses partial or partially processed evolution source coverage", async () => {
  await enableEvolution();
  await db.query("INSERT INTO eligibility.canonical_event VALUES($1,101,0,0)", [
    "evolution:8453:evolution"
  ]);
  expect((await request()).status).toBe(503);
  await db.query("DELETE FROM eligibility.canonical_event WHERE source_id=$1", [
    "evolution:8453:evolution"
  ]);
  await db.query("DELETE FROM eligibility.indexer_source WHERE id=$1", [
    "evolution:8453:cards"
  ]);
  expect((await request()).status).toBe(503);
});

const pickerRequest = (params = "") =>
  app.request(
    `/v1/boosters/portal-cards?owner=${owner}&grading=${grading}&collection=${collection}${params}`
  );
it("lists only available owned cards, with gates from the same indexed snapshot", async () => {
  await card(1, 260);
  await card(2, 20);
  await card(3, 260, { owner: addr(8) });
  await card(4, 260, { burned: true });
  await card(5, 260);
  await card(6, 260);
  await db.query(
    "INSERT INTO eligibility.portal_eligibility_pending VALUES($1,'1')",
    [key(grading, 5)]
  );
  await db.query("INSERT INTO eligibility.portal_projection VALUES($1,$2)", [
    `8453:${collection}:${grading}:request:1`,
    { token_id: "6", completed_version: "1" }
  ]);
  const response = await pickerRequest("&portalIds=1");
  expect(response.status).toBe(200);
  const page = await response.json();
  expect(page.items.map((c: { tokenId: string }) => c.tokenId)).toEqual([
    "1",
    "2"
  ]);
  expect(page.items[0].sources).toEqual([
    { tokenId: "1", packId: "1", known: true, matchingPortals: ["1"] }
  ]);
  expect(page.items[1].sources[0].matchingPortals).toEqual([]);
  expect(page.referencePackId).toBe("1");
  expect(page.nextCursor).toBeNull();
});
it("paginates available cards numerically and supports an exact card lookup", async () => {
  for (let id = 1; id <= 14; id++) await card(id, 260);
  const page = await (await pickerRequest()).json();
  expect(page.items.map((c: { tokenId: string }) => c.tokenId)).toEqual(
    Array.from({ length: 12 }, (_, i) => String(i + 1))
  );
  expect(page.nextCursor).toBe("12");
  const next = await (await pickerRequest("&after=12")).json();
  expect(next.items.map((c: { tokenId: string }) => c.tokenId)).toEqual([
    "13",
    "14"
  ]);
  expect(next.nextCursor).toBeNull();
  const exact = await (await pickerRequest("&tokenId=14")).json();
  expect(exact.items.map((c: { tokenId: string }) => c.tokenId)).toEqual([
    "14"
  ]);
});
it("preserves unknown facts and other pack types for explicit compatibility resolution", async () => {
  await db.query("INSERT INTO eligibility.booster_type VALUES($1,'2',$2,$3)", [
    key(registry, 2),
    registry,
    engine
  ]);
  await card(1, 260, { type: "2" });
  await card(2, null);
  const page = await (await pickerRequest()).json();
  expect(page.items[0].sources[0]).toMatchObject({ packId: "2", known: true });
  expect(page.items[1].sources[0].known).toBe(false);
});
it("reads fusion and singularity sources without requiring burned parents to be owned", async () => {
  await enableEvolution();
  await card(1, 260, { burned: true });
  await card(2, 20, { burned: true });
  await evolutionCard(100, {
    owner,
    burned: false,
    level: 3,
    parentA: "1",
    parentB: "2",
    sources: ["1", "2", "0", "0"],
    sourceCount: 2
  });
  const response = await pickerRequest("&portalIds=1");
  expect(response.status).toBe(200);
  const page = await response.json();
  expect(page.items).toEqual([
    {
      tokenId: "100",
      level: 3,
      sources: [
        { tokenId: "1", packId: "1", known: true, matchingPortals: ["1"] },
        { tokenId: "2", packId: "1", known: true, matchingPortals: [] }
      ]
    }
  ]);
});
it("excludes reserved and pending evolution/adventure cards and updates after transfers", async () => {
  await enableEvolution();
  for (let id = 1; id <= 4; id++) await card(id, 260);
  await evolutionCard(1, { reservedBy: addr(8) });
  await evolutionCard(2, { pendingAdventure: "5" });
  await evolutionCard(3, { pendingEvolution: "6" });
  const page = await (await pickerRequest()).json();
  expect(page.items.map((c: { tokenId: string }) => c.tokenId)).toEqual(["4"]);
  await db.query(
    "UPDATE eligibility.booster_monster SET owner=$1 WHERE token_id='4'",
    [addr(8)]
  );
  expect((await (await pickerRequest()).json()).items).toEqual([]);
});
it("fails closed for missing projections, unprocessed blocks and invalid cursors", async () => {
  for (const params of [
    "&after=-1",
    "&after=abc",
    "&tokenId=0",
    "&portalIds=1,1"
  ]) {
    expect((await pickerRequest(params)).status).toBe(400);
  }
  expect((await pickerRequest("&portalIds=99")).status).toBe(503);
  ready = false;
  expect((await pickerRequest()).status).toBe(503);
  ready = true;
  await db.query("UPDATE eligibility.canonical_event SET block_number=101");
  expect((await pickerRequest()).status).toBe(503);
  await db.query("UPDATE eligibility.canonical_event SET block_number=100");
  await db.query("DELETE FROM eligibility.portal_eligibility_config");
  expect((await pickerRequest()).status).toBe(503);
});
it("never combines traits from different fusion sources or matches retired portals", async () => {
  await enableEvolution();
  await portal(2, 260, 10, false, true, true);
  await portal(3, 260, 10, false, false, false, true);
  await card(1, 260, { burned: true, glitter: 1, horn: 1 });
  await card(2, 260, { burned: true, glitter: 0, horn: 2 });
  await evolutionCard(100, {
    level: 1,
    sources: ["1", "2", "0", "0"],
    sourceCount: 2
  });
  const page = await (await pickerRequest("&portalIds=1,2,3")).json();
  expect(
    page.items[0].sources.map(
      (s: { matchingPortals: string[] }) => s.matchingPortals
    )
  ).toEqual([["1"], ["1"]]);
  await evolutionCard(100, {
    owner: addr(8),
    level: 1,
    sources: ["1", "2", "0", "0"],
    sourceCount: 2
  });
  expect((await (await pickerRequest()).json()).items).toEqual([]);
});

async function monsterGrading(id = 1) {
  const response = await app.request(`/v1/boosters/monsters/${cards}/${id}`);
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  const { item } = await response.json();
  expect(item.tokenId).toBe(String(id));
  return item.grading;
}
it("includes grading in card details, scoped to this deployment and independent of artwork version", async () => {
  await card(1, 0);
  await card(2, 1, { burned: true });
  await card(3, null);
  const available = {
    chainId: 8453,
    grading,
    cards,
    canGrade: true,
    completed: false,
    evolution: null,
    evolutionMetadataHash: null
  };
  expect(await monsterGrading()).toEqual(available);
  expect(await monsterGrading(2)).toMatchObject({ canGrade: false });
  expect(await monsterGrading(3)).toMatchObject({ canGrade: false });
  await db.query(
    "INSERT INTO eligibility.portal_eligibility_pending VALUES($1,'9')",
    [key(grading, 1)]
  );
  expect(await monsterGrading()).toMatchObject({
    canGrade: false,
    completed: false
  });
  await db.query("DELETE FROM eligibility.portal_eligibility_pending");
  await enableEvolution();
  const metadataHash = "0x" + "a".repeat(64);
  await evolutionCard(1, { artVersion: "1", metadataHash });
  expect(await monsterGrading()).toEqual({
    ...available,
    evolution: addr(9),
    evolutionMetadataHash: metadataHash
  });
  for (const lock of [
    { reservedBy: addr(8) },
    { pendingAdventure: "8" },
    { pendingEvolution: "2" },
    { transferLocked: true }
  ]) {
    await evolutionCard(1, lock);
    expect(await monsterGrading()).toMatchObject({ canGrade: false });
  }
  await evolutionCard(1, {});
  for (const contract of [addr(7), grading]) {
    await db.query("INSERT INTO eligibility.portal_projection VALUES($1,$2)", [
      `8453:${collection}:${contract}:request:1`,
      JSON.stringify({ token_id: "1", completed_version: "2" })
    ]);
    expect(await monsterGrading()).toMatchObject({
      canGrade: contract !== grading,
      completed: contract === grading
    });
  }
});
it("keeps card details without guessing eligibility when the grading index is missing or ahead", async () => {
  await card(1, 0);
  await db.exec(
    "UPDATE eligibility.canonical_event SET block_number=101 WHERE source_id='portals:8453:grading'"
  );
  expect(await monsterGrading()).toBeNull();
  await db.exec(
    "UPDATE eligibility.canonical_event SET block_number=100; DELETE FROM eligibility.portal_eligibility_config"
  );
  expect(await monsterGrading()).toBeNull();
  await db.exec(
    "DELETE FROM eligibility.indexer_source WHERE id='portals:8453:grading'"
  );
  expect(await monsterGrading()).toBeNull();
});
