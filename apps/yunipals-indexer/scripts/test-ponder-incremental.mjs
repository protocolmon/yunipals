import assert from "node:assert/strict";
import { prune } from "./ponder-cache/incremental.ts";

// Called only inside the disposable Ponder cache fixture.
export async function testIncremental({
  db,
  database,
  connectionString,
  query,
  scalar,
  insert,
  count,
  intervals
}) {
  // Keep the fixture's bulk load from racing these one-round assertions
  // with autoanalyze. Explicit writer contention is exercised below.
  await db.query(`
    ALTER TABLE ponder_sync.blocks SET (autovacuum_enabled=false);
    ALTER TABLE ponder_sync.intervals SET (autovacuum_enabled=false);
    TRUNCATE ponder_sync.blocks,ponder_sync.intervals;
    ${insert(50000, 70000)}
    UPDATE ponder_sync.blocks SET timestamp=1699999999 WHERE number=50200 AND chain_id=8453;
    UPDATE ponder_sync.blocks SET timestamp=extract(epoch FROM now())::bigint
      WHERE number>=63000;
    INSERT INTO ponder_sync.intervals SELECT 'block_'||id||'_1_0',id,'{[50000,70001]}'
      FROM unnest(ARRAY[1,56,137,8453]) id;
    INSERT INTO ponder_sync.intervals VALUES('log_56_test',56,'{[50000,70001]}');
    UPDATE dependency_check._ponder_meta SET value=value||jsonb_build_object(
      'is_ready',1,'is_locked',1,'build_id','fixture','heartbeat_at',floor(extract(epoch FROM now())*1000))
      WHERE key='app';
    CREATE TABLE cache_read._unified_read_release AS
      SELECT true singleton,'test'::text release_id,'fixture'::text manifest_hash;
    ALTER TABLE yunipals_market.shared_indexer_consumer ADD COLUMN release_id text DEFAULT 'test';
    INSERT INTO yunipals_market.shared_indexer_consumer SELECT id,'{"completed":{"number":"50003"}}','test'
      FROM unnest(ARRAY[1,56,56,8453]) id;
    INSERT INTO yunipals_market.checkpoint VALUES(137,50004,NULL);
    INSERT INTO yunipals_market.sale SELECT 56,number,hash,true FROM ponder_sync.blocks WHERE number=50005 AND chain_id=56;
    INSERT INTO ponder_sync.logs(address,block_hash,block_number,chain_id,data,log_index,transaction_hash,transaction_index)
      SELECT '0x',hash,number,chain_id,'0x',1,'0x',0 FROM ponder_sync.blocks WHERE number=50006 AND chain_id=1;
  `);
  await db.query("ANALYZE ponder_sync.blocks; ANALYZE ponder_sync.intervals");
  const [identity] = await query(
    "SELECT oid,relfilenode AS file FROM pg_class WHERE oid='ponder_sync.blocks'::regclass"
  );
  const run = (opts = {}) =>
    prune(
      {
        database,
        marketDatabase: database,
        schema: "dependency_check",
        readSchema: "cache_read",
        release: "test",
        ...identity,
        rounds: 1,
        ...opts
      },
      connectionString,
      connectionString
    );
  const baseline = await count();
  const before = await intervals();
  // A retired release can retain its lock flag after a crash. A second
  // heartbeat inside the retention window is unsafe for the same cache.
  await db.query(
    "CREATE TABLE earlier_release._ponder_meta AS SELECT * FROM dependency_check._ponder_meta"
  );
  await assert.rejects(run({ apply: true }), /another indexer/);
  await db.query(
    "UPDATE earlier_release._ponder_meta SET value=jsonb_set(value,'{heartbeat_at}','1000') WHERE key='app'"
  );
  await db.query(
    "UPDATE dependency_check._ponder_meta SET value=jsonb_set(value,'{is_ready}','0') WHERE key='app'"
  );
  await assert.rejects(run({ apply: true }), /not ready/);
  await db.query(
    "UPDATE dependency_check._ponder_meta SET value=jsonb_set(value,'{is_ready}','1') WHERE key='app'"
  );
  await db.query("CREATE SCHEMA yunipals_cache_rollback");
  await assert.rejects(run({ apply: true }), /pending rollback/);
  await db.query("DROP SCHEMA yunipals_cache_rollback");
  const first = await run();
  assert.ok(
    first.stats.every(
      (s) => s.examined === 903 && s.expired > 0 && s.expired < s.examined
    )
  );
  assert.equal(await count(), baseline);
  assert.deepEqual(await intervals(), before);
  await assert.rejects(run({ apply: true, batchSize: 4097 }));
  await assert.rejects(run({ apply: true, file: 1 }), /identity/);
  await assert.rejects(run({ apply: true, release: "other" }), /marketplace/);
  await db.query("UPDATE cache_read.health SET ok=false");
  await assert.rejects(run({ apply: true }), /sources/);
  await db.query(
    "UPDATE cache_read.health SET ok=true; UPDATE ponder_sync.logs SET block_hash='bad' WHERE block_number=50006"
  );
  await assert.rejects(run({ apply: true }), /hash mismatch/);
  await db.query(
    "UPDATE ponder_sync.logs SET block_hash=(SELECT hash FROM ponder_sync.blocks WHERE chain_id=1 AND number=50006) WHERE block_number=50006"
  );
  await db.query(
    "UPDATE ponder_sync.intervals SET blocks='{[49998,70001]}' WHERE fragment_id='block_1_1_0'"
  );
  await assert.rejects(run({ apply: true }), /incomplete/);
  await db.query(
    "UPDATE ponder_sync.intervals SET blocks='{[50000,70001]}' WHERE fragment_id='block_1_1_0'"
  );
  const writer = await db.connect();
  try {
    for (const table of [
      "ponder_sync.intervals",
      "yunipals_market.sale",
      "earlier_release._ponder_checkpoint"
    ]) {
      await writer.query(`BEGIN; LOCK TABLE ${table} IN ROW EXCLUSIVE MODE`);
      const blocked = await run({ apply: true });
      assert.ok(blocked.stats.every((s) => s.busy === 1 && s.expired === 0));
      await writer.query("ROLLBACK");
    }
    // Row locks are compatible with the table fence. Force the DELETE to
    // time out after the interval UPDATE and check the whole batch rolls back.
    await writer.query(
      "BEGIN; SELECT number FROM ponder_sync.blocks WHERE number=50002 FOR UPDATE"
    );
    const interrupted = await run({ apply: true });
    assert.ok(interrupted.stats.every((s) => s.busy === 1 && s.expired === 0));
    await writer.query("ROLLBACK");
    assert.equal(await count(), baseline);
    assert.deepEqual(await intervals(), before);
    await writer.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    const read = async () =>
      (await writer.query("SELECT count(*)::int AS n FROM ponder_sync.blocks"))
        .rows[0].n;
    assert.equal(await read(), baseline);
    const applied = await run({ apply: true });
    assert.deepEqual(applied.stats, first.stats);
    assert.equal(await read(), baseline);
    assert.equal(
      await count(),
      baseline - first.stats.reduce((n, r) => n + r.expired, 0)
    );
  } finally {
    await writer.query("ROLLBACK");
    writer.release();
  }
  assert.equal(
    await scalar(`SELECT count(*)::int FROM ponder_sync.blocks WHERE
      number=50000 OR number=50003 AND chain_id<>137 OR (chain_id,number) IN
        ((137,50004),(56,50005),(1,50006),(8453,50200))`),
    11
  );
  // Check that the real 14-day cutoff will stop a batch partway through.
  const append = async () =>
    db.query(`BEGIN;
    ${insert(70001, 70010)}
    UPDATE ponder_sync.intervals SET blocks=blocks+'{[70001,70011]}'::nummultirange
      WHERE left(fragment_id,6)='block_'; COMMIT;`);
  const [catchup] = await Promise.all([
    run({ apply: true, rounds: 8 }),
    append()
  ]);
  assert.ok(catchup.stats.every((s) => s.complete));
  assert.equal(
    await scalar(
      "SELECT count(*)::int FROM ponder_sync.blocks WHERE number>=63000"
    ),
    4 * 7011
  );
  assert.equal(
    await scalar(
      "SELECT count(*)::int FROM ponder_sync.blocks WHERE number BETWEEN 50904 AND 59096"
    ),
    4 * 8193
  );
  assert.equal(
    await scalar(
      "SELECT count(*)::int FROM ponder_sync.blocks WHERE number IN(61000,61001,61002)"
    ),
    3
  );
  assert.equal(
    await scalar(`SELECT count(*)::int FROM ponder_sync.intervals i,unnest(blocks) r
    WHERE left(fragment_id,6)='block_' AND (NOT lower_inc(r) OR NOT upper_inc(r)
      OR upper(r)-lower(r)<>(SELECT count(*) FROM ponder_sync.blocks b WHERE b.chain_id=i.chain_id
        AND b.number>=lower(r)::bigint AND b.number<upper(r)::bigint))`),
    0
  );
  assert.equal(
    await scalar(
      "SELECT count(*)::int FROM ponder_sync.intervals WHERE left(fragment_id,6)='block_' AND 70010::numeric <@ blocks"
    ),
    4
  );
  assert.deepEqual(
    (await intervals()).find((r) => r.fragment_id === "log_56_test"),
    before.find((r) => r.fragment_id === "log_56_test")
  );
  const settled = await intervals();
  assert.ok(
    (await run({ apply: true })).stats.every(
      (s) => s.expired === 0 && s.complete
    )
  );
  assert.deepEqual(await intervals(), settled);
  console.log(
    "Incremental pruning, concurrent readers and writers, references and coverage passed"
  );
}
