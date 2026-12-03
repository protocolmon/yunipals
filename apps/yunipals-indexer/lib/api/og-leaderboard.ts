import type { Hono } from "hono";
import type { Pool } from "pg";
import { isSolanaAddress } from "../solana/das.js";
import { scoreFormula, scoreVersion } from "../leaderboard/score.js";

const metrics = {
  "collector-score": { column: "collector_score", label: "Collector score" },
  "total-rarity": { column: "total_rarity", label: "Total rarity" },
  "monster-count": { column: "monster_count", label: "Monster count" },
  "unique-types": { column: "unique_types", label: "Unique types" },
  "special-count": { column: "special_count", label: "Special count" },
  "glitter-count": { column: "glitter_count", label: "Glitter count" }
} as const;
type Metric = keyof typeof metrics;
type Cursor = {
  metric: Metric;
  snapshot: string;
  score: string;
  monsterCount: number;
  owner: string;
};
type Snapshot = { ready: boolean; identity: string; updatedAt: string | null };
type Entry = {
  rank: number;
  owner: string;
  walletNetwork: "evm" | "solana";
  ensName: string | null;
  score: string;
  monsterCount: number;
  totalRarity: string;
  uniqueTypes: number;
  specialCount: number;
  glitterCount: number;
  collectorScore: string;
};
function decodeCursor(raw: string): Cursor | null {
  try {
    const value = JSON.parse(Buffer.from(raw, "base64url").toString());
    return typeof value.snapshot === "string" &&
      Object.hasOwn(metrics, value.metric) &&
      typeof value.score === "string" &&
      /^\d+(\.\d+)?$/.test(value.score) &&
      Number.isSafeInteger(value.monsterCount) &&
      value.monsterCount >= 0 &&
      typeof value.owner === "string" &&
      (/^0x[0-9a-f]{40}$/.test(value.owner) || isSolanaAddress(value.owner))
      ? value
      : null;
  } catch {
    return null;
  }
}

/** All source validation, global ranks, and cursor identity share one SQL
 * statement snapshot. Solana addresses retain their case and their identity. */
export function ogLeaderboardSource(relation: string, includeSolana: boolean) {
  const fields =
    "owner,monster_count,total_rarity,unique_types,special_count,glitter_count,collector_score,updated_at";
  return `WITH evm AS MATERIALIZED (
    SELECT ${fields},'evm'::text AS wallet_network FROM ${relation}
    WHERE scope='ethereum+polygon+bnb'
  ), solana_state AS (
    ${
      includeSolana
        ? `SELECT r.id,r.completed_at FROM solana_indexer.sync_state s
    JOIN solana_indexer.scan_run r ON r.id=s.published_run_id
    JOIN solana_indexer.manifest m ON m.singleton AND m.checksum=r.manifest_checksum AND m.asset_count=r.asset_count
    WHERE s.singleton AND r.state='published'
      AND r.completed_at<=now() AND r.completed_at>now()-interval '24 hours'`
        : "SELECT NULL::bigint AS id,NULL::timestamptz AS completed_at WHERE false"
    }
  ), holders AS MATERIALIZED (
    SELECT * FROM evm
    ${
      includeSolana
        ? `UNION ALL SELECT ${fields},'solana'::text AS wallet_network
    FROM solana_indexer.wallet_stats WHERE published_run_id=(SELECT id FROM solana_state)`
        : ""
    }
  ), snapshot AS (
    SELECT ${includeSolana ? "EXISTS(SELECT 1 FROM solana_state)" : "true"} AS ready,
      json_build_array('og-v1',max(evm.updated_at),(SELECT id::text FROM solana_state))::text AS identity,
      LEAST(max(evm.updated_at),(SELECT completed_at FROM solana_state)) AS updated_at
    FROM evm
  )`;
}

export function registerOgLeaderboardRoutes(
  app: Hono,
  deps: {
    pool: Pick<Pool, "query">;
    relation: string;
    solanaEnabled: () => boolean;
    ensJoin: (owner: string) => string;
    resolveOwner: (input: string) => Promise<{
      owner: string;
      ownerInput: string;
      ownerName: string | null;
      resolvedAddresses: Partial<Record<string, string>>;
    }>;
  }
) {
  const selection = () => ({
    category: "og",
    chain: null,
    chains: [
      "ethereum",
      "polygon",
      "bnb",
      ...(deps.solanaEnabled() ? ["solana"] : [])
    ]
  });
  const source = () => ogLeaderboardSource(deps.relation, deps.solanaEnabled());
  // New callers select a collection category; legacy chain-scoped APIs remain available.
  app.get("/v1/leaderboards", async (c, next) => {
    if (c.req.query("category") !== "og") return next();
    if (c.req.queries("chain")?.length)
      return c.json({ error: "conflicting_leaderboard_scope" }, 400);
    const result = await deps.pool.query<
      Snapshot & { wallets: number }
    >(`${source()}
      SELECT ready,identity,updated_at AS "updatedAt",(SELECT count(*)::int FROM holders) AS wallets FROM snapshot`);
    const row = result.rows[0];
    if (!row.ready)
      return c.json({ error: "solana_ownership_unavailable" }, 503);
    return c.json({
      ...selection(),
      wallets: row.wallets,
      updatedAt: row.updatedAt,
      collectorScore: { version: scoreVersion, formula: scoreFormula },
      items: Object.entries(metrics).map(([slug, value]) => ({
        slug,
        label: value.label
      }))
    });
  });
  app.get("/v1/leaderboards/:metric", async (c, next) => {
    if (c.req.query("category") !== "og") return next();
    if (c.req.queries("chain")?.length)
      return c.json({ error: "conflicting_leaderboard_scope" }, 400);
    const metric = c.req.param("metric") as Metric;
    if (!Object.hasOwn(metrics, metric))
      return c.json({ error: "Unknown leaderboard" }, 404);
    const limit = Number(c.req.query("limit") ?? 50);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
      return c.json({ error: "invalid_limit" }, 400);
    const raw = c.req.query("cursor");
    const cursor = raw ? decodeCursor(raw) : null;
    if (raw && (!cursor || cursor.metric !== metric))
      return c.json({ error: "invalid_cursor" }, 400);
    const column = metrics[metric].column;
    const result = await deps.pool.query<Snapshot & { items: Entry[] }>(
      `${source()}, ranked AS (
      SELECT *,dense_rank() OVER (ORDER BY ${column} DESC)::int AS rank FROM holders WHERE ${column}>0
    ), page AS (
      SELECT rank,owner,wallet_network AS "walletNetwork",selected_ens.name AS "ensName",
        ${column}::text AS score,monster_count AS "monsterCount",total_rarity::text AS "totalRarity",
        unique_types AS "uniqueTypes",special_count AS "specialCount",glitter_count AS "glitterCount",
        collector_score::text AS "collectorScore"
      FROM ranked ${deps.ensJoin("ranked.owner")} WHERE ($1::numeric IS NULL OR ${column}<$1
        OR (${column}=$1 AND monster_count<$2)
        OR (${column}=$1 AND monster_count=$2 AND owner COLLATE "C">$3 COLLATE "C"))
      ORDER BY ${column} DESC,monster_count DESC,owner COLLATE "C" LIMIT $4
    ) SELECT ready,identity,updated_at AS "updatedAt",
      COALESCE((SELECT json_agg(page ORDER BY score::numeric DESC,"monsterCount" DESC,owner COLLATE "C") FROM page),'[]'::json) AS items FROM snapshot`,
      [
        cursor?.score ?? null,
        cursor?.monsterCount ?? null,
        cursor?.owner ?? null,
        limit + 1
      ]
    );
    const row = result.rows[0];
    if (!row.ready)
      return c.json({ error: "solana_ownership_unavailable" }, 503);
    if (cursor && cursor.snapshot !== row.identity)
      return c.json({ error: "leaderboard_snapshot_changed" }, 409);
    const items = row.items.slice(0, limit).map((item) => ({
      ...item,
      updatedAt: row.updatedAt
    }));
    const last = items.at(-1);
    return c.json({
      ...selection(),
      metric,
      label: metrics[metric].label,
      scoreVersion: metric === "collector-score" ? scoreVersion : null,
      items,
      updatedAt: row.updatedAt,
      nextCursor:
        row.items.length > limit && last
          ? Buffer.from(
              JSON.stringify({
                metric,
                snapshot: row.identity,
                score: last.score,
                monsterCount: last.monsterCount,
                owner: last.owner
              } satisfies Cursor)
            ).toString("base64url")
          : null
    });
  });
  app.get("/v1/owners/:address/leaderboard", async (c, next) => {
    if (c.req.query("category") !== "og") return next();
    if (c.req.queries("chain")?.length)
      return c.json({ error: "conflicting_leaderboard_scope" }, 400);
    const input = c.req.param("address");
    const solana = isSolanaAddress(input);
    const identity = solana
      ? {
          owner: input,
          ownerInput: input,
          ownerName: null,
          resolvedAddresses: { solana: input }
        }
      : await deps.resolveOwner(input);
    const rankFields = Object.values(metrics)
      .map(
        ({ column }) =>
          `dense_rank() OVER (ORDER BY ${column} DESC)::int AS ${column}_rank`
      )
      .join(",");
    const result = await deps.pool.query<
      Snapshot & { profile: Record<string, unknown> | null }
    >(
      `${source()}, ranked AS (
      SELECT *,${rankFields} FROM holders
    ), profile AS (
      SELECT owner,wallet_network AS "walletNetwork",selected_ens.name AS "ensName",
        monster_count AS "monsterCount",total_rarity::text AS "totalRarity",unique_types AS "uniqueTypes",
        special_count AS "specialCount",glitter_count AS "glitterCount",collector_score::text AS "collectorScore",
        monster_count_rank AS "monsterCountRank",total_rarity_rank AS "totalRarityRank",unique_types_rank AS "uniqueTypesRank",
        special_count_rank AS "specialCountRank",glitter_count_rank AS "glitterCountRank",collector_score_rank AS "collectorScoreRank"
      FROM ranked ${deps.ensJoin("ranked.owner")} WHERE owner=$1 AND wallet_network=$2
    ) SELECT ready,updated_at AS "updatedAt",(SELECT row_to_json(profile) FROM profile) AS profile FROM snapshot`,
      [identity.owner, solana ? "solana" : "evm"]
    );
    const row = result.rows[0];
    if (!row.ready)
      return c.json({ error: "solana_ownership_unavailable" }, 503);
    if (!row.profile)
      return c.json({ error: "Wallet has no active OG monsters" }, 404);
    return c.json({
      ...row.profile,
      ...identity,
      ...selection(),
      updatedAt: row.updatedAt,
      scoreVersion
    });
  });
}
