import { useQuery } from "@tanstack/react-query";

import {
  fetchOwnerLeaderboard,
  indexedCollectionCacheVersion,
  IndexerError,
  type IndexedChain
} from "@/lib/yunipalsIndexer";

export function useOwnerLeaderboard(owner?: string, chain?: IndexedChain) {
  return useQuery({
    queryKey: [
      "collector",
      indexedCollectionCacheVersion,
      owner,
      "leaderboard",
      chain ?? "all"
    ],
    queryFn: async ({ signal }) => {
      try {
        return await fetchOwnerLeaderboard(owner!, { chain }, signal);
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
