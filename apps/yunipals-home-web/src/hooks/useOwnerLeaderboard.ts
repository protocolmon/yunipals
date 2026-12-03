import { useQuery } from "@tanstack/react-query";

import {
  fetchOwnerLeaderboard,
  indexedCollectionCacheVersion,
  IndexerError
} from "@/lib/yunipalsIndexer";

import { leaderboardQuery, type LeaderboardCategory } from "@/lib/leaderboard";

export function useOwnerLeaderboard(
  owner: string | undefined,
  category: LeaderboardCategory
) {
  return useQuery({
    queryKey: [
      "collector",
      indexedCollectionCacheVersion,
      owner,
      "leaderboard",
      category
    ],
    queryFn: async ({ signal }) => {
      try {
        return await fetchOwnerLeaderboard(
          owner!,
          leaderboardQuery(category),
          signal
        );
      } catch (error) {
        // A wallet without active holdings is unranked, not a failed request.
        if (error instanceof IndexerError && error.status === 404) return null;
        throw error;
      }
    },
    enabled: Boolean(owner),
    retry: 1,
    refetchInterval: 60_000
  });
}
