import { useQuery } from "@tanstack/react-query";

import {
  matchesPortalDeployment,
  selectMonsterArtwork
} from "@/lib/social/artwork";
import { environment } from "@/environment";
import { boosterQueryKey, fetchMonsterArtwork } from "@/lib/boosters";
import { fetchPortalStatus, portalApiUrl } from "@/lib/portals";

export type ArtworkCard = { collection: string; tokenId: string };

// A collection page mounts dozens of cards at once. Start each timeout only
// when the request actually runs. Detail views never wait behind thumbnails.
const waiting = new Set<() => void>();
let activeThumbnails = 0;
async function fetchGradedArtwork(
  source: string,
  signal: AbortSignal,
  thumbnail: boolean
) {
  const load = () =>
    fetchMonsterArtwork(
      source,
      AbortSignal.any([signal, AbortSignal.timeout(10000)])
    );
  if (!thumbnail) return load();
  signal.throwIfAborted();
  if (activeThumbnails < 3) {
    activeThumbnails++;
  } else {
    await new Promise<void>((resolve, reject) => {
      const start = () => {
        signal.removeEventListener("abort", cancel);
        resolve();
      };
      const cancel = () => {
        waiting.delete(start);
        reject(signal.reason);
      };
      waiting.add(start);
      signal.addEventListener("abort", cancel, { once: true });
    });
  }
  try {
    signal.throwIfAborted();
    return await load();
  } finally {
    const next = waiting.values().next().value;
    if (next) {
      waiting.delete(next);
      next();
    } else activeThumbnails--;
  }
}

/** Variant artwork is immutable; an individual graded card's display is not.
 * Only display graded artwork and actions after validating the deployment. */
export function useBoosterArtwork(
  uri: string | undefined,
  card?: ArtworkCard,
  display: "full" | "thumbnail" = "full"
) {
  const thumbnail = display === "thumbnail";
  const inspect = Boolean(environment.portalsEnabled && card && uri);
  const status = useQuery({
    queryKey: ["portals", "active"],
    queryFn: ({ signal }) =>
      fetchPortalStatus(AbortSignal.any([signal, AbortSignal.timeout(5000)])),
    enabled: inspect,
    staleTime: 15000,
    refetchInterval: inspect ? 15000 : false,
    // Let polling or the retry button recover instead of stacking timeouts.
    retry: false,
    networkMode: "always"
  });
  const deployment = status.data?.enabled ? status.data.deployment : null;
  const portalCard =
    inspect &&
    matchesPortalDeployment(deployment, {
      chainId: environment.portalChainId,
      grading: environment.portalGrading,
      cards: card?.collection ?? ""
    });
  const original = useQuery({
    queryKey: [...boosterQueryKey, "artwork", uri],
    queryFn: ({ signal }) => fetchMonsterArtwork(uri!, signal),
    enabled: Boolean(uri),
    staleTime: Infinity,
    retry: 1,
    refetchInterval: (value) =>
      value.state.data && value.state.data.status !== "ready" ? 5000 : false
  });
  // Keep the detail request independent of queued collection thumbnails.
  const metadata = `${portalApiUrl()}/v1/portals/cards/${encodeURIComponent(card?.tokenId ?? "")}.json`;
  const source = thumbnail ? metadata : `${metadata}?view=artwork`;
  // Overlap one detail lookup with deployment discovery. Keep collection
  // requests gated so a disabled portal never starts a queue of thumbnails.
  const checkingDeployment = inspect && status.isPending;
  const query = useQuery({
    queryKey: [...boosterQueryKey, "artwork", source],
    queryFn: ({ signal }) => fetchGradedArtwork(source, signal, thumbnail),
    enabled: portalCard || (!thumbnail && checkingDeployment),
    staleTime: thumbnail ? 30000 : 5000,
    retry: false,
    networkMode: "always",
    refetchInterval: portalCard ? (thumbnail ? 60000 : 15000) : false
  });
  // Keep successful artwork visible while a background refresh is unavailable.
  const graded = portalCard ? query.data : undefined;
  const data = selectMonsterArtwork(original.data, graded);
  const error = data?.image
    ? null
    : original.error || (portalCard ? query.error : null);
  return {
    data,
    error,
    isPending: !data && !error && original.isPending,
    isOriginalFallback: Boolean(
      inspect &&
        data?.image &&
        !graded?.image &&
        (!status.data || status.error || portalCard)
    ),
    portalCard,
    isActionsPending: Boolean(
      checkingDeployment || (portalCard && query.isPending)
    ),
    actionsError: inspect
      ? status.error || (portalCard ? query.error : null)
      : null,
    hasHistory: Boolean(
      portalCard &&
        (query.data?.completedGrade || Number(query.data?.portalVersion) > 0)
    ),
    canGrade: Boolean(
      portalCard &&
        query.data &&
        (query.data.completedGrade !== undefined
          ? !query.data.completedGrade
          : !query.data.portalVersion || query.data.portalVersion === "0")
    ),
    refetch: () =>
      Promise.all([
        original.refetch(),
        ...(inspect ? [status.refetch()] : []),
        ...(portalCard ? [query.refetch()] : [])
      ])
  };
}
