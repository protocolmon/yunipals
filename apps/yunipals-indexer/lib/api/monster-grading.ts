import type { PoolClient } from "pg";
import { isAddress, zeroAddress } from "viem";

import type {
  BoosterMonster,
  MonsterGrading
} from "../../../../packages/yunipals-market-core/src/boosters.js";
import type { BoosterDeployment } from "../boosters/config.js";
import { sqlIdentifier } from "../offchain/sql.js";
import { readEligibilitySources } from "./portal-card-counts.js";

/** Display data for thumbnails and Explore links. Pack compatibility and admission are checked
 * by the grading flow. Read in the same completed snapshot as ownership. */
export async function readMonsterGrading(
  db: PoolClient,
  schemaName: string,
  deployment: BoosterDeployment,
  indexedBlock: string,
  monsters: BoosterMonster[]
): Promise<Map<string, MonsterGrading>> {
  const result = new Map<string, MonsterGrading>();
  const byId = new Map(
    monsters
      .filter(
        (monster) =>
          monster.collection === deployment.monsters &&
          BigInt(monster.mintBlock) <= BigInt(indexedBlock)
      )
      .map((monster) => [monster.tokenId, monster])
  );
  if (!byId.size) return result;
  const { grading, collection, evolution } = await readEligibilitySources(
    db,
    schemaName,
    deployment,
    indexedBlock
  );
  const schema = sqlIdentifier(schemaName);
  const { rows } = await db.query<{
    tokenId: string;
    completed: boolean;
    available: boolean;
    metadata: string | null;
  }>(
    `WITH completed AS (
       SELECT DISTINCT g.value->>'token_id' AS token_id
       FROM ${schema}.portal_projection g
       WHERE g.id LIKE '8453:' || $2 || ':' || $1 || ':request:%'
         AND g.value->>'token_id'=ANY($4::text[])
         AND g.value->>'completed_version' IS NOT NULL
     )
     SELECT ids.token_id AS "tokenId", done.token_id IS NOT NULL AS completed,
     (f.id IS NOT NULL AND p.id IS NULL AND e.value->>'reservedBy' IS NULL
       AND e.value->>'pendingAdventure' IS NULL AND e.value->>'pendingEvolution' IS NULL
       AND coalesce(e.value->>'transferLocked','false')='false'
       AND coalesce(e.value->>'burned','false')='false') AS available,
     e.value->>'metadataHash' AS metadata
     FROM ${schema}.portal_eligibility_config c
     CROSS JOIN unnest($4::text[]) AS ids(token_id)
     LEFT JOIN completed done ON done.token_id=ids.token_id
     LEFT JOIN ${schema}.booster_card_facts f ON f.id='8453:' || c.cards || ':' || ids.token_id
     LEFT JOIN ${schema}.portal_eligibility_pending p ON p.id='8453:' || c.id || ':' || ids.token_id
     LEFT JOIN ${schema}.evolution_projection e ON e.id='8453:' || $5 || ':card:' || ids.token_id
     WHERE c.id=$1 AND c.collection=$2 AND c.cards=$3`,
    [
      grading,
      collection,
      deployment.monsters,
      [...byId.keys()],
      evolution ?? null
    ]
  );
  for (const row of rows) {
    const monster = byId.get(row.tokenId);
    if (!monster) continue;
    result.set(row.tokenId, {
      chainId: 8453,
      cards: deployment.monsters,
      grading,
      evolution: evolution ?? null,
      completed: row.completed,
      canGrade:
        !monster.burned &&
        isAddress(monster.owner) &&
        monster.owner !== zeroAddress &&
        !row.completed &&
        row.available,
      evolutionMetadataHash: row.metadata
    });
  }
  return result;
}
