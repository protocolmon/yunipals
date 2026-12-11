export const scoreVersion = "collector-score-v1";
export const scoreFormula =
  "1000*ln(1+totalRarity) + 50*monsterCount + 500*uniqueTypes + 750*specialCount + 250*glitterCount";

export const baseScoreVersion = "base-score-v2";
export const baseScoreFormula =
  "25*sqrt(totalRarity) + 50*sqrt(monsterCount) + 500*uniqueTypes + 750*sqrt(specialCount) + 250*sqrt(glitterCount)";

// Use numeric square roots throughout. Round once, before ranking or paging.
export const baseScoreSql = `round(
  25*sqrt(total_rarity::numeric) + 50*sqrt(monster_count::numeric)
  + 500*unique_types + 750*sqrt(special_count::numeric)
  + 250*sqrt(glitter_count::numeric), 4)`;

export function scoreDefinition(scope: string) {
  return scope === "base"
    ? { version: baseScoreVersion, formula: baseScoreFormula }
    : { version: scoreVersion, formula: scoreFormula };
}
