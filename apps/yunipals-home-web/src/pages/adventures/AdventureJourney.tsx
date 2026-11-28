import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";

import {
  boosterAddresses,
  boosterQueryKey,
  fetchBoosterMonster
} from "@/lib/boosters";
import { tcgColors, tcgSpecies } from "@/lib/boosterCollectionGrid";
import type { AdventureCard } from "@/lib/evolution";
import { BoosterArtwork } from "@/pages/boosters/BoosterCollection";
import { SerumHistory } from "./AdventureCards";

function JourneySource({
  source
}: {
  source: AdventureCard["sources"][number];
}) {
  const collection = boosterAddresses()?.monsters;
  const query = useQuery({
    queryKey: [...boosterQueryKey, "monster", collection, source.tokenId],
    queryFn: ({ signal }) =>
      fetchBoosterMonster(collection!, source.tokenId, signal),
    enabled: Boolean(collection),
    staleTime: 60000
  });
  return (
    <li className="flex items-start gap-4 rounded-2xl border border-line p-4">
      <div className="w-24 shrink-0 overflow-hidden rounded-xl bg-lavender/20">
        {query.data?.item.metadataUri ? (
          <BoosterArtwork
            uri={query.data.item.metadataUri}
            label={`Source Yunipal #${source.tokenId}`}
            display="thumbnail"
          />
        ) : (
          <div
            className="flex aspect-[2/3] items-center justify-center p-2 text-center text-xs text-muted"
            role="status"
          >
            {query.isLoading ? "Loading portrait…" : "Portrait unavailable"}
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-grape">
          {source.isOriginal ? "An original companion" : "Part of the family"}
        </p>
        <p className="mt-1 font-bold">
          {tcgColors[source.color - 1]}{" "}
          {tcgSpecies[source.monsterType - 1] ?? "Yunipal"}
        </p>
        <p className="mt-1 text-sm text-muted">Yunipal #{source.tokenId}</p>
        {query.isError && (
          <button
            onClick={() => void query.refetch()}
            className="mt-2 text-xs underline"
          >
            Retry portrait
          </button>
        )}
        <details className="mt-3 text-xs text-muted">
          <summary className="cursor-pointer font-semibold">
            Card origins
          </summary>
          <p className="mt-2">
            Sequence {source.sequence} · Original lineage #
            {source.originalTokenId}
          </p>
          {collection && (
            <Link
              className="mt-2 inline-block underline"
              to={`/monsters/${collection}/${source.tokenId}`}
            >
              View source card
            </Link>
          )}
        </details>
      </div>
    </li>
  );
}

export function AdventureJourney({ card }: { card: AdventureCard }) {
  return (
    <section
      id="journey"
      className="mt-10 scroll-mt-8 border-t border-line pt-10"
    >
      <p className="text-xs font-bold uppercase tracking-wider text-grape">
        03 · Their journey
      </p>
      <h2 className="mt-2 font-display text-2xl font-bold">
        A story only they can tell
      </h2>
      <p className="mt-2 text-sm text-muted">
        From the companions who started it all to every little transformation
        along the way.
      </p>
      {(card.graded || Number(card.artVersion) > 0) && (
        <Link
          className="mt-3 inline-block text-sm font-semibold text-grape underline"
          to={`/grading/cards/${card.tokenId}`}
        >
          View artwork & grading history →
        </Link>
      )}
      <div className="mt-6 grid items-start gap-6 md:grid-cols-2">
        <div className="overflow-hidden rounded-3xl border border-line">
          {!card.history.doses.length && !card.history.parents.length && (
            <figure>
              <img
                src="/images/monster-actions/history-v1.webp"
                alt="Illustrated scrapbook of two joyful Yuniturtles"
                width={768}
                height={512}
                loading="lazy"
                className="aspect-[2/1] w-full object-cover"
              />
              <figcaption className="px-5 pt-3 text-xs text-muted">
                Journey illustration
              </figcaption>
            </figure>
          )}
          <div className="p-5">
            <h3 className="mb-4 font-display text-lg font-bold">
              {card.history.doses.length || card.history.parents.length
                ? "Little changes, lasting memories"
                : "The first chapter awaits"}
            </h3>
            <SerumHistory history={card.history} />
          </div>
        </div>
        <div>
          <h3 className="font-display text-lg font-bold">Where it all began</h3>
          <p className="mb-4 mt-2 text-sm text-muted">
            {card.sources.length === 1
              ? "Meet the companion at the heart of this Yunipal’s story."
              : "These companions contributed their traits to the Yunipal you see today."}
          </p>
          <ul className="space-y-3">
            {card.sources.map((source) => (
              <JourneySource key={source.tokenId} source={source} />
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
