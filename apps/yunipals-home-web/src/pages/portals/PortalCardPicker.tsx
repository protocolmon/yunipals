import { evolutionKind } from "@protopals/yunipals-market-core/serums";
import { environment } from "@/environment";
import { fetchAdventureCards, type AdventureCard } from "@/lib/evolution";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Expand, X } from "lucide-react";
import type { Address, PublicClient } from "viem";
import type { BoosterMonster } from "@protopals/yunipals-market-core/boosters";

import { DialogSurface, dialogButtonVariants } from "@/components/ui/dialog";
import { YunipalsLoader } from "@/components/YunipalsLoader";
import { fetchPackGridPage, packGridTraits } from "@/lib/boosterCollectionGrid";
import { eligiblePortalCards } from "@/lib/portalCardPicker";
import {
  portalDeploymentMatches,
  portalCardImage,
  type ActivePortalStatus
} from "@/lib/portals";
import { cn } from "@/lib/utils";
import { useBoosterArtwork } from "@/hooks/useBoosterArtwork";
import { BoosterCardThumbnail } from "@/components/BoosterCardThumbnail";
import { CardLightbox } from "@/components/CardLightbox";
import { CardArtworkLoader } from "@/components/CardArtworkLoader";

export type PortalSelectableCard = {
  tokenId: string;
  metadataUri: string;
  name: string;
  base?: BoosterMonster;
  evolution?: AdventureCard;
};
export function PortalCardPicker({
  status,
  owner,
  client,
  preferredTokenId,
  onlyTokenId,
  onSelect,
  purpose = "match",
  onClose
}: {
  status: ActivePortalStatus;
  purpose?: "match" | "random" | "gift";
  owner: Address;
  client: PublicClient;
  preferredTokenId?: string;
  onlyTokenId?: string;
  onSelect: (card: PortalSelectableCard) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const portal = status.portal;
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  const select = useCallback(
    (card: PortalSelectableCard) => selectRef.current(card),
    []
  );
  const query = useInfiniteQuery({
    queryKey: [
      "portals",
      "eligible-cards",
      status.deployment.chainId,
      status.deployment.cards,
      status.deployment.grading,
      owner.toLowerCase(),
      purpose === "match" ? status.round.id : undefined,
      purpose === "match" ? portal?.id : undefined,
      purpose
    ],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      if ((purpose === "match" && !portal) || !portalDeploymentMatches(status))
        throw new Error("The portal configuration changed. Please refresh.");
      if (environment.evolutionEnabled) {
        const page = await fetchAdventureCards(
          owner,
          pageParam,
          undefined,
          signal,
          purpose === "match" ? portal?.id : undefined
        );
        return {
          items: page.cards
            .filter((card) => !card.reservedBy && !card.graded)
            .map(
              (card) =>
                ({
                  tokenId: card.tokenId,
                  metadataUri: card.metadataURI,
                  name: evolutionKind(card.level),
                  evolution: card
                }) as PortalSelectableCard
            ),
          nextCursor: page.nextAfter
        };
      }
      const page = await fetchPackGridPage(
        status.deployment.cards,
        owner,
        pageParam,
        signal
      );
      signal.throwIfAborted();
      const items = await eligiblePortalCards(
        client,
        {
          cards: status.deployment.cards as Address,
          grading: status.deployment.grading as Address,
          portalId: portal?.id ?? "0",
          purpose,
          owner
        },
        page.items
      );
      signal.throwIfAborted();
      return {
        items: items.map(
          (card) =>
            ({
              tokenId: card.tokenId,
              metadataUri: card.metadataUri,
              name: packGridTraits(card).Type,
              base: card
            }) as PortalSelectableCard
        ),
        nextCursor: page.nextCursor
      };
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    staleTime: 0,
    gcTime: 0,
    retry: 1
  });
  const items = (query.data?.pages.flatMap((page) => page.items) ?? []).filter(
    (card) => !onlyTokenId || card.tokenId === onlyTokenId
  );
  // Continue past non-matching pages so an empty first page never hides a match.
  useEffect(() => {
    if (
      query.hasNextPage &&
      !query.isFetching &&
      !query.isError &&
      !items.length
    )
      void query.fetchNextPage();
  }, [
    query.hasNextPage,
    query.isFetching,
    query.isError,
    query.fetchNextPage,
    items.length
  ]);
  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, []);
  return (
    <DialogSurface
      ref={dialog}
      size="xl"
      className="backdrop:backdrop-blur-none"
      aria-labelledby="portal-card-picker-title"
      aria-describedby="portal-card-picker-description"
      onCancel={onClose}
      onClose={(event) => {
        // StrictMode can close and reopen the dialog before its close event runs.
        if (!event.currentTarget.open) onClose();
      }}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="portal-card-picker-title" className="font-display text-2xl">
            Choose your card
          </h2>
          <p
            id="portal-card-picker-description"
            className="mt-2 text-sm leading-relaxed text-muted"
          >
            {purpose === "match" ? (
              <>
                Only cards you own that qualify for {portal?.name} #{portal?.id}{" "}
                appear here. Already graded cards and cards with a spell
                processing are left out. Each card can be graded only once.
              </>
            ) : purpose === "gift" ? (
              "Choose an ungraded card you own. Already graded cards and cards busy with another action cannot be gifted."
            ) : (
              "Choose an available, ungraded card. A random portal does not require matching traits."
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close card picker"
          className={cn(
            dialogButtonVariants({ variant: "secondary" }),
            "shrink-0 px-3"
          )}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {preferredTokenId && (
        <p className="mt-3 text-sm text-muted">
          You arrived from card #{preferredTokenId}. Choose it below if it
          qualifies.
        </p>
      )}
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {items.map((card) => (
          <PickerCard
            key={card.tokenId}
            card={card}
            purpose={purpose}
            onSelect={select}
          />
        ))}
      </div>
      {query.isFetching && (
        <YunipalsLoader
          label="Checking your cards…"
          detail={
            purpose === "match"
              ? "Finding cards in your wallet that meet this portal’s requirements."
              : "Finding available cards in your wallet."
          }
          className="mt-4 rounded-2xl bg-lavender/15 p-4 text-sm"
        />
      )}
      {query.isError && (
        <div role="alert" className="mt-4 text-sm">
          <p>We couldn’t finish checking your cards. Please try again.</p>
          <button
            type="button"
            className={cn(
              dialogButtonVariants({ variant: "secondary" }),
              "mt-3"
            )}
            onClick={() =>
              void (query.isFetchNextPageError
                ? query.fetchNextPage()
                : query.refetch())
            }
          >
            Try again
          </button>
        </div>
      )}
      {!query.isPending &&
        !query.isError &&
        !query.isFetching &&
        !query.hasNextPage &&
        !items.length && (
          <div className="mt-4 text-center">
            <img
              src={
                portal
                  ? portalCardImage(portal)
                  : "/images/portals/rainbow-portal-card-v3.webp"
              }
              alt=""
              width={1024}
              height={1536}
              className="mx-auto h-36 w-24 rounded-xl object-contain"
            />
            <p className="mt-4 font-bold">
              {purpose === "match"
                ? "No matching cards in this wallet"
                : "No available cards in this wallet"}
            </p>
            <p className="mt-2 text-sm text-muted">
              {purpose === "match"
                ? "Try another wallet or check again when the next portal opens."
                : "Try another wallet or wait for your card’s current action to finish."}
            </p>
          </div>
        )}
      {query.hasNextPage && items.length > 0 && !query.isError && (
        <button
          type="button"
          disabled={query.isFetching}
          className={cn(
            dialogButtonVariants({ variant: "secondary" }),
            "mt-5 w-full"
          )}
          onClick={() => void query.fetchNextPage()}
        >
          Check more cards
        </button>
      )}
    </DialogSurface>
  );
}

// Keep offscreen artwork queries and image decoding out of the scroll path.
const PickerCard = memo(function PickerCard({
  card,
  purpose,
  onSelect
}: {
  card: PortalSelectableCard;
  purpose: "match" | "random" | "gift";
  onSelect: (card: PortalSelectableCard) => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // Eligible cards have no completed grade. Their metadata identifies the
  // current evolution artwork, so no graded-art polling is necessary.
  const query = useBoosterArtwork(visible ? card.metadataUri : undefined);
  useEffect(() => {
    const node = element.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { root: node.closest("dialog"), rootMargin: "200px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const traits = card.base ? packGridTraits(card.base) : null;
  const label = `${card.name} #${card.tokenId}`;
  return (
    <div
      ref={element}
      className="portal-picker-card relative rounded-2xl border border-line bg-white p-2 hover:border-grape"
    >
      <button
        type="button"
        aria-label={`Choose ${label}`}
        onClick={() => onSelect(card)}
        className="block w-full rounded-xl text-left focus-visible:outline-grape"
      >
        <div className="aspect-[2/3] overflow-hidden rounded-xl bg-lavender/15">
          {visible &&
            (query.isPending ? (
              <CardArtworkLoader label={label} />
            ) : (
              <BoosterCardThumbnail
                image={query.data?.image ?? null}
                cutout={query.data?.holo?.cutout}
                alt={label}
              />
            ))}
        </div>
        <p className="mt-2 text-sm font-bold">{label}</p>
        <p className="mt-1 text-xs text-muted">
          {traits
            ? `${traits.Color} · ${traits.Horn}${traits.Glitter === "Yes" ? " · Glitter" : ""}`
            : purpose === "match"
              ? `Matching source #${card.evolution?.portalWitness}`
              : "Yunipals TCG card"}
        </p>
      </button>
      {query.data?.image && (
        <>
          <button
            type="button"
            aria-label={`Enlarge ${label}`}
            title={`Enlarge ${label}`}
            onClick={() => setExpanded(true)}
            className="absolute right-3 top-3 rounded-full bg-white/90 p-2 text-grape shadow-card focus-visible:outline-grape"
          >
            <Expand size={16} aria-hidden="true" />
          </button>
          {expanded && (
            <CardLightbox
              artwork={query.data}
              label={label}
              onClose={() => setExpanded(false)}
            />
          )}
        </>
      )}
    </div>
  );
});
