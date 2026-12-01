import { useQuery } from "@tanstack/react-query";
import { fetchPortalCardCounts } from "@/lib/portalCardCounts";
import type { ActivePortalStatus } from "@/lib/portals";

// Both portal views share one query, including the current and upcoming windows.
export function usePortalCardCounts(
  status: ActivePortalStatus | null,
  owner?: string
) {
  const deployment = status?.deployment;
  const portalIds = [
    ...new Set([
      ...(status?.open && status.portal && !status.portal.retired
        ? [status.portal.id]
        : []),
      ...(status?.rotation.upcoming ?? [])
        .filter(
          (item) => !item.portal.retired && Number(item.endsAt) > status!.now
        )
        .map((item) => item.portal.id)
    ])
  ].sort();
  return useQuery({
    queryKey: [
      "portals",
      "matching-cards",
      owner?.toLowerCase(),
      deployment?.chainId,
      deployment?.collection.toLowerCase(),
      deployment?.grading.toLowerCase(),
      deployment?.cards.toLowerCase(),
      portalIds
    ],
    queryFn: async ({ signal }) => {
      // The API accepts 11 IDs per call; a current window plus 11 upcoming can make 12.
      const batches = [];
      for (let i = 0; i < portalIds.length; i += 11) {
        batches.push(
          fetchPortalCardCounts(
            owner!,
            deployment!,
            portalIds.slice(i, i + 11),
            signal
          )
        );
      }
      const results = await Promise.all(batches);
      return { items: results.flatMap((result) => result.items) };
    },
    enabled: Boolean(owner && deployment?.chainId === 8453 && portalIds.length),
    staleTime: 30_000,
    refetchInterval: 30_000,
    retry: false
  });
}

export function portalCountSummary(
  counts: ReturnType<typeof usePortalCardCounts>,
  portalId: string,
  owner?: string,
  chainId?: number
) {
  const match = counts.data?.items.find((item) => item.portalId === portalId);
  const unavailable = counts.isError || match?.retired || chainId !== 8453;
  const count = !unavailable ? match?.count : undefined;
  return {
    count,
    positive: count !== undefined && count > 0,
    label: !owner
      ? "Connect wallet to see matches"
      : unavailable
        ? "Count unavailable"
        : count === undefined
          ? "Checking cards…"
          : count === 0
            ? "No matching cards"
            : `${count.toLocaleString()} matching ${count === 1 ? "card" : "cards"}`
  };
}
