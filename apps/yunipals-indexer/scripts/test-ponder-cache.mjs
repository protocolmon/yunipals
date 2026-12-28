import assert from "node:assert/strict";
import pg from "pg";

import { migrateIndexerControl } from "../lib/unified/control-schema.ts";
import { maintain } from "./ponder-cache/maintenance.ts";
import { testIncremental } from "./test-ponder-incremental.mjs";

// test:ponder:postgres installs the real patched Ponder schema. Clone that
// disposable fixture so no test mutates a schema used by another suite.
const url = new URL(process.env.PONDER_DEPENDENCY_TEST_DATABASE_URL);
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
assert.equal(url.search, "");
assert.equal(url.pathname, "/yunipals_ponder_dependency_test");
const database = "yunipals_ponder_cache_test";
const admin = new pg.Client({ connectionString: url.toString() });
await admin.connect();
await admin.query(
  "CREATE DATABASE yunipals_ponder_cache_test TEMPLATE yunipals_ponder_dependency_test"
);
url.pathname = "/" + database;
const connectionString = url.toString();
const db = new pg.Pool({ connectionString });
const query = async (sql) => (await db.query(sql)).rows;
const scalar = async (sql) => Object.values((await query(sql))[0])[0];
const run = (operation, opts = {}) =>
  maintain(
    {
      database,
      marketDatabase: database,
      schema: "dependency_check",
      readSchema: "cache_read",
      backupVerified: true,
      writersPaused: true,
      acceptRelease: true,
      availableGiB: 50,
      operation,
      ...opts
    },
    connectionString,
    connectionString
  );

const insert = (start, end) => `INSERT INTO ponder_sync.blocks
  (chain_id,difficulty,extra_data,gas_limit,gas_used,hash,logs_bloom,miner,number,parent_hash,receipts_root,size,state_root,timestamp,transactions_root)
  SELECT id,0,'0x',1,1,'0x'||lpad(to_hex(n),64,'0'),'0x','0x',n,'0x','0x',100,'0x',
    floor(extract(epoch FROM now()))::bigint-CASE WHEN n>=69990 THEN 0 ELSE 20*86400 END,'0x'
  FROM unnest(ARRAY[1,56,137,8453]) id,generate_series(${start},${end}) n;`;
const identity = () =>
  query(
    `SELECT oid,relfilenode,relacl FROM pg_class WHERE oid='ponder_sync.blocks'::regclass`
  );
const intervals = () =>
  query("SELECT * FROM ponder_sync.intervals ORDER BY fragment_id");
const count = () => scalar("SELECT count(*)::int FROM ponder_sync.blocks");

try {
  await migrateIndexerControl(db);
  await db.query(`
   INSERT INTO yunipals_indexer_control.release(id,physical_schema,build_id,manifest_hash,manifest)
     VALUES('test','dependency_check','fixture','fixture','{}');
   INSERT INTO yunipals_indexer_control.active_release(name,release_id,epoch,published_at)
     VALUES('main','test',1,now());
   CREATE SCHEMA yunipals_market;
   CREATE TABLE yunipals_market.sale(chain_id int,block_number numeric,block_hash text,canonical boolean);
   CREATE TABLE yunipals_market.checkpoint(chain_id int,block_number numeric,block_hash text);
   CREATE TABLE yunipals_market.shared_indexer_consumer(chain_id int,cursor jsonb);
   CREATE SCHEMA cache_read;
   CREATE TABLE cache_read.health(ok boolean);
   INSERT INTO cache_read.health VALUES(true);
   CREATE FUNCTION cache_read.source_boundary(chain text)
     RETURNS TABLE(chain_id bigint,ready boolean,release_id text) LANGUAGE sql AS $$
       SELECT CASE chain WHEN 'ethereum' THEN 1 WHEN 'bnb' THEN 56 WHEN 'polygon' THEN 137 ELSE 8453 END::bigint,
         ok,'test'::text FROM cache_read.health
     $$;
   TRUNCATE dependency_check.canonical_event,dependency_check.chain_block,
     dependency_check.chain_checkpoint,dependency_check.transaction_candidate,dependency_check._ponder_checkpoint;
   INSERT INTO dependency_check._ponder_checkpoint
     SELECT id::text,id,cp,cp,cp FROM unnest(ARRAY[1,56,137,8453]) id,
     LATERAL (SELECT '1700000000'||lpad(id::text,16,'0')||lpad('68000',16,'0')||repeat('0',33) cp) c;
   CREATE SCHEMA earlier_release;
   CREATE TABLE earlier_release._ponder_checkpoint AS
     SELECT chain_id,replace(safe_checkpoint,'68000','55000') safe_checkpoint,
       finalized_checkpoint,latest_checkpoint FROM dependency_check._ponder_checkpoint;
   ${insert(50000, 70000)}
   GRANT SELECT, INSERT, UPDATE, DELETE ON ponder_sync.blocks TO pg_read_all_data;
   INSERT INTO ponder_sync.intervals
     SELECT 'block_'||id||'_1_0',id,'{[50000,70000]}'::nummultirange FROM unnest(ARRAY[1,56,137,8453]) id;
   INSERT INTO ponder_sync.intervals VALUES('log_56_test',56,'{[50000,70000]}');
   INSERT INTO ponder_sync.logs(address,block_hash,block_number,chain_id,data,log_index,transaction_hash,transaction_index)
     SELECT '0x',hash,number,chain_id,'0x',1,'0x',0 FROM ponder_sync.blocks WHERE number=61000 AND chain_id=1;
   INSERT INTO yunipals_market.sale SELECT 56,number,hash,true FROM ponder_sync.blocks WHERE number=61001 AND chain_id=56;
   INSERT INTO yunipals_market.shared_indexer_consumer VALUES (137,'{"completed":{"number":"61002"}}');
 `);
  const original = await identity(),
    before = await intervals(),
    total = await count();
  const plan = await run("plan");
  assert.ok(Number(plan.removed) > 0);
  assert.equal(await count(), total);
  await assert.rejects(run("apply", { backupVerified: false }), /backup/);
  await assert.rejects(run("apply", { writersPaused: false }), /paused/);
  await assert.rejects(run("apply", { database: "other" }), /mismatch/);
  await assert.rejects(run("apply", { availableGiB: 1 }), /space/);
  await db.query("UPDATE ponder_sync.logs SET block_hash='bad'");
  await assert.rejects(run("apply"), /hash mismatch/);
  await db.query(
    "UPDATE ponder_sync.logs SET block_hash=(SELECT hash FROM ponder_sync.blocks WHERE number=61000 AND chain_id=1)"
  );
  // Make the last header before a different chain's recovery timestamp
  // eligible by age. Compaction must refuse to change that answer.
  await db.query(`UPDATE ponder_sync.blocks SET timestamp=1699999999
    WHERE chain_id=8453 AND number=61050`);
  await assert.rejects(run("apply"), /recovery position/);
  await db.query(`UPDATE ponder_sync.blocks SET timestamp=1700000000
    WHERE chain_id=8453 AND number=61050`);
  await db.query(
    "UPDATE dependency_check._ponder_meta SET value=jsonb_set(value,'{is_locked}','1') WHERE key='app'"
  );
  await assert.rejects(run("apply"), /Stop the unified/);
  await db.query(
    "UPDATE dependency_check._ponder_meta SET value=jsonb_set(value,'{is_locked}','0') WHERE key='app'"
  );
  const reader = await db.connect();
  try {
    await reader.query(
      "BEGIN; LOCK TABLE ponder_sync.blocks IN ACCESS SHARE MODE"
    );
    await assert.rejects(run("apply"), { code: "55P03" });
  } finally {
    await reader.query("ROLLBACK");
    reader.release();
  }
  assert.deepEqual(await identity(), original);
  assert.deepEqual(await intervals(), before);
  assert.equal(
    await scalar("SELECT to_regnamespace('yunipals_cache_rollback')"),
    null
  );
  await run("apply");
  assert.equal(await count(), total - Number(plan.removed));
  assert.equal((await identity())[0].relacl, original[0].relacl);
  assert.equal(
    await scalar(
      "SELECT count(*)::int FROM ponder_sync.blocks WHERE number BETWEEN 61000 AND 61002"
    ),
    3
  );
  assert.equal(
    await scalar(
      "SELECT count(*)::int FROM ponder_sync.blocks WHERE number IN(50000,55000,59096,68000,69999,70000)"
    ),
    24
  );
  assert.equal(
    await scalar(
      "SELECT count(*)::int FROM ponder_sync.intervals WHERE left(fragment_id,6)='block_' AND 61000::numeric <@ blocks"
    ),
    0
  );
  await assert.rejects(
    db.query("DELETE FROM yunipals_cache_rollback.blocks WHERE false"),
    /frozen/
  );
  await assert.rejects(run("apply"), /rollback copy/);
  await run("verify");
  await db.query("UPDATE yunipals_indexer_control.active_release SET epoch=2");
  await assert.rejects(run("release"), /release changed/);
  await db.query("UPDATE yunipals_indexer_control.active_release SET epoch=1");
  await run("rollback");
  assert.deepEqual(await identity(), original);
  assert.deepEqual(await intervals(), before);
  assert.equal(await count(), total);
  await run("apply");
  await db.query(`${insert(70001, 70003)}
   UPDATE ponder_sync.intervals SET blocks=blocks+'{[70001,70004]}'::nummultirange;`);
  assert.equal((await run("verify")).appended, "12");
  await db.query(
    "UPDATE ponder_sync.intervals SET blocks=blocks+'{[70004,70005]}'::nummultirange WHERE fragment_id='block_56_1_0'"
  );
  await assert.rejects(run("rollback"), /new range incomplete/);
  await db.query(
    "UPDATE ponder_sync.intervals SET blocks=(SELECT blocks FROM ponder_sync.intervals WHERE fragment_id='block_1_1_0') WHERE fragment_id='block_56_1_0'"
  );
  await db.query("UPDATE ponder_sync.blocks SET size=101 WHERE number=55000");
  await assert.rejects(run("rollback"), /historical headers/);
  await db.query("UPDATE ponder_sync.blocks SET size=100 WHERE number=55000");
  const logs = await scalar(
    "SELECT blocks FROM ponder_sync.intervals WHERE fragment_id='log_56_test'"
  );
  await run("rollback");
  assert.deepEqual(await identity(), original);
  assert.equal(await count(), total + 12);
  assert.equal(
    await scalar(
      "SELECT blocks FROM ponder_sync.intervals WHERE fragment_id='log_56_test'"
    ),
    logs
  );
  await run("apply");
  await assert.rejects(run("release", { acceptRelease: false }), /Confirm/);
  await db.query("UPDATE cache_read.health SET ok=false");
  await assert.rejects(run("release"), /must be ready/);
  assert.equal(
    await scalar("SELECT count(*)::int FROM yunipals_cache_rollback.blocks"),
    total + 12
  );
  await db.query("UPDATE cache_read.health SET ok=true");
  await run("release");
  assert.equal(
    await scalar("SELECT to_regnamespace('yunipals_cache_rollback')"),
    null
  );
  assert.equal(await count(), total + 12 - Number(plan.removed));
  console.log(
    "Ponder block retention, lock refusal, rollback and release passed"
  );
  await testIncremental({
    db,
    database,
    connectionString,
    query,
    scalar,
    insert,
    count,
    intervals
  });
} finally {
  await db.end();
  await admin.query("DROP DATABASE yunipals_ponder_cache_test");
  await admin.end();
}
