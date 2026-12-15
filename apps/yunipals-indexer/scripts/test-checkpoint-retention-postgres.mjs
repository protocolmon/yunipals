import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { http, toHex, zeroAddress } from "viem";
import { bsc } from "viem/chains";

import { retainCheckpointCache } from "../lib/offchain/checkpoint-retention.ts";
import { ensurePerformanceIndexes } from "../lib/offchain/api-indexes.ts";

// No external database, network listener, or live RPC. Exercise the installed
// Ponder version, including its real migrations and interval decoder.
const entry = import.meta.resolve("ponder");
const internal = (path) => import(new URL("./" + path + ".js", entry));
const { createQB } = await internal("database/queryBuilder");
const { createSyncStore } = await internal("sync-store/index");
const schema = await internal("sync-store/schema");
const { buildMigrationProvider } = await internal("sync-store/migrations");
const { createHistoricalSync } = await internal("sync-historical/index");
const { createRpc } = await internal("rpc/index");
const { createLogger } = await internal("internal/logger");
const { MetricsService } = await internal("internal/metrics");
const { createShutdown } = await internal("internal/shutdown");
const { defaultBlockFilterInclude } = await internal("runtime/filter");
const { getRequiredIntervalsWithFilters } = await internal("runtime/index");
const { Kysely, Migrator, PostgresDialect, WithSchemaPlugin } =
  createRequire(entry)("kysely");
const common = {
  logger: createLogger({ level: "silent", mode: "json" }),
  metrics: new MetricsService(),
  shutdown: createShutdown(),
  options: {
    databaseMaxQueryParameters: 16000,
    factoryAddressCountThreshold: 1000
  }
};
const chainId = 56;
const filter = {
  type: "block",
  chainId,
  sourceId: "Checkpoint",
  interval: 1,
  offset: 0,
  fromBlock: 1,
  hasTransactionReceipt: false,
  include: defaultBlockFilterInclude
};
const filters = [filter];
const hash = (n) => toHex(n, { size: 32 });
function block(n) {
  return {
    number: toHex(n),
    timestamp: toHex(1600000000 + n),
    hash: hash(n),
    parentHash: hash(n - 1),
    logsBloom: "0x" + "00".repeat(256),
    miner: zeroAddress,
    gasUsed: "0x0",
    gasLimit: "0x1",
    stateRoot: hash(0),
    receiptsRoot: hash(0),
    transactionsRoot: hash(0),
    size: "0x1",
    difficulty: "0x0",
    extraData: "0x",
    transactions: []
  };
}
const calls = [];
const chain = {
  id: chainId,
  name: "bnb",
  viemChain: bsc,
  finalityBlockCount: 20,
  rpc: http("http://fixture.invalid", {
    retryCount: 0,
    fetchFn: async (input, init) => {
      const call = await (
        input instanceof Request ? input : new Request(input, init)
      ).json();
      assert.equal(call.method, "eth_getBlockByNumber");
      const n = Number(BigInt(call.params[0]));
      calls.push(n);
      return Response.json({ jsonrpc: "2.0", id: call.id, result: block(n) });
    }
  })
};
const store = (client) =>
  createSyncStore({
    common,
    qb: createQB(drizzle(client, { schema, casing: "snake_case" }), { common })
  });

async function migrate(connection) {
  const db = new Kysely({
    dialect: new PostgresDialect({ pool: new pg.Pool(connection) }),
    plugins: [new WithSchemaPlugin("ponder_sync")]
  });
  try {
    await db.schema.createSchema("ponder_sync").ifNotExists().execute();
    const result = await new Migrator({
      db,
      provider: buildMigrationProvider(common.logger),
      migrationTableSchema: "ponder_sync"
    }).migrateToLatest();
    if (result.error) throw result.error;
  } finally {
    await db.destroy();
  }
}
async function exercise(client, connection) {
  await client.query(`CREATE SCHEMA metadata;
 CREATE TABLE metadata.token_search(collection text, token_id bigint, lifecycle integer, rarity_points numeric, rarity_points_capped numeric, metadata_available boolean)`);
  await ensurePerformanceIndexes(client, "concurrent");
  await client.query(`CREATE TABLE metadata.token_search_build (LIKE metadata.token_search INCLUDING ALL);
 DROP TABLE metadata.token_search;
 ALTER TABLE metadata.token_search_build RENAME TO token_search`);
  await ensurePerformanceIndexes(client, "offline");
  assert.equal(
    (
      await client.query(
        "SELECT count(*)::int AS n FROM pg_index WHERE indrelid='metadata.token_search'::regclass"
      )
    ).rows[0].n,
    8
  );

  const sync = store(client);
  const heights = [1, 2, 3, 4, 5, 9, 10, 11, 12];
  await sync.insertBlocks({ chainId, blocks: heights.map(block) });
  await sync.insertIntervals({
    chainId,
    factoryIntervals: [],
    intervals: [
      { filter, interval: [1, 5] },
      { filter, interval: [9, 12] }
    ]
  });
  await client.query(`CREATE SCHEMA app;
 CREATE TABLE app._ponder_checkpoint(chain_id bigint,safe_checkpoint text);
 INSERT INTO app._ponder_checkpoint VALUES (56,'1700000000'||lpad('56',16,'0')||lpad('10000',16,'0')||repeat('0',33));
 CREATE SCHEMA old;
 CREATE TABLE old._ponder_checkpoint AS TABLE app._ponder_checkpoint;
 INSERT INTO ponder_sync.logs(chain_id,block_number,log_index,transaction_index,block_hash,transaction_hash,address,data)
 VALUES(56,2,0,0,'0x02','0x03','0x04','0x');
 INSERT INTO ponder_sync.rpc_request_results(chain_id,block_number,request_hash,result) VALUES(56,3,'fixture','{}');
 INSERT INTO ponder_sync.intervals VALUES('log_56_test',56,'{[1,13]}')`);
  const numbers = async () =>
    (
      await client.query(
        "SELECT number::int AS n FROM ponder_sync.blocks ORDER BY number"
      )
    ).rows.map((r) => r.n);
  const options = { chain: 56, batch: 5 };
  const preview = () => retainCheckpointCache(client, options);
  const apply = (digest) =>
    retainCheckpointCache(client, { ...options, apply: digest });
  const plan = await preview();
  assert.equal(plan.eligible, 3);
  assert.equal(plan.protected, 2);
  assert.equal(plan.retainFrom, 9);
  assert.deepEqual(await numbers(), heights);
  await assert.rejects(apply("stale"), /stale/);
  const reader = new pg.Client(connection);
  await reader.connect();
  try {
    await assert.rejects(apply(plan.digest), /Offline/);
  } finally {
    await reader.end();
  }
  await client.query(
    "UPDATE old._ponder_checkpoint SET safe_checkpoint=overlay(safe_checkpoint placing '1500000000' from 1 for 10)"
  );
  assert.equal((await preview()).eligible, 0);
  await assert.rejects(apply(plan.digest), /stale/);
  await client.query(
    "UPDATE old._ponder_checkpoint SET safe_checkpoint=(SELECT safe_checkpoint FROM app._ponder_checkpoint)"
  );
  await client.query(
    "ALTER TABLE ponder_sync.intervals ADD CONSTRAINT fail_clip CHECK (lower(blocks)=1)"
  );
  await assert.rejects(apply(plan.digest), /fail_clip/);
  assert.deepEqual(await numbers(), heights);
  await client.query(
    "ALTER TABLE ponder_sync.intervals DROP CONSTRAINT fail_clip"
  );
  await apply(plan.digest);
  assert.deepEqual(await numbers(), [2, 3, 9, 10, 11, 12]);
  assert.equal(
    (
      await client.query(
        "SELECT blocks::text AS b FROM ponder_sync.intervals WHERE fragment_id='log_56_test'"
      )
    ).rows[0].b,
    "{[1,13]}"
  );
  const snapshot = await preview();
  assert.equal(snapshot.eligible, 3);
  assert.equal(snapshot.retainFrom, 12);
  await client.query(
    "UPDATE ponder_sync.blocks SET timestamp=extract(epoch FROM now())::bigint WHERE number=10"
  );
  await assert.rejects(preview(), /Missing recovery predecessor/);
  await client.query(
    "UPDATE ponder_sync.blocks SET timestamp=1699960000 WHERE number=10"
  );
  assert.equal((await preview()).retainFrom, 10);
  await client.query(
    "UPDATE ponder_sync.blocks SET timestamp=1600000010 WHERE number=10"
  );
  await client.query(
    "INSERT INTO ponder_sync.intervals VALUES('block_56_2_0',56,'{[9,13]}')"
  );
  await assert.rejects(preview(), /Unsupported/);
  await client.query(
    "DELETE FROM ponder_sync.intervals WHERE fragment_id='block_56_2_0'"
  );
  // Open a fresh pool so replay cannot reuse any in-memory interval state.
  const pool = new pg.Pool(connection);
  try {
    const restarted = store(pool);
    const required = async (interval) =>
      getRequiredIntervalsWithFilters({
        filters,
        interval,
        cachedIntervals: await restarted.getIntervals({ filters })
      });
    assert.deepEqual((await required([9, 12])).intervals, []);
    const interval = [1, 5];
    const missing = await required(interval);
    assert.deepEqual(
      missing.intervals.map((x) => x.interval),
      [interval]
    );
    const rpc = createRpc({ common, chain, concurrency: 2 });
    const replay = createHistoricalSync({
      common,
      chain,
      rpc,
      childAddresses: new Map()
    });
    const args = {
      interval,
      requiredIntervals: missing.intervals,
      requiredFactoryIntervals: missing.factoryIntervals,
      syncStore: restarted
    };
    const logs = await replay.syncBlockRangeData(args);
    await replay.syncBlockData({ ...args, logs });
    await restarted.insertIntervals({
      chainId,
      intervals: missing.intervals,
      factoryIntervals: missing.factoryIntervals
    });
    assert.deepEqual(
      calls.sort((a, b) => a - b),
      [1, 2, 3, 4, 5]
    );
    assert.deepEqual(await numbers(), heights);
    assert.deepEqual((await required(interval)).intervals, []);
    assert.equal(
      (
        await restarted.getSafeCrashRecoveryBlock({
          chainId,
          timestamp: 1600000012
        })
      ).number,
      11n
    );
  } finally {
    await pool.end();
  }
  const partial = await retainCheckpointCache(client, {
    chain: chainId,
    batch: 1
  });
  assert.equal(partial.retainFrom, 2);
  await retainCheckpointCache(client, {
    chain: chainId,
    batch: 1,
    apply: partial.digest
  });
  assert.deepEqual(
    (await sync.getIntervals({ filters })).get(filter)[0].intervals,
    [
      [2, 5],
      [9, 12]
    ]
  );
  await client.query("DELETE FROM ponder_sync.blocks WHERE number=4");
  await assert.rejects(preview(), /gap/);
  console.log(
    "Verified index reuse, protected headers, transaction rollback, restart and RPC replay."
  );
}

// A private socket under a fresh directory is the only connection target.
const bin = execFileSync("pg_config", ["--bindir"], {
  encoding: "utf8"
}).trim();
const temporary = tmpdir();
assert.match(
  temporary,
  /^\/[a-zA-Z0-9._/-]+$/,
  "Use a simple absolute temporary directory"
);
const root = await mkdtemp(join(temporary, "checkpoint-replay-"));
const data = join(root, "data");
const admin = process.getuid() === 0;
function run(name, ...args) {
  const command = [join(bin, name), ...args];
  if (admin) command.unshift("runuser", "-u", "postgres", "--");
  execFileSync(command[0], command.slice(1), {
    cwd: root,
    env: { PATH: process.env.PATH, LANG: "C" },
    stdio: "pipe"
  });
}
let started = false;
try {
  if (admin) execFileSync("chown", ["postgres", root]);
  run(
    "initdb",
    "-D",
    data,
    "-U",
    "postgres",
    "-A",
    "trust",
    "--no-sync",
    "--encoding=UTF8"
  );
  run(
    "pg_ctl",
    "-D",
    data,
    "-l",
    join(root, "server.log"),
    "-o",
    `-h '' -k ${root} -p 54817`,
    "-w",
    "start"
  );
  started = true;
  const connection = {
    host: root,
    port: 54817,
    user: "postgres",
    database: "postgres",
    connectionTimeoutMillis: 5000
  };
  await migrate(connection);
  const client = new pg.Client(connection);
  await client.connect();
  try {
    await exercise(client, connection);
  } finally {
    await client.end();
  }
} finally {
  await common.shutdown.kill();
  if (started) run("pg_ctl", "-D", data, "-m", "fast", "-w", "stop");
  await rm(root, { recursive: true });
}
