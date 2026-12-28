import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";
import { z } from "zod";

import { connect, MaintenanceError } from "./maintenance.js";

const identifier = z.string().regex(/^[a-z_][a-z0-9_]{0,62}$/);
const oid = z.coerce.number().int().positive().max(4294967295);
const pruneOptions = z.object({
  database: z.string().min(1),
  marketDatabase: z.string().min(1),
  schema: identifier,
  readSchema: identifier,
  release: z.string().min(1),
  oid,
  file: oid,
  apply: z.boolean().default(false),
  batchSize: z.coerce.number().int().min(1).max(4096).default(2048),
  rounds: z.coerce.number().int().min(1).max(16).default(12)
});
type Options = z.output<typeof pruneOptions>;
type Batch = { examined: number; expired: number };

const networks = [1, 56, 137, 8453];
const begin = `
  BEGIN ISOLATION LEVEL READ COMMITTED;
  SET LOCAL search_path=pg_catalog,pg_temp;
  SET LOCAL row_security=off;
  SET LOCAL jit=off;
  SET LOCAL max_parallel_workers_per_gather=0;
  SET LOCAL synchronous_commit=on;
  SET LOCAL lock_timeout='20ms';
  SET LOCAL statement_timeout='350ms';
  SET LOCAL idle_in_transaction_session_timeout='2s';
`;

// Hold the market fence until the indexer commits. A second digest of an
// unlocked snapshot cannot exclude a concurrent sale or cursor advance.
async function marketPins(market: pg.Client, network: number, release: string) {
  await market.query(
    begin +
      `
    LOCK TABLE yunipals_market.sale, yunipals_market.checkpoint,
      yunipals_market.shared_indexer_consumer IN SHARE MODE NOWAIT`
  );
  const {
    rows: [result]
  } = await market.query(
    `
    WITH consumers AS (SELECT * FROM yunipals_market.shared_indexer_consumer),
    pins AS (
      SELECT block_number::bigint height,block_hash::text hash FROM yunipals_market.sale
        WHERE canonical AND chain_id=$1
      UNION SELECT block_number::bigint,block_hash::text FROM yunipals_market.checkpoint
        WHERE chain_id=$1 AND block_number IS NOT NULL
      UNION SELECT (cursor->k->>'number')::bigint,cursor->k->>'hash' FROM consumers,
        unnest(ARRAY['completed','target','after']) k
        WHERE chain_id=$1 AND cursor->k->>'number' IS NOT NULL
      LIMIT 10001
    )
    SELECT (SELECT count(*)=5 AND array_agg(chain_id::bigint ORDER BY chain_id)=ARRAY[1,56,56,137,8453]::bigint[]
        AND bool_and(release_id IS NOT DISTINCT FROM $2 AND cursor->'completed'->>'number' IS NOT NULL)
        FROM consumers) AS ready,
      (SELECT count(*) FROM pins) AS count,
      (SELECT json_agg(pins)::text FROM pins) AS pins`,
    [network, release]
  );
  if (!result.ready || Number(result.count) > 10000)
    throw new MaintenanceError(
      "Check marketplace consumers and reference volume"
    );
  return result.pins as string;
}

async function batch(
  db: pg.Client,
  market: pg.Client,
  options: Options,
  network: number,
  layout: string
) {
  let marketStarted = false;
  try {
    await db.query(begin);
    const {
      rows: [lock]
    } = await db.query(
      `
      SELECT pg_try_advisory_xact_lock(hashtext('yunipals.ponder-cache')) AS acquired,
        set_config('cache.app',$1,true)`,
      [options.schema]
    );
    if (!lock.acquired)
      throw new MaintenanceError("Another cache operation is active");
    await db.query(layout);
    marketStarted = true;
    const pins = await marketPins(market, network, options.release);
    const {
      rows: [result]
    } = await db.query<{ batch: Batch }>(
      "SELECT pg_temp.prune($1,$2,$3,$4,$5,$6,$7) AS batch",
      [
        network,
        options.batchSize,
        options.release,
        options.oid,
        options.file,
        pins,
        options.apply
      ]
    );
    // Detect a lost market transaction before committing locally.
    await market.query("SELECT 1");
    await db.query(options.apply ? "COMMIT" : "ROLLBACK");
    return result.batch;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    if (marketStarted) await market.query("ROLLBACK");
  }
}

export async function prune(
  input: z.input<typeof pruneOptions>,
  indexerUrl: string | undefined,
  marketUrl: string | undefined
) {
  const options = pruneOptions.parse(input);
  const load = (name: string) =>
    readFile(new URL(`./${name}.sql`, import.meta.url), "utf8");
  const [script, layout] = await Promise.all([
    load("incremental"),
    load("layout")
  ]);
  const db = await connect(indexerUrl, options.database);
  let market: pg.Client | undefined;
  try {
    market = await connect(marketUrl, options.marketDatabase);
    await db.query(
      script
        .replaceAll("@app@", pg.escapeIdentifier(options.schema))
        .replaceAll("@read@", pg.escapeIdentifier(options.readSchema))
    );
    const stats = networks.map((chain) => ({
      chain,
      examined: 0,
      expired: 0,
      batches: 0,
      busy: 0,
      complete: false
    }));
    // A round visits each chain once, so a backlog on one cannot starve the others.
    for (let i = 0; i < (options.apply ? options.rounds : 1); i++) {
      for (const row of stats) {
        if (row.complete) continue;
        if (i > 0 || row !== stats[0]) await sleep(100);
        try {
          const result = await batch(db, market, options, row.chain, layout);
          row.examined += result.examined;
          row.expired += result.expired;
          row.batches++;
          row.complete = result.examined === 0;
        } catch (error) {
          if (!(error instanceof pg.DatabaseError) || error.code !== "55P03")
            throw error;
          row.busy++;
        }
      }
      if (stats.every((row) => row.complete)) break;
    }
    return { applied: options.apply, stats };
  } finally {
    await Promise.all([db.end(), market?.end()]);
  }
}
