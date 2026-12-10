import { z } from "zod";
import { portalGradingAbi } from "@protopals/yunipals-market-core/portalAbi";
import { portalCardAbi, type PortalChain } from "./chain.js";
import { publishedSlabSchema } from "./publication.js";
import type { PortalStore } from "./store.js";

const uint = z.string().regex(/^\d+$/);
const asset = z.object({ uri: z.string().min(1), hash: z.string() });
const requestSchema = z
  .object({
    tokenId: uint,
    submitter: z.string(),
    portalId: uint,
    kindId: uint,
    roundId: uint,
    acceptedAt: uint,
    artVersion: uint,
    input: asset
  })
  .passthrough();
const publicationSchema = z
  .object({
    originalArtwork: asset.optional(),
    request: requestSchema,
    result: z
      .object({
        artwork: asset,
        scores: z.array(z.number().int().min(1).max(100)).length(4),
        copied: z.boolean(),
        reportURI: z.string(),
        spellURI: z.string(),
        completedAt: uint
      })
      .passthrough(),
    slab: publishedSlabSchema
  })
  .passthrough();

/** Resolve this once in the publisher/backfill, never while displaying a grade. */
export async function publishedOriginalArtwork(
  chain: PortalChain,
  request: Pick<
    Awaited<ReturnType<PortalChain["request"]>>,
    "tokenId" | "artVersion" | "input"
  >,
  blockNumber: bigint
) {
  if (request.artVersion === 0n) return request.input;
  const evolution = await chain.evolutionState(request.tokenId, blockNumber);
  if (evolution?.history.level) return request.input;
  const provenance = await chain.client.readContract({
    address: chain.deployment.cards,
    abi: portalCardAbi,
    functionName: "provenance",
    args: [request.tokenId],
    blockNumber
  });
  return chain.client.readContract({
    address: chain.deployment.grading,
    abi: portalGradingAbi,
    functionName: "baseArt",
    args: [provenance[2]],
    blockNumber
  });
}

/** Publication is the release boundary. This reader needs only private SQL,
 * without an RPC client, source readiness checks or artifact rereads. */
export async function publishedCard(
  store: PortalStore,
  origin: string,
  tokenId: string,
  before?: bigint
) {
  const { rows } = await store.db.query<{
    total: string;
    first: unknown;
    page: { requestId: string; spell: string; result: unknown }[];
  }>(
    `WITH history AS (
      SELECT request_id,spell,result,row_number() OVER (ORDER BY request_id)-1 AS position
      FROM portal_v1_publication WHERE deployment=$1 AND token_id=$2
    ), summary AS (SELECT count(*) AS total FROM history)
    SELECT total::text,
      (SELECT result FROM history ORDER BY position LIMIT 1) AS first,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('requestId',request_id::text,'spell',spell,'result',result) ORDER BY position)
        FROM history WHERE position < LEAST(COALESCE($3::numeric,total),total)
        AND position >= GREATEST(LEAST(COALESCE($3::numeric,total),total)-10,0)), '[]'::jsonb) AS page
    FROM summary`,
    [store.deployment, tokenId, before?.toString() ?? null]
  );
  const row = rows[0];
  if (!row || row.total === "0") return null;
  const parsedFirst = publicationSchema.safeParse(row.first);
  if (!parsedFirst.success) return null;
  const first = parsedFirst.data;
  // Older version-zero publications already contain their original artwork.
  // Older serum/fusion records need the one-time original-artwork backfill.
  const originalArtwork =
    first.originalArtwork ??
    (first.request.artVersion === "0" ? first.request.input : null);
  if (!originalArtwork) return null;
  const publication = row.page.map((entry) => ({
    ...entry,
    result: publicationSchema.parse(entry.result)
  }));
  const count = BigInt(row.total);
  const end = before !== undefined && before < count ? before : count;
  const start = end > 10n ? end - 10n : 0n;

  // Gifts are indexed independently. The table is absent on installations
  // without gifts; never initialize a chain client just to discover that.
  const installed = await store.db.query<{ present: boolean }>(
    "SELECT to_regclass('gift_v1_event') IS NOT NULL AS present"
  );
  const promo = installed.rows[0]?.present
    ? (
        await store.db.query<{ giftId: string; openedAt: string }>(
          `SELECT args->>'giftId' AS "giftId",args->>'openedAt' AS "openedAt"
         FROM gift_v1_event WHERE scope=$1 AND token_id=$2 AND name='PromoGranted'
         ORDER BY block DESC,log_index DESC LIMIT 1`,
          [`${store.deployment}:gifts-v1`, tokenId]
        )
      ).rows[0]
    : undefined;
  return {
    tokenId,
    historyCount: row.total,
    pending: "0",
    originalArtwork,
    history: publication.map(({ requestId, result }) => ({
      id: requestId,
      request: result.request,
      result: result.result,
      portalMatch:
        result.slab.portalMatch ??
        (BigInt(result.request.acceptedAt) > 0n &&
          BigInt(result.request.roundId) > 0n)
    })),
    publication,
    publicationPending: false,
    processing: null,
    nextBefore: start > 0n ? start.toString() : null,
    ...(promo
      ? { promo, promoImage: `${origin}/v1/portals/gifts/promo/${tokenId}.png` }
      : {})
  };
}

/** Deployment migration for publications made before original-art capture. */
export async function backfillPublishedCardArtwork(runtime: {
  chain: PortalChain;
  store: PortalStore;
}) {
  let after = "0";
  let updated = 0;
  while (true) {
    const { rows } = await runtime.store.db.query<{
      requestId: string;
      block: string;
      result: unknown;
    }>(
      `SELECT request_id::text AS "requestId",publication_block::text AS block,result
       FROM portal_v1_publication WHERE deployment=$1 AND request_id>$2::numeric
       AND result->'originalArtwork' IS NULL ORDER BY request_id LIMIT 100`,
      [runtime.store.deployment, after]
    );
    if (!rows.length) return { updated };
    for (const row of rows) {
      after = row.requestId;
      const publication = publicationSchema.parse(row.result);
      const request = publication.request;
      const originalArtwork = await publishedOriginalArtwork(
        runtime.chain,
        {
          tokenId: BigInt(request.tokenId),
          artVersion: BigInt(request.artVersion),
          input: { ...request.input, hash: request.input.hash as `0x${string}` }
        },
        BigInt(row.block)
      );
      const saved = await runtime.store.db.query(
        `UPDATE portal_v1_publication SET result=jsonb_set(result,'{originalArtwork}',$4::jsonb)
         WHERE deployment=$1 AND request_id=$2 AND result=$3::jsonb RETURNING request_id`,
        [
          runtime.store.deployment,
          row.requestId,
          JSON.stringify(row.result),
          JSON.stringify(originalArtwork)
        ]
      );
      updated += saved.rows.length;
    }
  }
}
