import { useQuery } from "@tanstack/react-query";
import type { MonsterGrading } from "@protopals/yunipals-market-core/boosters";

import {
  matchesPortalDeployment,
  selectMonsterArtwork
} from "@/lib/social/artwork";
import { environment } from "@/environment";
import { boosterQueryKey, fetchMonsterArtwork } from "@/lib/boosters";
import { fetchPortalStatus, portalApiUrl } from "@/lib/portals";

export type ArtworkCard = {
  collection: string;
  tokenId: string;
  grading?: MonsterGrading | null;
};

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
  // Older list responses can omit grading. Never turn a missing snapshot
  // into a queue of live metadata requests for every card on the page.
  const indexed = thumbnail || card?.grading !== undefined;
  const inspectPortal = inspect && !indexed;
  const status = useQuery({
    queryKey: ["portals", "active"],
    queryFn: ({ signal }) =>
      fetchPortalStatus(AbortSignal.any([signal, AbortSignal.timeout(5000)])),
    enabled: inspectPortal,
    staleTime: 15000,
    refetchInterval: inspectPortal ? 15000 : false,
    // Let polling or the retry button recover instead of stacking timeouts.
    retry: false,
    networkMode: "always"
  });
  const deployment = indexed
    ? (card?.grading ?? null)
    : status.data?.enabled
      ? status.data.deployment
      : null;
  const portalCard =
    inspect &&
    typeof deployment?.grading === "string" &&
    typeof deployment.cards === "string" &&
    matchesPortalDeployment(deployment, {
      chainId: environment.portalChainId,
      grading: environment.portalGrading,
      cards: card?.collection ?? ""
    });
  const grading =
    indexed &&
    portalCard &&
    typeof card?.grading?.completed === "boolean" &&
    (!environment.evolutionEnabled ||
      !environment.evolutionAddress ||
      (typeof card.grading.evolution === "string" &&
        card.grading.evolution.toLowerCase() ===
          environment.evolutionAddress.toLowerCase()))
      ? card.grading
      : null;
  const hash = grading?.evolutionMetadataHash;
  const evolutionUri =
    hash && /^0x[0-9a-f]{64}$/.test(hash)
      ? `${portalApiUrl()}/v1/evolution/assets/${hash.slice(2)}.json`
      : null;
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
  // Indexed eligibility is independent of image delivery. Only changed
  // artwork needs a separate file, never a live metadata or status lookup.
  const source = indexed
    ? grading?.completed
      ? `${metadata}?view=published`
      : evolutionUri
    : `${metadata}?view=artwork`;
  // Legacy detail requests can overlap deployment discovery.
  const checkingDeployment = inspectPortal && status.isPending;
  const query = useQuery({
    queryKey: [...boosterQueryKey, "artwork", source],
    queryFn: ({ signal }) => fetchGradedArtwork(source!, signal, thumbnail),
    enabled: Boolean(source && (portalCard || checkingDeployment)),
    staleTime: thumbnail ? 30000 : 5000,
    retry: false,
    networkMode: "always",
    refetchInterval: (value) => {
      if (!portalCard || !source) return false;
      if (indexed && !grading?.completed && value.state.data?.image)
        return false;
      return thumbnail ? 60000 : 15000;
    }
  });
  // Keep successful artwork visible while a background refresh is unavailable.
  const graded = portalCard && source ? query.data : undefined;
  const data = selectMonsterArtwork(original.data, graded);
  const error =
    data?.image || original.isPending
      ? null
      : original.error || (portalCard ? query.error : null);
  return {
    data,
    error,
    isPending: !data && !error && original.isPending,
    isOriginalFallback: Boolean(
      inspect &&
        (!indexed || source || !grading) &&
        data?.image &&
        !graded?.image &&
        (indexed || !status.data || status.error || portalCard)
    ),
    portalCard,
    isActionsPending: Boolean(
      checkingDeployment || (inspectPortal && portalCard && query.isPending)
    ),
    actionsError: indexed
      ? inspect && !grading
      : inspectPortal && (status.error || (portalCard && query.error)),
    hasHistory: indexed
      ? Boolean(grading?.completed || evolutionUri)
      : Boolean(
          portalCard &&
            (query.data?.completedGrade ||
              Number(query.data?.portalVersion) > 0)
        ),
    canGrade: indexed
      ? grading?.canGrade === true && grading.completed === false
      : Boolean(
          portalCard &&
            query.data &&
            (query.data.completedGrade !== undefined
              ? !query.data.completedGrade
              : !query.data.portalVersion || query.data.portalVersion === "0")
        ),
    refetch: () =>
      Promise.all([
        original.refetch(),
        ...(inspectPortal ? [status.refetch()] : []),
        ...(portalCard && source ? [query.refetch()] : [])
      ])
  };
}
