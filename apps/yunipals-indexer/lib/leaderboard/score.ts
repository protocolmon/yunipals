export const scoreVersion = "collector-score-v1";
export const scoreFormula =
  "1000*ln(1+totalRarity) + 50*monsterCount + 500*uniqueTypes + 750*specialCount + 250*glitterCount";

export const baseScoreVersion = "base-score-v3.1";
export const baseScoreV3Version = "base-score-v3";
export const baseScoreV2Version = "base-score-v2";
const baseScoreV2Formula =
  "25*sqrt(totalRarity) + 50*sqrt(monsterCount) + 500*uniqueTypes + 750*sqrt(specialCount) + 250*sqrt(glitterCount)";

const baseScoreV3Formula =
  "25*sqrt(variantRarity) + 50*sqrt(variants) + 500*uniqueTypes + 750*sqrt(specialVariants) + 250*sqrt(glitterVariants) + 25*completedSlots + bestFusionBonus";

export const baseScoreFormula =
  "25*sqrt(variantRarity + 0.05*completedSetRarity) + 50*sqrt(variants) + 500*uniqueTypes + 750*sqrt(specialVariants) + 250*sqrt(glitterVariants) + 25*completedSlots + min(10000, fusionBonus)";

// Older snapshots can only supply the aggregate-based v2 score.
export const baseScoreV2Sql = `round(
  25*sqrt(total_rarity::numeric) + 50*sqrt(monster_count::numeric)
  + 500*unique_types + 750*sqrt(special_count::numeric)
  + 250*sqrt(glitter_count::numeric), 4)`;

export function scoreDefinition(scope: string, version: string | null) {
  if (scope !== "base") return { version: scoreVersion, formula: scoreFormula };
  if (version === baseScoreV3Version)
    return { version, formula: baseScoreV3Formula };
  return version === baseScoreVersion
    ? { version: baseScoreVersion, formula: baseScoreFormula }
    : { version: baseScoreV2Version, formula: baseScoreV2Formula };
}
