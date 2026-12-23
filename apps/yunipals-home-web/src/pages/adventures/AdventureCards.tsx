import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import {
  cardFinishes,
  evolutionKind,
  serumPresences,
  serumDefinition
} from "@protopals/yunipals-market-core/serums";

import {
  CollectionCardContent,
  collectionCardClassName
} from "@/components/CollectionCardContent";
import { tcgColors, tcgSpecies } from "@/lib/boosterCollectionGrid";
import { BoosterArtwork } from "@/pages/boosters/BoosterCollection";
import { dialogButtonVariants } from "@/components/ui/dialog";
import { YunipalsLoader } from "@/components/YunipalsLoader";
import {
  fetchAdventureCards,
  type AdventurePickerCard,
  type DoseHistory
} from "@/lib/evolution";
import { cn } from "@/lib/utils";
import { SerumArtwork } from "./SerumArtwork";

export const adventureButton = dialogButtonVariants({ variant: "primary" });
export function AdventureCardTile({
  card,
  onSelect
}: {
  card: AdventurePickerCard;
  onSelect?: (card: AdventurePickerCard) => void;
}) {
  const source = card.level === 0 ? card.sources[0] : undefined;
  const color = source ? tcgColors[source.color - 1] : undefined;
  const name = source
    ? (tcgSpecies[source.monsterType - 1] ?? "Yunipal")
    : evolutionKind(card.level);
  const badges = source
    ? [
        { label: color ?? "Unknown color" },
        { label: source.horn === 2 ? "Diamond" : "Spiral" },
        ...(source.glitter === 1 ? [{ label: "Glitter", accent: true }] : [])
      ]
    : [{ label: `${card.sources.length} companions` }];
  const body = (
    <CollectionCardContent
      name={name}
      subtitle={`#${card.tokenId}${source?.isOriginal ? " · Original" : ` · Sequence ${card.effectiveSequence}`}`}
      color={color}
      badges={badges}
      artwork={
        <BoosterArtwork
          uri={card.metadataURI}
          label={`Yunipal #${card.tokenId}, ${serumPresences[card.presence]} Presence`}
          display="thumbnail"
        />
      }
    >
      <p className="mt-3 text-xs text-muted">
        {serumPresences[card.presence]} ·{" "}
        {card.graded ? "Graded" : `${card.localDoses}/11 doses`}
        {card.finish > 0 && ` · ${cardFinishes[card.finish]} finish`}
      </p>
    </CollectionCardContent>
  );
  const className =
    "block w-full rounded-card text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-badge";
  return (
    <article className={collectionCardClassName}>
      {onSelect ? (
        <button
          type="button"
          aria-label={`Choose Yunipal #${card.tokenId}`}
          className={className}
          onClick={() => onSelect(card)}
        >
          {body}
        </button>
      ) : (
        <Link to={`/adventures/cards/${card.tokenId}`} className={className}>
          {body}
        </Link>
      )}
    </article>
  );
}
export function AdventureWallet({
  owner,
  compatibleWith,
  onSelect,
  filterCard,
  emptyMessage,
  emptyAction
}: {
  owner: string;
  compatibleWith?: string;
  onSelect?: (card: AdventurePickerCard) => void;
  filterCard?: (card: AdventurePickerCard) => boolean;
  emptyMessage?: string;
  emptyAction?: ReactNode;
}) {
  const query = useInfiniteQuery({
    queryKey: ["evolution", "owned", owner.toLowerCase(), compatibleWith],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      fetchAdventureCards(owner, pageParam, compatibleWith, signal),
    getNextPageParam: (page) => page.nextAfter ?? undefined,
    refetchInterval: 12000,
    retry: 1
  });
  const loadedCards = query.data?.pages.flatMap((p) => p.cards) ?? [];
  const cards = filterCard ? loadedCards.filter(filterCard) : loadedCards;
  return (
    <div>
      {query.isPending && (
        <YunipalsLoader
          label="Finding your Yunipals…"
          detail="Loading your companions and their latest adventures."
          className="py-6"
        />
      )}
      {query.isError && (
        <div className="flex items-center gap-4 py-4">
          <YunipalsLoader
            state={query.isFetching ? "loading" : "waiting"}
            label="Your companions are taking a little longer"
            detail="We couldn’t refresh your collection. We’ll retry automatically."
            className="min-w-0 flex-1"
          />
          <button
            type="button"
            className={cn(adventureButton, "shrink-0 p-3")}
            aria-label="Retry loading your companions"
            title="Retry loading your companions"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            <RefreshCw size={18} aria-hidden="true" />
          </button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
        {cards.map((card) => (
          <AdventureCardTile
            key={card.tokenId}
            card={card}
            onSelect={onSelect}
          />
        ))}
      </div>
      {!query.isPending && !query.isError && !cards.length && (
        <div className="py-6">
          <p className="text-muted">
            {emptyMessage ? (
              <>
                {emptyMessage}
                {query.hasNextPage &&
                  " Load more cards to check the rest of your collection."}
              </>
            ) : compatibleWith ? (
              "No compatible partner on this page. First fusions need neighbouring sequence positions from the same original; second fusions need a different original lineage. Singularity pairs need the same UTC mint date, pack type, species, color, horn, glitter and sequence."
            ) : (
              "No cards found for this wallet yet. Your base cards and fusions appear together here."
            )}
          </p>
          {emptyAction && <div className="mt-4">{emptyAction}</div>}
        </div>
      )}
      {query.hasNextPage && (
        <button
          className={cn(adventureButton, "mt-5")}
          disabled={query.isFetching}
          onClick={() => void query.fetchNextPage()}
        >
          Load more cards
        </button>
      )}
    </div>
  );
}
export function SerumHistory({ history }: { history: DoseHistory }) {
  return (
    <div className="space-y-3">
      <p className="font-semibold">
        Yunipal #{history.tokenId} · {history.doses.length} of 11 serums used
        {history.finish > 0 && ` · ${cardFinishes[history.finish]} finish`}
      </p>
      {history.doses.length ? (
        <ol
          className="space-y-3 text-sm"
          aria-label="Serum doses in application order"
        >
          {history.doses.map((dose, i) => {
            const serum = serumDefinition(dose);
            return (
              <li key={i} className="flex items-center gap-3">
                <SerumArtwork serumId={serum.id} className="h-12 w-12" />
                <div className="min-w-0">
                  <p>
                    {i + 1}. {serum.name}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {serum.presence} Presence
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-sm text-muted">
          No serums used yet. Each one will leave its own mark on this
          companion’s look and story.
        </p>
      )}
      {history.parents.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold">
            Stories carried over from their companions
          </summary>
          <div className="mt-3 space-y-3">
            {history.parents.map((p) => (
              <SerumHistory key={p.tokenId} history={p} />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

/** Fusions share the base collection contract, with their own ancestry instead of a fake base variant. */
export function CollectionFusions({ owner }: { owner?: string }) {
  const query = useInfiniteQuery({
    queryKey: ["evolution", "collection", owner?.toLowerCase()],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const { evolutionRequest, evolutionCardSchema } = await import(
        "@/lib/evolution"
      );
      const { z } = await import("zod");
      return z
        .object({
          cards: z.array(evolutionCardSchema),
          nextAfter: z.string().nullable()
        })
        .parse(
          await evolutionRequest(
            `/collection?${new URLSearchParams({ ...(pageParam ? { after: pageParam } : {}), ...(owner ? { owner } : {}) })}`,
            signal
          )
        );
    },
    getNextPageParam: (page) => page.nextAfter ?? undefined,
    refetchInterval: 15000,
    retry: 1
  });
  const cards = query.data?.pages.flatMap((p) => p.cards) ?? [];
  return (
    <section className="mt-8 rounded-3xl border border-line p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold">
          {owner ? "Fusions in this wallet" : "Fusions in this collection"}
        </h2>
        <Link className="text-sm underline" to="/adventures">
          Your adventures & fusions
        </Link>
      </div>
      <p className="mt-2 text-sm text-muted">
        The same Yunipals TCG collection, with two or four source cards in every
        fusion. This gallery shows all fusions separately from base-card
        filters.
      </p>
      {query.isPending && (
        <p className="mt-4 animate-pulse" role="status">
          Loading fusions…
        </p>
      )}
      {query.isError && (
        <p className="mt-4 text-sm" role="alert">
          Fusions are temporarily unavailable.{" "}
          <button className="underline" onClick={() => void query.refetch()}>
            Retry
          </button>
        </p>
      )}
      <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        {cards.map((card) => (
          <AdventureCardTile key={card.tokenId} card={card} />
        ))}
      </div>
      {!cards.length && !query.isPending && !query.isError && (
        <p className="mt-4 text-sm">
          The first fused companions will appear here.
        </p>
      )}
      {query.hasNextPage && (
        <button
          className={cn(adventureButton, "mt-4")}
          disabled={query.isFetching}
          onClick={() => void query.fetchNextPage()}
        >
          More fusions
        </button>
      )}
    </section>
  );
}
