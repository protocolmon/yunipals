import { PGlite } from "@electric-sql/pglite";
import { Hono } from "hono";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi
} from "vitest";
import { registerBoosterRoutes } from "../lib/api/booster-routes.js";
const addr = (n: number) => `0x${String(n).repeat(40)}`;
const engine = addr(1),
  collection = addr(2),
  registry = addr(3),
  wrapper = addr(4),
  owner = addr(5);
const hash = `0x${"a".repeat(64)}`,
  blockHash = `0x${"b".repeat(64)}`,
  rule = `0x${"c".repeat(64)}`;
const db = new PGlite();
const app = new Hono();
let ready = true;
registerBoosterRoutes(app, {
  schemaName: "openings",
  pool: {
    query: (sql: string, values?: unknown[]) => db.query(sql, values)
  } as never,
  readSnapshot: async () =>
    ready
      ? {
          ready: true,
          indexedBlock: "100",
          indexedBlockHash: null,
          indexedTimestamp: "1800000000",
          requestsPaused: false,
          buildId: "fixture",
          lastBoosterEvent: null
        }
      : { ready: false, reason: "booster_index_catching_up" }
});
const url = `/v1/boosters/transactions/${engine}/${hash}`;
beforeAll(async () =>
  db.exec(`CREATE SCHEMA openings;
CREATE TABLE openings.booster_request(id text PRIMARY KEY,engine text,wrapper text,request_id text,original_key text,payer text,quantity integer,opening boolean,paid text,rule_hash text,callback_gas integer,status text,seed text,requested_at bigint,received_at bigint,transaction_hash text,recipient text);
CREATE TABLE openings.booster_event(id text PRIMARY KEY,address text,name text,args text,block_number bigint,block_hash text,timestamp bigint,transaction_hash text,log_index integer);`)
);
beforeEach(async () => {
  for (const [k, v] of Object.entries({
    BOOSTER_ENGINE: engine,
    BOOSTER_MONSTERS: collection,
    BOOSTER_REGISTRY: registry,
    BOOSTER_WRAPPER: wrapper,
    BOOSTER_DEPLOYMENT_BLOCK: "1"
  }))
    vi.stubEnv(k, v);
  ready = true;
  await db.exec("TRUNCATE openings.booster_request,openings.booster_event");
  for (const [index, id] of ["9", "250", "31"].entries()) {
    const args = {
      requestId: id,
      originalId: String(index + 1),
      packTypeId: "2",
      payer: owner,
      quantity: 1,
      opening: true,
      paid: "100",
      ruleHash: rule,
      callbackGas: 900000
    };
    await db.query(
      `INSERT INTO openings.booster_request VALUES ($1,$2,$3,$4,$5,$6,1,true,'100',$7,900000,$8,NULL,90,NULL,$9,NULL)`,
      [
        `8453:${engine}:${id}`,
        engine,
        wrapper,
        id,
        `8453:${collection}:${index + 1}`,
        owner,
        rule,
        ["completed", "pending", "forfeited"][index],
        hash
      ]
    );
    await db.query(
      `INSERT INTO openings.booster_event VALUES($1,$2,'RequestCreated',$3,90,$4,90,$5,$6)`,
      [String(index), engine, JSON.stringify(args), blockHash, hash, index]
    );
  }
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => db.close());
it("returns the complete transaction group in log order, including unfinished and forfeited requests", async () => {
  const response = await app.request(url);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const data = await response.json();
  expect(data.items.map((r: { requestId: string }) => r.requestId)).toEqual([
    "9",
    "250",
    "31"
  ]);
  expect(data.items.map((r: { status: string }) => r.status)).toEqual([
    "completed",
    "pending",
    "forfeited"
  ]);
  expect(data.items[0]).toMatchObject({
    packTypeId: "2",
    blockNumber: "90",
    blockHash,
    logIndex: 0,
    transactionHash: hash
  });
});
it("does not mix another engine or transaction into the group", async () => {
  await db.query(
    "UPDATE openings.booster_event SET transaction_hash=$1 WHERE id='1'",
    [`0x${"d".repeat(64)}`]
  );
  const data = await (await app.request(url)).json();
  expect(data.items).toHaveLength(2);
  expect((await app.request(url.replace(engine, addr(8)))).status).toBe(400);
});
it("returns missing for an unknown transaction and rejects malformed identities", async () => {
  expect(
    (await app.request(url.replace(hash, `0x${"f".repeat(64)}`))).status
  ).toBe(404);
  expect((await app.request(url.replace(hash, "nope"))).status).toBe(400);
});
it.each([
  "DELETE FROM openings.booster_request WHERE request_id='250'",
  "UPDATE openings.booster_request SET quantity=2 WHERE request_id='250'",
  "UPDATE openings.booster_event SET block_number=101 WHERE id='1'",
  `UPDATE openings.booster_event SET block_hash='0x${"d".repeat(64)}' WHERE id='1'`
])("never serves a partial or inconsistent group: %s", async (sql) => {
  await db.exec(sql);
  expect((await app.request(url)).status).toBe(503);
});
it("fails clearly while the index is unready", async () => {
  ready = false;
  expect((await app.request(url)).status).toBe(503);
});
