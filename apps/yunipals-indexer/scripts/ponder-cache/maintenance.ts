import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";

export type Operation = "plan" | "apply" | "verify" | "rollback" | "release";

export interface Options {
  operation: Operation;
  database: string;
  schema: string;
  marketDatabase?: string;
  readSchema?: string;
  availableGiB?: number;
  backupVerified?: boolean;
  writersPaused?: boolean;
  acceptRelease?: boolean;
}

export class MaintenanceError extends Error {}

function requireCheck(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new MaintenanceError(reason);
}

async function sql(client: pg.Client, file: string) {
  const script = await readFile(
    new URL(`./${file}.sql`, import.meta.url),
    "utf8"
  );
  await client.query(script);
}

export async function connect(
  connectionString: string | undefined,
  database: string | undefined
) {
  requireCheck(
    connectionString && database,
    "Explicit connection and database name required"
  );
  const db = new pg.Client({
    connectionString,
    connectionTimeoutMillis: 10000,
    application_name: "ponder_cache_maintenance"
  });
  try {
    await db.connect();
    const result = await db.query("SELECT current_database()=$1 AS matched", [
      database
    ]);
    requireCheck(result.rows[0].matched, "Database name mismatch");
    return db;
  } catch (error) {
    await db.end();
    throw error;
  }
}

// The market database may be separate. Use bounded reads and recheck the
// ordered set before switching. The operator must stop cross-database writers.
async function marketReferences(market: pg.Client, target?: pg.Client) {
  const hash = createHash("sha256");
  await market.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    await market.query(`
      SET LOCAL row_security=off;
      SET LOCAL lock_timeout='1s';
      SET LOCAL statement_timeout='2min';
      DECLARE anchor_cursor NO SCROLL CURSOR FOR
        SELECT chain_id,block_number::bigint height,block_hash::text hash FROM yunipals_market.sale WHERE canonical
        UNION SELECT chain_id,block_number::bigint,block_hash::text FROM yunipals_market.checkpoint WHERE block_number IS NOT NULL
        UNION SELECT chain_id,(cursor->k->>'number')::bigint,cursor->k->>'hash'
          FROM yunipals_market.shared_indexer_consumer,unnest(ARRAY['completed','target','after']) k
          WHERE cursor->k->>'number' IS NOT NULL
        ORDER BY 1,2,3`);
    for (;;) {
      const { rows } = await market.query("FETCH 5000 FROM anchor_cursor");
      if (!rows.length) break;
      const data = JSON.stringify(rows);
      hash.update(data);
      if (target)
        await target.query(
          `INSERT INTO market_refs
        SELECT * FROM jsonb_to_recordset($1::jsonb) AS a(chain_id bigint,height bigint,hash text)`,
          [data]
        );
    }
    return hash.digest("hex");
  } finally {
    await market.query("ROLLBACK");
  }
}

async function fence(db: pg.Client, schema: string, building: boolean) {
  const app = pg.escapeIdentifier(schema);
  await db.query(`LOCK TABLE yunipals_indexer_control.active_release, yunipals_indexer_control.release,
    ponder_sync.blocks, ponder_sync.intervals, ${app}._ponder_meta,
    ${app}._ponder_checkpoint IN SHARE MODE NOWAIT`);
  const runtime =
    await db.query(`SELECT value->>'is_locked' AS locked,value->>'version' AS version
    FROM ${app}._ponder_meta WHERE key='app'`);
  requireCheck(
    runtime.rows[0]?.locked === "0" && runtime.rows[0]?.version === "6",
    "Stop the unified Ponder writer cleanly before maintenance"
  );
  if (!building) return;
  await db.query(`LOCK TABLE
    ${app}.chain_checkpoint, ${app}.canonical_event, ${app}.transaction_candidate,
    ponder_sync.logs, ponder_sync.transactions, ponder_sync.transaction_receipts,
    ponder_sync.rpc_request_results, ponder_sync.factory_addresses, ponder_sync.traces,
    yunipals_indexer_control.chain_status, yunipals_indexer_control.chain_anchor,
    yunipals_indexer_control.receipt_job, yunipals_indexer_control.receipt_discovery,
    yunipals_indexer_control.transaction_evidence IN SHARE MODE NOWAIT`);
  await db.query(`DO $$
    DECLARE rel regclass;
    BEGIN
      FOR rel IN SELECT c.oid::regclass FROM pg_class c
        WHERE c.relname IN ('_ponder_checkpoint','chain_block') AND c.relkind='r'
          AND EXISTS (SELECT FROM pg_class p WHERE p.relnamespace=c.relnamespace AND p.relname='_ponder_checkpoint')
        ORDER BY c.oid
      LOOP
        EXECUTE format('LOCK TABLE %s IN SHARE MODE NOWAIT',rel);
      END LOOP;
    END $$`);
}

async function checkReady(
  db: pg.Client,
  options: Options,
  indexerUrl: string | undefined
) {
  const readSchema = options.readSchema;
  requireCheck(readSchema, "Supply the logical ownership read schema");
  // A full digest scan can exceed the observer freshness limit. Query live
  // boundaries on a fresh connection and bind them to the audited release.
  const { id, epoch } = (await db.query("SELECT id,epoch FROM active")).rows[0];
  const live = await connect(indexerUrl, options.database);
  try {
    await live.query(
      "BEGIN READ ONLY; SET LOCAL statement_timeout='15s'; SET LOCAL lock_timeout='1s'"
    );
    const { rows } = await live.query(
      `SELECT b.chain_id,b.ready FROM
      unnest(ARRAY['ethereum','base','polygon','bnb']) c
      CROSS JOIN LATERAL ${pg.escapeIdentifier(readSchema)}.source_boundary(c) b
      JOIN yunipals_indexer_control.active_release a ON a.release_id=b.release_id
      WHERE a.name='main' AND a.release_id=$1 AND a.epoch=$2`,
      [id, epoch]
    );
    requireCheck(
      rows.length === 4 &&
        rows.every((r) => r.ready === true) &&
        rows
          .map((r) => Number(r.chain_id))
          .sort((a, b) => a - b)
          .join(",") === "1,56,137,8453",
      "All four current ownership sources must be ready"
    );
  } finally {
    await live.end();
  }
}

async function build(
  db: pg.Client,
  options: Options,
  marketUrl: string | undefined
) {
  const market = await connect(marketUrl, options.marketDatabase);
  try {
    await db.query(
      "CREATE TEMP TABLE market_refs(chain_id bigint,height bigint,hash text)"
    );
    const digest = await marketReferences(market, db);
    await sql(db, "prepare");
    const { rows } = await db.query("SELECT * FROM summary ORDER BY chain_id");
    const size =
      await db.query(`SELECT pg_total_relation_size('ponder_sync.blocks') original,
      sum(retained_bytes) kept,sum(total-retained) removed, sum(retained) retained FROM summary`);
    const { original, kept, removed, retained } = size.rows[0];
    // Estimate for a shared filesystem. Include copy, WAL, rollback digests,
    // hash/sort spill and headroom. It cannot measure a remote filesystem.
    const suggestedGiB =
      Math.ceil((3 * Number(kept) + 160 * Number(retained)) / 2 ** 30) + 3;
    const plan = {
      rows,
      originalBytes: original,
      retainedRowBytes: kept,
      removed,
      suggestedGiB
    };
    if (options.operation === "plan") return plan;
    requireCheck(Number(removed) > 0, "No eligible headers");
    requireCheck(
      options.availableGiB !== undefined &&
        Number.isFinite(options.availableGiB) &&
        options.availableGiB >= suggestedGiB,
      "Insufficient declared free space. Run plan and check the server filesystems"
    );
    await sql(db, "build");
    requireCheck(
      (await marketReferences(market)) === digest,
      "Market references changed during build"
    );
    await sql(db, "switch");
    const sizes =
      await db.query(`SELECT pg_total_relation_size('ponder_sync.blocks') compact,
      pg_total_relation_size('yunipals_cache_rollback.retained') verification`);
    return { ...plan, ...sizes.rows[0] };
  } finally {
    await market.end();
  }
}

export async function maintain(
  options: Options,
  indexerUrl: string | undefined,
  marketUrl?: string
) {
  const { operation, database, schema } = options;
  requireCheck(
    ["plan", "apply", "verify", "rollback", "release"].includes(operation),
    "Unknown operation"
  );
  requireCheck(
    schema && database,
    "Explicit database and active physical schema required"
  );
  if (operation === "apply" || operation === "rollback")
    requireCheck(
      options.writersPaused,
      "Confirm all indexer and market writers are paused"
    );
  if (operation === "apply")
    requireCheck(options.backupVerified, "Verify a restorable backup first");
  if (operation === "release")
    requireCheck(
      options.acceptRelease,
      "Confirm recovery and downstream checks before releasing the backup"
    );
  const db = await connect(indexerUrl, database);
  try {
    await db.query(
      operation === "apply" || operation === "rollback"
        ? "BEGIN"
        : "BEGIN ISOLATION LEVEL REPEATABLE READ"
    );
    await db.query(`SET LOCAL search_path=pg_catalog,pg_temp;
      SET LOCAL row_security=off; SET LOCAL jit=off; SET LOCAL default_tablespace='';
      SET LOCAL max_parallel_workers_per_gather=0;
      SET LOCAL lock_timeout='1s';
      SET LOCAL statement_timeout='45min'; SET LOCAL synchronous_commit=on`);
    if (operation === "release")
      await db.query(
        "LOCK TABLE yunipals_indexer_control.active_release IN SHARE MODE NOWAIT"
      );
    await db.query("SELECT set_config('cache.app',$1,true)", [schema]);
    if (operation === "apply" || operation === "rollback")
      await fence(db, schema, operation === "apply");
    await sql(db, "preflight");
    await sql(db, "layout");
    let result;
    if (operation === "plan" || operation === "apply") {
      result = await build(db, options, marketUrl);
    } else {
      await db.query(
        "LOCK TABLE yunipals_cache_rollback.blocks IN SHARE MODE NOWAIT"
      );
      await sql(db, "check");
      result = (await db.query("SELECT count(*) AS appended FROM additions"))
        .rows[0];
      if (operation === "rollback") {
        await sql(db, "rollback");
        await sql(db, "finish");
      } else {
        await checkReady(db, options, indexerUrl);
        if (operation === "release") {
          await db.query("DROP TABLE yunipals_cache_rollback.blocks RESTRICT");
          await sql(db, "finish");
        }
      }
    }
    await db.query(
      operation === "plan" || operation === "verify" ? "ROLLBACK" : "COMMIT"
    );
    return { operation, ...result };
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await db.end();
  }
}
