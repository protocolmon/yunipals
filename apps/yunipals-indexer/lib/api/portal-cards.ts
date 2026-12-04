import type { PoolClient } from "pg";
import type { BoosterDeployment } from "../boosters/config.js";
import { sqlIdentifier } from "../offchain/sql.js";

export type PortalCardsInput = {
  owner: string;
  grading: string;
  collection: string;
  portalIds: string[];
  after: string;
  tokenId: string | null;
};
type Source = {
  tokenId: string;
  packId: string | null;
  known: boolean;
  matchingPortals: string[];
};
type Card = { tokenId: string; level: number; sources: Source[] };

/** Display-only eligibility, read in the caller's completed-block snapshot.
 * Page before expanding sources: at most 13 cards, four sources and 11 portals.
 * Pack artwork compatibility is not in TypeActivated; callers must resolve it
 * separately rather than assume that matching catalogs imply compatible packs.
 * Metadata stays on the canonical card endpoint (including PROMO/evolved art).
 */
export async function readPortalCards(
  db: Pick<PoolClient, "query">,
  schemaName: string,
  deployment: BoosterDeployment,
  input: PortalCardsInput,
  evolution?: string
) {
  const schema = sqlIdentifier(schemaName);
  const params = [
    input.owner,
    input.grading,
    input.collection,
    deployment.monsters,
    deployment.registry,
    deployment.engine,
    evolution ?? "",
    input.after,
    input.tokenId,
    input.portalIds
  ];
  const config = await db.query<{ packId: string }>(
    `SELECT pack_type_id AS "packId" FROM ${schema}.portal_eligibility_config
     WHERE id=$1 AND collection=$2 AND cards=$3`,
    [input.grading, input.collection, deployment.monsters]
  );
  if (config.rows.length !== 1)
    throw new Error("Eligibility configuration not indexed.");
  const portals = await db.query<{ id: string }>(
    `SELECT id FROM ${schema}.portal_eligibility_portal WHERE id=ANY($1::text[])`,
    [input.portalIds.map((id) => `8453:${input.collection}:${id}`)]
  );
  if (portals.rows.length !== input.portalIds.length)
    throw new Error("Portal requirements not indexed.");
  const result = await db.query<Card>(
    `WITH evolution_cards AS MATERIALIZED (
      SELECT split_part(id,':',4) AS token_id,value FROM ${schema}.evolution_projection
      WHERE $7<>'' AND id LIKE '8453:' || $7 || ':card:%'
    ), candidates AS (
      SELECT m.token_id,0 AS level,jsonb_build_array(m.token_id) AS sources,e.value
      FROM ${schema}.booster_monster m
      LEFT JOIN evolution_cards e ON e.token_id=m.token_id
      WHERE m.collection=$4 AND m.owner=$1 AND NOT m.burned
      UNION ALL
      SELECT e.token_id,(e.value->>'level')::int AS level,
        (SELECT jsonb_agg(s.id ORDER BY s.position) FROM jsonb_array_elements_text((e.value->'sources')::jsonb)
          WITH ORDINALITY s(id,position) WHERE s.position<=(e.value->>'sourceCount')::int) AS sources,e.value
      FROM evolution_cards e WHERE e.value->>'owner'=$1 AND e.value->>'burned'='false'
        AND (e.value->>'level')::int IN (1,2,3)
    ), page AS MATERIALIZED (
      SELECT * FROM candidates c WHERE c.token_id::numeric>$8::numeric
        AND ($9::text IS NULL OR c.token_id=$9)
        AND c.value->>'reservedBy' IS NULL
        AND coalesce(c.value->>'transferLocked','false')='false'
        AND c.value->>'pendingAdventure' IS NULL AND c.value->>'pendingEvolution' IS NULL
        AND NOT EXISTS (SELECT 1 FROM ${schema}.portal_eligibility_pending p WHERE p.id='8453:' || $2 || ':' || c.token_id)
        AND NOT EXISTS (SELECT 1 FROM ${schema}.portal_projection g
          WHERE g.id LIKE '8453:' || $3 || ':' || $2 || ':request:%'
          AND g.value->>'token_id'=c.token_id AND g.value->>'completed_version' IS NOT NULL)
      ORDER BY c.token_id::numeric LIMIT 13
    )
    SELECT c.token_id AS "tokenId",c.level,
      coalesce((SELECT jsonb_agg(jsonb_build_object('tokenId',s.id,'packId',t.pack_type_id,
        'known',f.id IS NOT NULL AND t.id IS NOT NULL,
        'matchingPortals',coalesce((SELECT jsonb_agg(ids.id) FROM unnest($10::text[]) ids(id)
          JOIN ${schema}.portal_eligibility_portal p ON p.id='8453:' || $3 || ':' || ids.id
          WHERE NOT p.retired AND m.color=p.color_gate+1 AND m.monster_type=p.type_gate+1
          AND (NOT p.glitter_gate OR m.glitter=1) AND (NOT p.diamond_gate OR m.horn=2)
          AND CASE WHEN p.original_only THEN m.is_original ELSE f.sequence>=0 AND f.sequence<264
            AND (f.sequence+264-p.sequence_start)%264<p.sequence_length END),'[]'::jsonb)) ORDER BY s.position)
        FROM jsonb_array_elements_text(c.sources) WITH ORDINALITY s(id,position)
        LEFT JOIN ${schema}.booster_monster m ON m.id='8453:' || $4 || ':' || s.id
        LEFT JOIN ${schema}.booster_type t ON t.id=m.type_key AND t.registry=$5 AND t.engine=$6
        LEFT JOIN ${schema}.booster_card_facts f ON f.id=m.id),'[]'::jsonb) AS sources
    FROM page c ORDER BY c.token_id::numeric`,
    params
  );
  const items = result.rows.slice(0, 12);
  return {
    referencePackId: config.rows[0].packId,
    items,
    nextCursor: result.rows.length > 12 ? items.at(-1)!.tokenId : null
  };
}
