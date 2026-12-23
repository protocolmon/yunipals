import { Hono, type Context } from "hono";
import type { Pool, PoolClient } from "pg";
import { isAddress } from "viem";
import {
  boosterDeployment,
  type BoosterDeployment
} from "../boosters/config.js";
import { indexerTransaction } from "../../../../packages/yunipals-indexer-server/src/database.js";
import { readMonsterGrading } from "./monster-grading.js";
import { boosterReadiness } from "../boosters/readiness.js";
import { sqlIdentifier } from "../offchain/sql.js";
import { recentBoosterOpenings } from "./booster-recent-openings.js";
import {
  boosterIdentity,
  type BoosterMonster,
  type BoosterRequest
} from "../../../../packages/yunipals-market-core/src/boosters.js";

const typeColumns = `id, pack_type_id AS "packTypeId", registry, engine,
  payment_token AS "paymentToken", price, interval_seconds::text AS "intervalSeconds",
  mints_per_interval::float8 AS "mintsPerInterval", total_variants::text AS "totalVariants",
  max_batch AS "maxBatch", catalog_hash AS "catalogHash", rule_hash AS "ruleHash",
  manifest_uri AS "manifestUri", metadata_base_uri AS "metadataBaseUri",
  sales_paused AS "salesPaused", openings::text, daily_claims_expire AS "dailyClaimsExpire"`;
const originalColumns = `id, collection, token_id AS "tokenId", type_key AS "typeKey", engine, owner,
  revealed_at::text AS "revealedAt", daily_committed::text AS "dailyCommitted", minted::text,
  remaining::text, pending_request AS "pendingRequest", burned`;
const requestColumns = `id, engine, wrapper, request_id AS "requestId", original_key AS "originalKey",
  payer, quantity, opening, paid, rule_hash AS "ruleHash", callback_gas AS "callbackGas", status,
  seed, requested_at::text AS "requestedAt", received_at::text AS "receivedAt",
  transaction_hash AS "transactionHash", recipient`;
const monsterColumns = `m.id, m.collection, m.token_id AS "tokenId", m.original_key AS "originalKey",
  m.request_key AS "requestKey", m.type_key AS "typeKey", m.owner, m.minted_to AS "mintedTo", m.variant_id::text AS "variantId",
  m.monster_type::text AS "monsterType", m.color::text, m.horn::text, m.glitter::text,
  m.is_original AS "isOriginal", m.burned, m.mint_block::text AS "mintBlock",
  p.metadata_base_uri || m.variant_id::text || '.json' AS "metadataUri"`;
const validId = (id: string) =>
  /^(0|[1-9][0-9]{0,77})$/.test(id) && BigInt(id) < 2n ** 256n;

export function registerBoosterRoutes(
  app: Hono,
  dependencies: {
    pool: Pick<Pool, "query"> & Partial<Pick<Pool, "connect">>;
    schemaName: string;
    readSnapshot?: (
      deployment: BoosterDeployment,
      db: Pick<Pool, "query">
    ) => ReturnType<typeof boosterReadiness>;
  }
) {
  const { pool } = dependencies;
  const schema = sqlIdentifier(dependencies.schemaName);
  const router = new Hono();
  router.onError(
    () =>
      new Response(JSON.stringify({ error: "booster_index_unavailable" }), {
        status: 503,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store"
        }
      })
  );
  const snapshot = async (client?: PoolClient) => {
    const deployment = boosterDeployment();
    const base = {
      chainId: 8453 as const,
      collection: deployment?.monsters ?? null,
      engine: deployment?.engine ?? null,
      enabled: deployment !== null,
      requestsPaused: false,
      indexedBlock: null as string | null,
      indexedBlockHash: null as string | null,
      indexedTimestamp: null as string | null
    };
    if (!deployment) return base;
    if (dependencies.readSnapshot || client) {
      const source = dependencies.readSnapshot
        ? await dependencies.readSnapshot(deployment, client ?? pool)
        : await boosterReadiness(
            client ?? pool,
            dependencies.schemaName,
            deployment.engine
          );
      if (!source.ready) throw new Error(source.reason);
      return { ...base, ...source };
    }
    const [checkpoint, state] = await Promise.all([
      pool.query(`SELECT block_number::text AS "indexedBlock", block_hash AS "indexedBlockHash",
        timestamp::text AS "indexedTimestamp" FROM ${schema}.booster_checkpoint WHERE id='8453'`),
      pool.query(
        `SELECT paused FROM ${schema}.booster_engine_state WHERE id=$1`,
        [deployment.engine]
      )
    ]);
    return {
      ...base,
      ...checkpoint.rows[0],
      requestsPaused: state.rows[0]?.paused ?? false
    };
  };
  router.get("/boosters/types", async (c) => {
    const state = await snapshot();
    const result = state.enabled
      ? await pool.query(
          `SELECT ${typeColumns} FROM ${schema}.booster_type ORDER BY pack_type_id::numeric`
        )
      : { rows: [] };
    return c.json({ ...state, items: result.rows });
  });

  router.get("/boosters/originals/:collection/:tokenId", async (c) => {
    const { collection, tokenId } = c.req.param();
    if (!isAddress(collection) || !validId(tokenId))
      return c.json({ error: "invalid_monster_identity" }, 400);
    const state = await snapshot();
    if (!state.enabled)
      return c.json({ error: "boosters_not_configured" }, 503);
    const result = await pool.query(
      `SELECT ${originalColumns} FROM ${schema}.booster_original WHERE id=$1`,
      [boosterIdentity(collection, tokenId)]
    );
    const original = result.rows[0];
    if (!original) return c.json({ error: "original_not_found" }, 404);
    const pack = await pool.query(
      `SELECT ${typeColumns} FROM ${schema}.booster_type WHERE id=$1`,
      [original.typeKey]
    );
    return c.json({ ...state, item: { ...original, pack: pack.rows[0] } });
  });

  // A transaction's complete RequestCreated group, including pending and
  // forfeited requests. Never group by payer or neighboring request IDs.
  router.get("/boosters/transactions/:engine/:hash", async (c) => {
    c.header("Cache-Control", "no-store");
    const { engine, hash } = c.req.param();
    if (!isAddress(engine) || !/^0x[0-9a-f]{64}$/i.test(hash))
      return c.json({ error: "invalid_transaction_identity" }, 400);
    const state = await snapshot();
    if (!state.enabled || !state.indexedBlock)
      return c.json({ error: "booster_index_unavailable" }, 503);
    if (engine.toLowerCase() !== state.engine?.toLowerCase())
      return c.json({ error: "invalid_transaction_engine" }, 400);
    const result = await pool.query<{
      args: string;
      blockNumber: string;
      blockHash: string;
      logIndex: number;
      request: BoosterRequest | null;
    }>(
      `SELECT e.args, e.block_number::text AS "blockNumber",
        e.block_hash AS "blockHash", e.log_index AS "logIndex",
        row_to_json(r) AS request
       FROM ${schema}.booster_event e
       LEFT JOIN (SELECT ${requestColumns} FROM ${schema}.booster_request) r
         ON r.id='8453:'||$1||':'||(e.args::jsonb->>'requestId')
       WHERE e.address=$1 AND e.transaction_hash=$2 AND e.name='RequestCreated'
       ORDER BY e.log_index LIMIT 101`,
      [engine.toLowerCase(), hash.toLowerCase()]
    );
    if (!result.rows.length)
      return c.json({ error: "transaction_not_indexed" }, 404);
    if (result.rows.length > 100) throw new Error("Opening group too large");
    const items = result.rows.map((row) => {
      const created: {
        requestId: string;
        originalId: string;
        packTypeId: string;
        payer: string;
        quantity: number;
        opening: boolean;
        paid: string;
        ruleHash: string;
      } = JSON.parse(row.args);
      const r = row.request;
      if (
        !r ||
        BigInt(row.blockNumber) > BigInt(state.indexedBlock!) ||
        r.engine !== engine.toLowerCase() ||
        r.transactionHash !== hash.toLowerCase() ||
        r.requestId !== created.requestId ||
        r.originalKey !==
          boosterIdentity(state.collection!, created.originalId) ||
        r.payer !== created.payer.toLowerCase() ||
        r.quantity !== created.quantity ||
        r.opening !== created.opening ||
        r.paid !== created.paid ||
        r.ruleHash !== created.ruleHash ||
        !validId(created.packTypeId)
      )
        throw new Error("Opening group is not fully indexed");
      return {
        ...r,
        packTypeId: created.packTypeId,
        blockNumber: row.blockNumber,
        blockHash: row.blockHash,
        logIndex: row.logIndex
      };
    });
    if (
      new Set(items.map((item) => item.id)).size !== items.length ||
      new Set(items.map((item) => item.blockHash)).size !== 1
    )
      throw new Error("Inconsistent opening group");
    return c.json({ ...state, items });
  });

  router.get("/boosters/requests/:engine/:requestId", async (c) => {
    c.header("Cache-Control", "no-store");
    const { engine, requestId } = c.req.param();
    if (!isAddress(engine) || !validId(requestId))
      return c.json({ error: "invalid_request_identity" }, 400);
    const state = await snapshot();
    if (!state.enabled)
      return c.json({ error: "boosters_not_configured" }, 503);
    const result = await pool.query(
      `SELECT ${requestColumns} FROM ${schema}.booster_request WHERE id=$1`,
      [boosterIdentity(engine, requestId)]
    );
    return result.rows[0]
      ? c.json({ ...state, item: result.rows[0] })
      : c.json({ error: "request_not_indexed" }, 404);
  });

  router.get("/boosters/requests/:engine/:requestId/monsters", async (c) => {
    c.header("Cache-Control", "no-store");
    const { engine, requestId } = c.req.param();
    if (!isAddress(engine) || !validId(requestId))
      return c.json({ error: "invalid_request_identity" }, 400);
    const deployment = boosterDeployment();
    if (!deployment) return c.json({ error: "boosters_not_configured" }, 503);
    if (engine.toLowerCase() !== deployment.engine)
      return c.json({ error: "invalid_request_identity" }, 400);
    const state = await snapshot();
    if (!state.enabled)
      return c.json({ error: "boosters_not_configured" }, 503);
    if (state.indexedBlock === null || state.indexedBlock === undefined)
      return c.json({ error: "booster_index_unavailable" }, 503);
    const requestKey = boosterIdentity(engine, requestId);
    const result = await pool.query<{
      id: string;
      status: BoosterRequest["status"];
      quantity: number;
      originalKey: string;
      typeKey: string;
      items: BoosterMonster[];
    }>(
      `SELECT r.id,r.status,r.quantity,r.original_key AS "originalKey",o.type_key AS "typeKey",
        (SELECT coalesce(jsonb_agg(items ORDER BY items."tokenId"::numeric),'[]'::jsonb)
         FROM (SELECT ${monsterColumns}
           FROM ${schema}.booster_monster m
           JOIN ${schema}.booster_type p ON p.id=m.type_key AND p.id=o.type_key
             AND p.engine=r.engine AND p.registry=$5 AND p.rule_hash=r.rule_hash
           WHERE r.status='completed' AND r.quantity BETWEEN 1 AND 7
             AND m.request_key=r.id AND m.original_key=r.original_key
             AND m.collection=$4 AND m.mint_block<=$6::bigint
           ORDER BY m.token_id::numeric LIMIT 8) items) AS items
       FROM ${schema}.booster_request r
       JOIN ${schema}.booster_original o ON o.id=r.original_key
         AND o.collection=$4 AND o.engine=r.engine
       WHERE r.id=$1 AND r.engine=$2 AND r.request_id=$3`,
      [
        requestKey,
        deployment.engine,
        requestId,
        deployment.monsters,
        deployment.registry,
        state.indexedBlock
      ]
    );
    const request = result.rows[0];
    if (!request) return c.json({ error: "request_not_indexed" }, 404);
    if (
      !Number.isInteger(request.quantity) ||
      request.quantity < 1 ||
      request.quantity > 7
    )
      return c.json({ error: "booster_index_unavailable" }, 503);
    if (request.status === "forfeited")
      return c.json(
        {
          ...state,
          error: "request_forfeited",
          status: request.status,
          requestId,
          quantity: request.quantity,
          items: [],
          nextCursor: null
        },
        409
      );
    if (request.status === "pending" || request.status === "seeded")
      return c.json(
        {
          ...state,
          error: "request_not_completed",
          status: request.status,
          requestId,
          quantity: request.quantity,
          items: [],
          nextCursor: null
        },
        409
      );
    const items = request.items;
    if (
      request.status !== "completed" ||
      !Array.isArray(items) ||
      items.length !== request.quantity ||
      new Set(items.map((item) => item.id)).size !== request.quantity ||
      items.some(
        (item) =>
          item.collection !== deployment.monsters ||
          item.requestKey !== requestKey ||
          item.originalKey !== request.originalKey ||
          item.typeKey !== request.typeKey ||
          !validId(item.tokenId) ||
          item.id !== boosterIdentity(deployment.monsters, item.tokenId)
      )
    )
      return c.json({ error: "booster_index_unavailable" }, 503);
    return c.json({
      ...state,
      requestId,
      status: request.status,
      quantity: request.quantity,
      items,
      nextCursor: null
    });
  });

  // Keep the cards and their artwork state on the same completed block.
  // Query-only adapters can still serve the original variant artwork.
  async function monsterSnapshot<T>(
    read: (
      state: Awaited<ReturnType<typeof snapshot>>,
      client?: PoolClient
    ) => Promise<T>
  ) {
    if (!pool.connect) return read(await snapshot());
    let ready = false;
    try {
      return await indexerTransaction(
        { connect: pool.connect.bind(pool) },
        async (client) => {
          const state = await snapshot(client);
          ready = true;
          return read(state, client);
        },
        true
      );
    } catch (error) {
      // The legacy API can serve the booster checkpoint without Ponder
      // readiness. Never bypass an explicit readiness gate or retry a list.
      if (ready || dependencies.readSnapshot) throw error;
      return read(await snapshot());
    }
  }

  async function attachGrading(
    client: PoolClient | undefined,
    deployment: BoosterDeployment,
    indexedBlock: string | null,
    monsters: BoosterMonster[]
  ) {
    if (!monsters.length) return;
    for (const monster of monsters) monster.grading = null;
    if (!client || !indexedBlock) return;

    // Grading is optional on booster-only deployments. Recover from a missing
    // projection or timeout without rerunning the opening journal or count.
    await client.query("SAVEPOINT artwork");
    try {
      await client.query("SET LOCAL statement_timeout='1000ms'");
      const grades = await readMonsterGrading(
        client,
        dependencies.schemaName,
        deployment,
        indexedBlock,
        monsters
      );
      for (const monster of monsters)
        monster.grading = grades.get(monster.tokenId) ?? null;
    } catch {
      await client.query("ROLLBACK TO SAVEPOINT artwork");
    }
    await client.query("RELEASE SAVEPOINT artwork");
  }

  router.get("/boosters/recent-openings", async (c) => {
    c.header("Cache-Control", "no-store");
    const requestedLimit = c.req.query("limit") ?? "12";
    if (!/^(?:[1-9]|1[0-9]|2[0-4])$/.test(requestedLimit))
      return c.json({ error: "invalid_limit" }, 400);
    const deployment = boosterDeployment();
    if (!deployment) return c.json({ error: "boosters_not_configured" }, 503);
    return monsterSnapshot(async (state, client) => {
      if (
        !state.enabled ||
        state.indexedBlock == null ||
        !validId(state.indexedBlock) ||
        state.indexedTimestamp == null ||
        !validId(state.indexedTimestamp) ||
        BigInt(state.indexedTimestamp) === 0n
      )
        return c.json({ error: "booster_index_unavailable" }, 503);
      const items = await recentBoosterOpenings(
        client ?? pool,
        schema,
        deployment,
        {
          indexedBlock: state.indexedBlock,
          indexedTimestamp: state.indexedTimestamp
        },
        monsterColumns,
        Number(requestedLimit)
      );
      await attachGrading(
        client,
        deployment,
        state.indexedBlock,
        items.map(({ monster }) => monster)
      );
      return c.json({ ...state, items });
    });
  });

  const listMonsters = async (c: Context, owner?: string) => {
    c.header("Cache-Control", "no-store");
    const cursor = c.req.query("after") ?? "0";
    const requestedLimit = c.req.query("limit") ?? "24";
    const sequenceMin = c.req.query("sequenceMin");
    const sequenceMax = c.req.query("sequenceMax");
    const originalOnly = c.req.query("originalOnly");
    const validSequence = (value: string | undefined) =>
      value === undefined ||
      (/^(0|[1-9][0-9]{0,9})$/.test(value) && Number(value) <= 4294967295);
    if (
      !validSequence(sequenceMin) ||
      !validSequence(sequenceMax) ||
      (sequenceMin !== undefined &&
        sequenceMax !== undefined &&
        Number(sequenceMin) > Number(sequenceMax)) ||
      (originalOnly !== undefined &&
        originalOnly !== "true" &&
        originalOnly !== "false")
    )
      return c.json({ error: "invalid_sequence_filter" }, 400);
    if (!validId(cursor)) return c.json({ error: "invalid_cursor" }, 400);
    if (!/^(?:[1-9][0-9]?|100)$/.test(requestedLimit))
      return c.json({ error: "invalid_limit" }, 400);
    const limit = Number(requestedLimit);
    const deployment = boosterDeployment();
    if (!deployment) return c.json({ error: "boosters_not_configured" }, 503);
    return monsterSnapshot(async (state, client) => {
      const db = client ?? pool;
      if (
        !state.enabled ||
        state.indexedBlock === null ||
        !validId(state.indexedBlock)
      )
        return c.json({ error: "booster_index_unavailable" }, 503);
      // Keep the collection total independent of pagination and browsing filters.
      // Both queries share the same deployment, visibility, and owner scope.
      const scope = `FROM ${schema}.booster_monster m
       LEFT JOIN ${schema}.booster_card_facts f ON f.id=m.id
       JOIN ${schema}.booster_type p ON p.id=m.type_key AND p.registry=$1 AND p.engine=$2
       JOIN ${schema}.booster_original o ON o.id=m.original_key AND o.collection=$3
         AND o.engine=$2 AND o.type_key=p.id
       JOIN ${schema}.booster_request r ON r.id=m.request_key AND r.engine=$2
         AND r.original_key=o.id AND r.rule_hash=p.rule_hash AND r.status='completed'
         AND r.opening=m.is_original
       WHERE m.collection=$3 AND NOT m.burned AND m.mint_block>0
         AND ((m.is_original AND m.id=o.id) OR (NOT m.is_original AND m.id<>o.id))
         AND m.mint_block<=$4::bigint AND ($5::text IS NULL OR m.owner=$5)`;
      const scopeParams = [
        deployment.registry,
        deployment.engine,
        deployment.monsters,
        state.indexedBlock,
        owner?.toLowerCase() ?? null
      ];
      const result = await db.query<BoosterMonster>(
        `SELECT ${monsterColumns}, f.sequence ${scope}
         AND m.token_id::numeric>$6::numeric
         AND (NOT $8::boolean OR m.is_original)
         AND ($9::bigint IS NULL OR f.sequence >= $9::bigint)
         AND ($10::bigint IS NULL OR f.sequence <= $10::bigint)
         ORDER BY m.token_id::numeric,m.id LIMIT $7`,
        [
          ...scopeParams,
          cursor,
          limit + 1,
          originalOnly === "true",
          originalOnly === "true" ? null : (sequenceMin ?? null),
          originalOnly === "true" ? null : (sequenceMax ?? null)
        ]
      );
      const count = await db.query<{ total: string }>(
        `SELECT count(*)::text AS total ${scope}`,
        scopeParams
      );
      const rows = result.rows;
      if (
        new Set(rows.map((item) => item.tokenId)).size !== rows.length ||
        rows.some(
          (item) =>
            !validId(item.tokenId) ||
            item.collection !== deployment.monsters ||
            item.id !== boosterIdentity(deployment.monsters, item.tokenId)
        )
      )
        return c.json({ error: "booster_index_unavailable" }, 503);
      const items = rows.slice(0, limit);
      await attachGrading(client, deployment, state.indexedBlock, items);
      return c.json({
        ...state,
        items,
        total: count.rows[0].total,
        nextCursor: rows.length > limit ? items.at(-1)!.tokenId : null
      });
    });
  };
  router.get("/boosters/monsters", (c) => listMonsters(c));

  router.get("/boosters/monsters/:collection/:tokenId", async (c) => {
    const { collection, tokenId } = c.req.param();
    if (!isAddress(collection) || !validId(tokenId))
      return c.json({ error: "invalid_monster_identity" }, 400);
    c.header("Cache-Control", "no-store");
    const deployment = boosterDeployment();
    if (!deployment) return c.json({ error: "boosters_not_configured" }, 503);
    const read = async (client?: PoolClient) => {
      const state = await snapshot(client);
      const result = await (client ?? pool).query<BoosterMonster>(
        `SELECT ${monsterColumns} FROM ${schema}.booster_monster m
        JOIN ${schema}.booster_type p ON p.id=m.type_key WHERE m.id=$1`,
        [boosterIdentity(collection, tokenId)]
      );
      const item = result.rows[0];
      if (!item) return c.json({ error: "monster_not_found" }, 404);
      const grades =
        client && state.indexedBlock
          ? await readMonsterGrading(
              client,
              dependencies.schemaName,
              deployment,
              state.indexedBlock,
              [item]
            )
          : null;
      return c.json({
        ...state,
        item: { ...item, grading: grades?.get(item.tokenId) ?? null }
      });
    };
    if (!pool.connect) return read();
    // A booster-only deployment or an unavailable portal projection must
    // never turn a valid card into a 404 or imply that it can be graded.
    return indexerTransaction(
      { connect: pool.connect.bind(pool) },
      async (client) => {
        await client.query("SET LOCAL statement_timeout='1000ms'");
        return read(client);
      },
      true
    ).catch(() => read());
  });

  for (const resource of ["originals", "monsters", "requests"] as const) {
    router.get(`/owners/:address/booster-${resource}`, async (c) => {
      const address = c.req.param("address");
      if (!isAddress(address)) return c.json({ error: "invalid_owner" }, 400);
      if (resource === "monsters") return listMonsters(c, address);
      const cursor = c.req.query("after") ?? "0";
      if (!validId(cursor)) return c.json({ error: "invalid_cursor" }, 400);
      const limit = Number(c.req.query("limit") ?? 50);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100)
        return c.json({ error: "invalid_limit" }, 400);
      const state = await snapshot();
      if (!state.enabled)
        return c.json({ ...state, items: [], nextCursor: null });
      const args = [address.toLowerCase(), cursor, limit + 1];
      let items: Record<string, unknown>[];
      if (resource === "originals") {
        const [result, packs] = await Promise.all([
          pool.query(
            `SELECT ${originalColumns} FROM ${schema}.booster_original
            WHERE owner=$1 AND NOT burned AND token_id::numeric>$2::numeric ORDER BY token_id::numeric LIMIT $3`,
            args
          ),
          pool.query(`SELECT ${typeColumns} FROM ${schema}.booster_type`)
        ]);
        items = result.rows.map((row) => ({
          ...row,
          pack: packs.rows.find((pack) => pack.id === row.typeKey)
        }));
      } else {
        const result = await pool.query(
          `SELECT ${requestColumns} FROM ${schema}.booster_request
          WHERE payer=$1 AND request_id::numeric>$2::numeric ORDER BY request_id::numeric LIMIT $3`,
          args
        );
        items = result.rows;
      }
      const more = items.length > limit;
      items = items.slice(0, limit);
      return c.json({
        ...state,
        items,
        nextCursor: more
          ? String(
              items.at(-1)![resource === "requests" ? "requestId" : "tokenId"]
            )
          : null
      });
    });
  }

  router.get("/owners/:address/booster-refunds", async (c) => {
    const address = c.req.param("address");
    if (!isAddress(address)) return c.json({ error: "invalid_owner" }, 400);
    const state = await snapshot();
    const result = state.enabled
      ? await pool.query(
          `SELECT engine, requester, credit::text,
      returned::text, withdrawn::text FROM ${schema}.booster_refund WHERE requester=$1`,
          [address.toLowerCase()]
        )
      : { rows: [] };
    return c.json({ ...state, items: result.rows });
  });
  app.route("/v1", router);
}
