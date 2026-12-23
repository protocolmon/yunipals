import type { PoolClient } from "pg";
import { isAddress, zeroAddress } from "viem";

import type {
  BoosterMonster,
  MonsterGrading
} from "../../../../packages/yunipals-market-core/src/boosters.js";
import type { BoosterDeployment } from "../boosters/config.js";
import { sqlIdentifier } from "../offchain/sql.js";
import { readEligibilitySources } from "./portal-card-counts.js";

/** Only for the Explore links. Pack compatibility and admission are checked
 * by the grading flow. Read in the same completed snapshot as ownership. */
export async function readMonsterGrading(
  db: PoolClient,
  schemaName: string,
  deployment: BoosterDeployment,
  indexedBlock: string,
  monster: BoosterMonster
): Promise<MonsterGrading | null> {
  if (
    monster.collection !== deployment.monsters ||
    BigInt(monster.mintBlock) > BigInt(indexedBlock)
  )
    return null;
  const { grading, collection, evolution } = await readEligibilitySources(
    db,
    schemaName,
    deployment,
    indexedBlock
  );
  const schema = sqlIdentifier(schemaName);
  const { rows } = await db.query<{
    completed: boolean;
    available: boolean;
    metadata: string | null;
  }>(
    `SELECT EXISTS (
       SELECT 1 FROM ${schema}.portal_projection g
       WHERE g.id LIKE '8453:' || c.collection || ':' || c.id || ':request:%'
         AND g.value->>'token_id'=$4 AND g.value->>'completed_version' IS NOT NULL
     ) AS completed,
     (f.id IS NOT NULL AND p.id IS NULL AND e.value->>'reservedBy' IS NULL
       AND e.value->>'pendingAdventure' IS NULL AND e.value->>'pendingEvolution' IS NULL
       AND coalesce(e.value->>'transferLocked','false')='false'
       AND coalesce(e.value->>'burned','false')='false') AS available,
     e.value->>'metadataHash' AS metadata
     FROM ${schema}.portal_eligibility_config c
     LEFT JOIN ${schema}.booster_card_facts f ON f.id='8453:' || c.cards || ':' || $4
     LEFT JOIN ${schema}.portal_eligibility_pending p ON p.id='8453:' || c.id || ':' || $4
     LEFT JOIN ${schema}.evolution_projection e ON e.id='8453:' || $5 || ':card:' || $4
     WHERE c.id=$1 AND c.collection=$2 AND c.cards=$3`,
    [
      grading,
      collection,
      deployment.monsters,
      monster.tokenId,
      evolution ?? null
    ]
  );
  const row = rows[0];
  if (!row) return null;
  return {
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
  };
}
