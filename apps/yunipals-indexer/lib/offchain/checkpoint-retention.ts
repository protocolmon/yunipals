import { createHash } from "node:crypto";
import { escapeIdentifier, type ClientBase } from "pg";

const dependents = [
  "logs",
  "transactions",
  "transaction_receipts",
  "traces",
  "factory_addresses",
  "rpc_request_results"
];

const checkpointTables = `
  SELECT n.nspname AS schema FROM pg_class c
  JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE c.relname='_ponder_checkpoint' AND c.relkind IN ('r','p')
  ORDER BY n.nspname`;

async function recoveryFloor(
  client: ClientBase,
  chain: number,
  offline: boolean
) {
  const { rows } = await client.query<{ schema: string }>(checkpointTables);
  if (!rows.length) throw new Error("Missing Ponder checkpoints");
  const tables = rows.map(
    ({ schema }) => escapeIdentifier(schema) + "._ponder_checkpoint"
  );
  if (offline) {
    await client.query(`LOCK TABLE ${tables.join(", ")} IN SHARE MODE NOWAIT`);
  }
  // Multichain recovery looks up the last block before the earliest timestamp
  // across all chains in a release. Include every release covering this chain.
  const parts = tables.map(
    (table) => `
    SELECT chain_id::text, safe_checkpoint FROM ${table}
    WHERE EXISTS (SELECT FROM ${table} WHERE chain_id=$1)`
  );
  const result = await client.query<{
    chain_id: string;
    safe_checkpoint: string;
  }>(parts.join(" UNION ALL "), [chain]);
  let timestamp = Infinity;
  let height = Infinity;
  for (const { chain_id, safe_checkpoint } of result.rows) {
    if (
      !/^\d{75}$/.test(safe_checkpoint) ||
      BigInt(safe_checkpoint.slice(10, 26)) !== BigInt(chain_id)
    ) {
      throw new Error("Invalid Ponder safe checkpoint");
    }
    timestamp = Math.min(timestamp, Number(safe_checkpoint.slice(0, 10)));
    if (Number(chain_id) === chain) {
      height = Math.min(height, Number(safe_checkpoint.slice(26, 42)));
    }
  }
  if (!Number.isSafeInteger(height) || !Number.isSafeInteger(timestamp)) {
    throw new Error("Missing safe checkpoint for chain");
  }
  return { timestamp, height };
}

type Options = { chain: number; batch: number; apply?: string };

// Ponder 0.17.5 represents an inclusive [a,b] block interval as the *closed*
// numeric range [a,b+1]. Trim only a prefix of one every-block fragment.
// Replaying a pruned prefix must cause a cache miss, never a false cache hit.
export async function retainCheckpointCache(
  client: ClientBase,
  options: Options
) {
  const { chain, batch, apply } = options;
  if (
    !Number.isSafeInteger(chain) ||
    chain <= 0 ||
    !Number.isInteger(batch) ||
    batch < 1 ||
    batch > 10000
  ) {
    throw new Error(
      "Expected a positive chain id and batch of 1 to 10000 blocks"
    );
  }
  const offline = apply !== undefined;
  const fragment = `block_${chain}_1_0`;
  await client.query(
    offline ? "BEGIN" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
  );
  try {
    await client.query("SET LOCAL statement_timeout='15s'");
    await client.query("SET LOCAL lock_timeout='500ms'");
    if (offline) {
      // The sync store also caches intervals in process memory. Quiesce every
      // consumer externally before applying, including idle indexer instances.
      const others = await client.query(`SELECT FROM pg_stat_activity
        WHERE datname=current_database() AND pid<>pg_backend_pid()
        AND (backend_type IS NULL OR backend_type='client backend') LIMIT 1`);
      if (others.rows.length) throw new Error("Offline database required");
      const relations = ["intervals", "blocks", ...dependents].map(
        (name) => "ponder_sync." + name
      );
      await client.query(
        `LOCK TABLE ${relations.join(", ")} IN ACCESS EXCLUSIVE MODE NOWAIT`
      );
    }
    const floor = await recoveryFloor(client, chain, offline);
    const coverage = await client.query<{
      fragment_id: string;
      first: string;
      stop: string;
      valid: boolean;
    }>(
      `
      SELECT fragment_id, lower(r)::text AS first, upper(r)::text AS stop,
        lower_inc(r) AND upper_inc(r) AND lower(r)<upper(r) AS valid
      FROM ponder_sync.intervals LEFT JOIN LATERAL unnest(blocks) r ON true
      WHERE chain_id=$1 AND left(fragment_id,4)<>'log_'
      ORDER BY lower(r)`,
      [chain]
    );
    const firstRange = coverage.rows[0];
    if (
      !firstRange ||
      coverage.rows.some(
        (r) =>
          r.fragment_id !== fragment ||
          !r.valid ||
          !/^\d+$/.test(r.first) ||
          !/^\d+$/.test(r.stop)
      )
    ) {
      throw new Error("Unsupported Ponder fragment or interval shape");
    }
    const first = Number(firstRange.first);
    const stop = Number(firstRange.stop);
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(stop))
      throw new Error("Unsafe block height");
    // Always retain a complete last interval and the recent recovery window.
    const nextRange = coverage.rows[1];
    const end = Math.min(
      nextRange ? stop : stop - 1,
      first + batch,
      floor.height - 4096
    );
    const protectedBlock = dependents
      .map(
        (table) => `EXISTS (
      SELECT FROM ponder_sync.${table} ref
      WHERE ref.chain_id=b.chain_id AND ref.block_number=b.number
    )`
      )
      .join(" OR ");
    const { rows } = await client.query<{
      number: string;
      hash: string;
      recent: boolean;
      linked: boolean;
    }>(
      `
      SELECT b.number::text, b.hash,
        b.timestamp >= least($4::bigint-86400, extract(epoch from now()-interval '30 days')) AS recent,
        (${protectedBlock}) AS linked
      FROM ponder_sync.blocks b WHERE chain_id=$1 AND b.number >= $2 AND b.number < $3
      ORDER BY b.number`,
      [chain, first, end, floor.timestamp]
    );
    if (rows.length !== Math.max(0, end - first))
      throw new Error("Existing gap in cached block interval");
    const boundary = rows.findIndex((row) => row.recent);
    const prefix = boundary === -1 ? rows : rows.slice(0, boundary);
    // Intersecting at the closed upper endpoint would leave a singleton
    // range that Ponder would decode as [n, n-1]. Skip to the next range.
    const retainFrom =
      nextRange && first + prefix.length === stop
        ? Number(nextRange.first)
        : first + prefix.length;
    if (!Number.isSafeInteger(retainFrom))
      throw new Error("Unsafe interval boundary");
    if (prefix.length) {
      const witness = await client.query(
        `SELECT timestamp < $3 AS safe FROM ponder_sync.blocks
         WHERE chain_id=$1 AND number=$2`,
        [chain, retainFrom, floor.timestamp]
      );
      if (!witness.rows[0]?.safe)
        throw new Error("Missing recovery predecessor");
    }
    const remove = prefix.filter((row) => !row.linked);
    const database = (
      await client.query<{ id: string }>(`SELECT current_database() || ':' ||
      'ponder_sync.blocks'::regclass::oid::text AS id`)
    ).rows[0]!.id;
    const digest = createHash("sha256")
      .update(
        JSON.stringify({
          database,
          chain,
          first,
          stop,
          retainFrom,
          floor,
          prefix
        })
      )
      .digest("hex");
    const report = {
      chain,
      first,
      retainFrom,
      protected: prefix.length - remove.length,
      eligible: remove.length,
      floor,
      digest
    };
    if (offline) {
      if (apply !== digest || !prefix.length)
        throw new Error("Missing or stale batch preview");
      const removed = await client.query(
        `DELETE FROM ponder_sync.blocks
        WHERE chain_id=$1 AND number=ANY($2::bigint[])`,
        [chain, remove.map((row) => row.number)]
      );
      if (removed.rowCount !== remove.length)
        throw new Error("Unexpected removal count");
      const clipped = await client.query(
        `UPDATE ponder_sync.intervals
        SET blocks=blocks * nummultirange(numrange($3::numeric,NULL,'[)'))
        WHERE chain_id=$1 AND fragment_id=$2 AND lower(blocks)=$4::numeric
        RETURNING lower(blocks)::text AS first`,
        [chain, fragment, retainFrom, first]
      );
      if (
        clipped.rows.length !== 1 ||
        Number(clipped.rows[0].first) !== retainFrom
      )
        throw new Error("Coverage update failed");
    }
    await client.query("COMMIT");
    return { ...report, applied: offline };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
