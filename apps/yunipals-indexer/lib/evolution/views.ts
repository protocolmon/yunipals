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
import { crewAvailability } from "./crewAvailability.js";
import { validateEvolutionHistory, type EvolutionHistory } from "./art.js";

type CardState = {
  level?: 0 | 1 | 2 | 3;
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

type Grade = {
  tokenId: string;
  name: string;
  requestId: string;
  artworkHash: string | null;
};

function sourceIds(tokenId: string, state: CardState) {
  const ids = state.level
    ? state.sources?.slice(0, state.sourceCount)
    : [tokenId];
  if (!ids || ids.length !== (state.level === 2 ? 4 : state.level ? 2 : 1))
    throw new Error("Incomplete card ancestry.");
  return ids;
}

// Each query covers the entire page, including any partner outside the page.
// A plain booster may never have had an evolution event.
export async function readAdventureCards(
  db: PoolClient,
  ctx: EvolutionReadContext,
  owner: string,
  tokenIds: string[]
) {
  if (!tokenIds.length) return [];
  const { schema } = ctx;
  const block = ctx.block.toString();
  const grading = ctx.release.manifest.sources.find(
    (s) => s.id === "portals:8453:grading" && s.enabled
  )?.address;
  if (!grading) throw new Error("Missing grading source.");
  const states = await db.query<{ token: string; value: CardState }>(
    `SELECT DISTINCT ON(entity) split_part(entity,':',4) AS token,value
     FROM ${schema}.evolution_projection_version
     WHERE deployment=$1 AND domain='card' AND entity=ANY($2::text[]) AND block_number<=$3
     ORDER BY entity,block_number DESC,transaction_index DESC,log_index DESC`,
    [
      ctx.deployment,
      tokenIds.map((id) => `${ctx.deployment}:card:${id}`),
      block
    ]
  );
  const byToken = new Map(
    states.rows.map(({ token, value }) => [token, value])
  );
  const cards = tokenIds.map((tokenId) => {
    const state = byToken.get(tokenId) ?? {};
    return { tokenId, state, ids: sourceIds(tokenId, state) };
  });
  const ids = [...new Set(cards.flatMap((card) => card.ids))];
  // Minted traits and pack metadata are immutable. Never use the latest
  // booster owner for a page pinned to an earlier confirmed block.
  const { rows } = await db.query<
    EvolutionSource & { metadataURI: string | null }
  >(
    `SELECT e.args::jsonb->>'tokenId' AS "tokenId",split_part(m.original_key,':',3) AS "originalTokenId",
       t.pack_type_id AS "packTypeId", m.variant_id::int AS "variantId",m.monster_type::int AS "monsterType",
       m.color::int, m.horn::int, m.glitter::int,m.is_original AS "isOriginal",
       (e.args::jsonb->>'sequence')::int AS sequence,(e.args::jsonb->>'mintedAt')::float8 AS "mintedAt",
       t.metadata_base_uri || m.variant_id::text || '.json' AS "metadataURI"
     FROM ${schema}.canonical_event e
     LEFT JOIN ${schema}.booster_monster m ON m.id='8453:' || $2 || ':' || (e.args::jsonb->>'tokenId') AND m.mint_block<=$3
     LEFT JOIN ${schema}.booster_type t ON t.id=m.type_key
     WHERE e.source_id=$1 AND e.chain_id=8453 AND e.address=$2 AND e.name='CardFactsRecorded'
       AND e.block_number<=$3 AND e.args::jsonb->>'tokenId'=ANY($4::text[])`,
    [ctx.ownershipSourceId, ctx.cards, block, ids]
  );
  const facts = new Map(rows.map((row) => [row.tokenId, row]));
  if (facts.size !== rows.length) throw new Error("Duplicate indexed source.");
  const grades = await db.query<Grade>(
    `SELECT DISTINCT ON(args::jsonb->>'tokenId') args::jsonb->>'tokenId' AS "tokenId",
       name,args::jsonb->>'requestId' AS "requestId",args::jsonb->>'artworkHash' AS "artworkHash"
     FROM ${schema}.canonical_event WHERE source_id='portals:8453:grading' AND chain_id=8453 AND address=$1
     AND name IN ('GradingRequested','GradingCompleted') AND args::jsonb->>'tokenId'=ANY($2::text[])
     AND block_number<=$3 ORDER BY args::jsonb->>'tokenId',block_number DESC,transaction_index DESC,log_index DESC`,
    [grading, tokenIds, block]
  );
  const gradeByToken = new Map(grades.rows.map((row) => [row.tokenId, row]));
  return cards.flatMap(({ tokenId, state, ids }) => {
    // Older, unsupported base cards have no recorded facts. Missing parents
    // of a known fusion indicate an incomplete snapshot instead.
    if (!state.level && !facts.has(tokenId)) return [];
    const sources = ids.map((id) => {
      const row = facts.get(id);
      if (!row?.metadataURI) throw new Error("Missing indexed source.");
      const { metadataURI, ...source } = row;
      return source;
    });
    const grade = gradeByToken.get(tokenId);
    const graded = grade?.name === "GradingCompleted";
    const metadataURI =
      state.metadataURI ??
      (!state.level && !state.artVersion
        ? facts.get(tokenId)?.metadataURI
        : null);
    if (!metadataURI) throw new Error("Missing indexed metadata.");
    return [
      {
        card: {
          tokenId,
          owner,
          sources,
          level: state.level ?? 0,
          effectiveSequence: effectiveSequence(sources),
          artVersion: state.artVersion ?? "0",
          localDoses: state.doses?.length ?? 0,
          presence: state.presence ?? 0,
          finish: state.finish ?? 0,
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
        state,
        grade: graded ? { ...grade, grading } : null
      }
    ];
  });
}

export async function readAdventureOwner(
  db: PoolClient,
  ctx: EvolutionReadContext,
  tokenId: string
) {
  const { schema } = ctx;
  const block = ctx.block.toString();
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

  return owner;
}

// A legacy release without birth events cannot prove an empty collection
// or a missing newborn. Surface the gap instead of hiding eligible cards.
export function requirePickerCoverage(ctx: EvolutionReadContext) {
  const source = ctx.release.manifest.sources.find(
    (s) => s.id === ctx.ownershipSourceId && s.enabled
  );
  if (!source?.events.includes("CardFactsRecorded"))
    throw new Error("Card facts are not indexed.");
}

export async function readOwnedTokens(
  db: PoolClient,
  ctx: EvolutionReadContext,
  owner: string,
  after = "0",
  limit?: number
) {
  if (owner === zeroAddress) return [];
  const { rows } = await db.query<{ token: string }>(
    `SELECT token FROM (
      SELECT DISTINCT ON(args::jsonb->>'tokenId') args::jsonb->>'tokenId' AS token, lower(args::jsonb->>'to') AS owner
      FROM ${ctx.schema}.canonical_event WHERE source_id=$5 AND chain_id=8453 AND address=$1 AND name='Transfer' AND block_number<=$2
      ORDER BY args::jsonb->>'tokenId',block_number DESC,transaction_index DESC,log_index DESC
    ) t WHERE owner=$3 AND token::numeric>$4 ORDER BY token::numeric LIMIT $6`,
    [
      ctx.cards,
      ctx.block.toString(),
      owner,
      after,
      ctx.ownershipSourceId,
      limit ?? null
    ]
  );
  return rows.map(({ token }) => token);
}

export async function readAdventureView(
  db: PoolClient,
  ctx: EvolutionReadContext,
  tokenId: string
) {
  const owner = await readAdventureOwner(db, ctx, tokenId);
  const [detail] = await readAdventureCards(db, ctx, owner, [tokenId]);
  if (!detail) throw new Error("Missing indexed source.");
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
  const ancestry = await history(tokenId, detail.state, 0);
  validateEvolutionHistory(ancestry);
  return {
    card: { ...detail.card, history: ancestry },
    grade: detail.grade,
    timestamp: ctx.timestamp,
    block: ctx.block,
    hash: ctx.hash
  };
}

async function readAdventureEvents(db: PoolClient, ctx: EvolutionReadContext) {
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
  return {
    adventurePaused: event("RandomnessPaused")?.paused ?? false,
    evolutionPaused: event("RequestsPaused")?.paused ?? false,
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

export async function readAdventureOverview(
  db: PoolClient,
  ctx: EvolutionReadContext
) {
  const events = await readAdventureEvents(db, ctx);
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
    ...events,
    serumRemaining: sponsoredSerumLimit - fees.serums,
    fusionRemaining: sponsoredFusionLimit - fees.fusions
  };
}

export async function readCrewAvailability(
  db: PoolClient,
  ctx: EvolutionReadContext,
  owner: string,
  day: number
) {
  const { crew } = await readAdventureEvents(db, ctx);
  if (day !== crew.day)
    throw new PortalUserError(
      "Waiting for today's confirmed crew requirements. Please retry.",
      409
    );
  if (!crew.enabled || !crew.ready)
    throw new PortalUserError(
      "Today's crew requirements are not ready yet.",
      409
    );
  requirePickerCoverage(ctx);
  const tokens = await readOwnedTokens(db, ctx, owner);
  const snapshot = {
    day,
    timestamp: ctx.timestamp,
    block: ctx.block,
    hash: ctx.hash
  };
  // No newborn in this wallet means a crew is impossible. Avoid loading
  // traits or state for a large wallet in this common case.
  const births = await db.query(
    `SELECT 1 FROM ${ctx.schema}.canonical_event
     WHERE chain_id=8453 AND source_id=$1 AND address=$2 AND name='CardFactsRecorded' AND block_number<=$3
     AND args::jsonb->>'tokenId'=ANY($4::text[])
     AND (args::jsonb->>'mintedAt')::numeric >= $5
     AND (args::jsonb->>'mintedAt')::numeric < $6 LIMIT 1`,
    [
      ctx.ownershipSourceId,
      ctx.cards,
      ctx.block.toString(),
      tokens,
      day * 86400,
      (day + 1) * 86400
    ]
  );
  if (!births.rows.length)
    return {
      ...snapshot,
      canFormCrew: false,
      missingSlots: tokens.length ? [] : [0, 1, 2],
      needsNewborn: true,
      needsDistinct: tokens.length < 3
    };
  const availability = crewAvailability(crew);
  const batchSize = 96;
  for (let offset = 0; offset < tokens.length; offset += batchSize) {
    const candidates = await readAdventureCards(
      db,
      ctx,
      owner,
      tokens.slice(offset, offset + batchSize)
    );
    for (const { card } of candidates) {
      if (
        card.graded ||
        card.reservedBy ||
        card.transferLocked ||
        card.nextAdventureAt > ctx.timestamp ||
        card.pendingAdventure ||
        card.pendingEvolution ||
        card.pendingGrade
      )
        continue;
      availability.add(card);
      const result = availability.result();
      if (result.canFormCrew) return { ...snapshot, ...result };
    }
  }
  return { ...snapshot, ...availability.result() };
}
