import type { PoolClient } from "pg";
import { zeroAddress } from "viem";
import {
  effectiveSequence,
  sponsoredFusionLimit,
  sponsoredSerumLimit,
  type EvolutionSource,
  type SerumDose
} from "@protopals/yunipals-market-core/serums";
import type { EvolutionReadContext } from "../../../../packages/yunipals-indexer-server/src/evolution.js";
import { PortalUserError } from "../portals/errors.js";
import { validateEvolutionHistory, type EvolutionHistory } from "./art.js";

type CardState = {
  level?: number;
  parentA?: string;
  parentB?: string;
  sources?: string[];
  sourceCount?: number;
  artVersion?: string;
  doses?: SerumDose[];
  presence?: number;
  finish?: number;
  nextAdventureAt?: string;
  unused?: SerumDose | null;
  pendingAdventure?: string | null;
  pendingEvolution?: string | null;
  reservedBy?: string | null;
  transferLocked?: boolean;
  metadataURI?: string;
};

// Read only versions at the confirmed boundary, including the last state of
// consumed parents. A plain booster may never have had an evolution event.
async function cardState(
  db: PoolClient,
  ctx: EvolutionReadContext,
  tokenId: string
) {
  const { rows } = await db.query<{ value: CardState }>(
    `SELECT value FROM ${ctx.schema}.evolution_projection_version
     WHERE deployment=$1 AND domain='card' AND entity=$2 AND block_number<=$3
     ORDER BY block_number DESC,transaction_index DESC,log_index DESC LIMIT 1`,
    [ctx.deployment, `${ctx.deployment}:card:${tokenId}`, ctx.block.toString()]
  );
  return rows[0]?.value ?? {};
}

export async function readAdventureView(
  db: PoolClient,
  ctx: EvolutionReadContext,
  tokenId: string
) {
  const { schema } = ctx;
  const block = ctx.block.toString();
  const grading = ctx.release.manifest.sources.find(
    (s) => s.id === "portals:8453:grading" && s.enabled
  )?.address;
  if (!grading) throw new Error("Missing grading source.");
  const owner = (
    await db.query<{ owner: string }>(
      `SELECT lower(args::jsonb->>'to') AS owner FROM ${schema}.canonical_event
     WHERE source_id=$1 AND chain_id=8453 AND address=$2 AND name='Transfer'
       AND args::jsonb->>'tokenId'=$3 AND block_number<=$4
     ORDER BY block_number DESC,transaction_index DESC,log_index DESC LIMIT 1`,
      [ctx.ownershipSourceId, ctx.cards, tokenId, block]
    )
  ).rows[0]?.owner;
  if (!owner || owner === zeroAddress)
    throw new PortalUserError("Card is not available.", 404);

  const state = await cardState(db, ctx, tokenId);
  async function history(
    id: string,
    value: CardState,
    depth: number
  ): Promise<EvolutionHistory> {
    const parents: EvolutionHistory[] = [];
    if (value.level) {
      if (depth >= 2 || !value.parentA || !value.parentB)
        throw new Error("Invalid fusion parents.");
      for (const parent of [value.parentA, value.parentB]) {
        parents.push(
          await history(parent, await cardState(db, ctx, parent), depth + 1)
        );
      }
    }
    return {
      tokenId: id,
      level: value.level ?? 0,
      presence: value.presence ?? 0,
      finish: value.finish ?? 0,
      doses: value.doses ?? [],
      parents
    };
  }
  const ancestry = await history(tokenId, state, 0);
  validateEvolutionHistory(ancestry);
  const ids = state.level
    ? state.sources?.slice(0, state.sourceCount)
    : [tokenId];
  if (!ids || ids.length !== (state.level === 2 ? 4 : state.level ? 2 : 1))
    throw new Error("Incomplete card ancestry.");

  // Minted traits and pack metadata are immutable. Ownership and all mutable
  // fields come from the bounded events above, never the latest owner column.
  const { rows } = await db.query<EvolutionSource & { metadataURI: string }>(
    `SELECT m.token_id AS "tokenId",split_part(m.original_key,':',3) AS "originalTokenId",
       t.pack_type_id AS "packTypeId", m.variant_id::int AS "variantId",m.monster_type::int AS "monsterType",
       m.color::int, m.horn::int, m.glitter::int,m.is_original AS "isOriginal",
       (e.args::jsonb->>'sequence')::int AS sequence,(e.args::jsonb->>'mintedAt')::float8 AS "mintedAt",
       t.metadata_base_uri || m.variant_id::text || '.json' AS "metadataURI"
     FROM ${schema}.canonical_event e
     JOIN ${schema}.booster_monster m ON m.id='8453:' || $2 || ':' || (e.args::jsonb->>'tokenId')
     JOIN ${schema}.booster_type t ON t.id=m.type_key
     WHERE e.source_id=$1 AND e.chain_id=8453 AND e.address=$2 AND e.name='CardFactsRecorded'
       AND e.block_number<=$3 AND m.mint_block<=$3 AND e.args::jsonb->>'tokenId'=ANY($4::text[])
     ORDER BY array_position($4::text[],m.token_id)`,
    [ctx.ownershipSourceId, ctx.cards, block, ids]
  );
  if (rows.length !== ids.length || rows.some((r, i) => r.tokenId !== ids[i]))
    throw new Error("Missing indexed source.");
  const sources = rows.map(({ metadataURI, ...source }) => source);
  const grade = (
    await db.query<{
      name: string;
      requestId: string;
      artworkHash: string | null;
    }>(
      `SELECT name,args::jsonb->>'requestId' AS "requestId",args::jsonb->>'artworkHash' AS "artworkHash"
     FROM ${schema}.canonical_event WHERE source_id='portals:8453:grading' AND chain_id=8453 AND address=$1
     AND name IN ('GradingRequested','GradingCompleted') AND args::jsonb->>'tokenId'=$2
     AND block_number<=$3 ORDER BY block_number DESC,transaction_index DESC,log_index DESC LIMIT 1`,
      [grading, tokenId, block]
    )
  ).rows[0];
  const graded = grade?.name === "GradingCompleted";
  const metadataURI =
    state.metadataURI ??
    (!state.level && !state.artVersion ? rows[0].metadataURI : null);
  if (!metadataURI) throw new Error("Missing indexed metadata.");
  return {
    card: {
      tokenId,
      owner,
      sources,
      history: ancestry,
      level: ancestry.level,
      effectiveSequence: effectiveSequence(sources),
      artVersion: state.artVersion ?? "0",
      localDoses: ancestry.doses.length,
      presence: ancestry.presence,
      finish: ancestry.finish,
      nextAdventureAt: Number(state.nextAdventureAt ?? 0),
      unused: state.unused ?? null,
      pendingAdventure: state.pendingAdventure ?? null,
      pendingEvolution: state.pendingEvolution ?? null,
      pendingGrade: grade && !graded ? grade.requestId : null,
      graded,
      reservedBy: state.reservedBy ?? null,
      transferLocked: state.transferLocked ?? false,
      metadataURI
    },
    grade: graded ? { ...grade, grading } : null,
    timestamp: ctx.timestamp,
    block: ctx.block,
    hash: ctx.hash
  };
}

export async function readAdventureOverview(
  db: PoolClient,
  ctx: EvolutionReadContext
) {
  const day = Math.floor(ctx.timestamp / 86400);
  const { rows } = await db.query<{
    name: string;
    args: {
      paused: boolean;
      requestId: string;
      color: number;
      monsterType: number;
    };
  }>(
    `SELECT DISTINCT ON(name) name,args::jsonb AS args FROM ${ctx.schema}.canonical_event
     WHERE chain_id=8453 AND block_number<=$1 AND (
       (source_id='evolution:8453:adventures' AND address=$2 AND
        (name IN ('RandomnessPaused','CrewAdventuresEnabled')
         OR (name IN ('DailyCrewRequested','DailyCrewReady') AND args::jsonb->>'day'=$4)))
       OR (source_id='evolution:8453:evolution' AND address=$3 AND name='RequestsPaused'))
     ORDER BY name,block_number DESC,transaction_index DESC,log_index DESC`,
    [ctx.block.toString(), ctx.adventures, ctx.evolution, String(day)]
  );
  const event = (name: string) => rows.find((r) => r.name === name)?.args;
  const requested = event("DailyCrewRequested");
  const ready = event("DailyCrewReady");
  if (ready && ready.requestId !== requested?.requestId)
    throw new Error("Inconsistent daily draw.");
  // A sponsored fee event precedes the request. Count the merged job once
  // even when the worker or randomness settlement has written more versions.
  const {
    rows: [fees]
  } = await db.query<{ serums: number; fusions: number }>(
    `SELECT coalesce(max((value->>'sponsoredSerumsUsed')::int),0) AS serums,
       count(*) FILTER (WHERE value->>'sponsored'='true' AND value->>'parentB'<>'0')::int AS fusions
     FROM (SELECT DISTINCT ON(entity) value FROM ${ctx.schema}.evolution_projection_version
       WHERE deployment=$1 AND domain='job' AND block_number<=$2
       ORDER BY entity,block_number DESC,transaction_index DESC,log_index DESC) jobs`,
    [ctx.deployment, ctx.block.toString()]
  );
  return {
    adventurePaused: event("RandomnessPaused")?.paused ?? false,
    evolutionPaused: event("RequestsPaused")?.paused ?? false,
    serumRemaining: sponsoredSerumLimit - fees.serums,
    fusionRemaining: sponsoredFusionLimit - fees.fusions,
    crew: {
      enabled: !!event("CrewAdventuresEnabled"),
      day,
      timestamp: ctx.timestamp,
      requestId: requested?.requestId ?? "0",
      color: ready?.color ?? 0,
      monsterType: ready?.monsterType ?? 0,
      ready: !!ready
    }
  };
}
