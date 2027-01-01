import type {
  LeaderboardEntry,
  LeaderboardMetric,
  OwnerLeaderboard
} from "@/lib/yunipalsIndexer";

export function ownerLeaderboardEntry(
  owner: OwnerLeaderboard,
  metric: LeaderboardMetric
): LeaderboardEntry {
  const values: Record<LeaderboardMetric, [number, string]> = {
    "collector-score": [owner.collectorScoreRank, owner.collectorScore],
    "total-rarity": [owner.totalRarityRank, owner.totalRarity],
    "monster-count": [owner.monsterCountRank, String(owner.monsterCount)],
    "unique-types": [owner.uniqueTypesRank, String(owner.uniqueTypes)],
    "special-count": [owner.specialCountRank, String(owner.specialCount)],
    "glitter-count": [owner.glitterCountRank, String(owner.glitterCount)]
  };
  const [rank, score] = values[metric];
  return { ...owner, rank, score };
}

export type LeaderboardCategory = "og" | "base";

/* The chains whose Yunipals count in the OG rankings. */
const ogChains = ["ethereum", "polygon", "bnb", "solana"];

/*
 * The leaderboard opens on the Base rankings. An address asks for the OG
 * rankings with category=og, or with one of the OG chains.
 */
export function leaderboardCategory(
  params: URLSearchParams
): LeaderboardCategory {
  const category = params.get("category");
  if (category === "og" || category === "base") return category;
  const chain = params.get("chain");
  return chain && ogChains.includes(chain) ? "og" : "base";
}

export function leaderboardQuery(category: LeaderboardCategory) {
  return category === "base"
    ? { chain: "base" as const }
    : { category: "og" as const };
}

export function leaderboardHref(
  category: LeaderboardCategory,
  metric: LeaderboardMetric = "collector-score"
) {
  return `/leaderboard?${new URLSearchParams({ category, metric })}`;
}
