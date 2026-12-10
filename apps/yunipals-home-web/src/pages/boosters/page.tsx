import { environment } from "@/environment";
import { fetchAdventureCard } from "@/lib/evolution";
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { isAddress, type Address } from "viem";
import { ArrowLeft, ArrowUpRight, UserRound } from "lucide-react";
import { useAccount } from "wagmi";

import { usePageMetadata } from "@/hooks/usePageMetadata";
import { NftTransferButton } from "@/components/NftTransferButton";
import { useNftOwner } from "@/hooks/useNftTransfer";
import { collectorHref } from "@/lib/collectionEdition";
import {
  boosterAddresses,
  boosterQueryKey,
  fetchBoosterMonster,
  fetchBoosterOriginal
} from "@/lib/boosters";
import { useBoosterArtwork } from "@/hooks/useBoosterArtwork";
import { shortAddress } from "@/lib/format";
import { BoosterPackSection } from "./BoosterPackSection";
import { BoosterArtwork } from "./BoosterCollection";
import { BoosterOriginalControls } from "./BoosterOriginalControls";
import { BoosterFAQ } from "./BoosterFAQ";
import { BoosterBirthDetails } from "./BoosterBirthDetails";
import { BoosterRecentOpenings } from "./BoosterRecentOpenings";
import { MonsterActionCards } from "./MonsterActionCards";

export function BoosterPage() {
  const [search] = useSearchParams();
  const original = search.get("original");
  const deployment = boosterAddresses();
  if (
    deployment &&
    original &&
    /^(0|[1-9][0-9]{0,77})$/.test(original) &&
    !search.has("opening")
  )
    return (
      <Navigate replace to={`/monsters/${deployment.monsters}/${original}`} />
    );
  return (
    <main>
      <BoosterPackSection />
      <BoosterRecentOpenings />
      <BoosterFAQ />
    </main>
  );
}

export function BoosterMonsterPage() {
  const { collection = "", tokenId = "" } = useParams();
  const { address } = useAccount();
  const deployment = boosterAddresses();
  const enabled =
    deployment !== null &&
    isAddress(collection) &&
    collection.toLowerCase() === deployment.monsters &&
    /^(0|[1-9][0-9]{0,77})$/.test(tokenId);
  const query = useQuery({
    queryKey: [...boosterQueryKey, "monster", collection, tokenId],
    enabled,
    queryFn: ({ signal }) => fetchBoosterMonster(collection, tokenId, signal),
    refetchInterval: 10_000
  });
  const evolved = useQuery({
    queryKey: ["evolution", "card", tokenId],
    enabled: enabled && environment.evolutionEnabled && query.isError,
    queryFn: ({ signal }) => fetchAdventureCard(tokenId, signal),
    retry: 1
  });
  const monster = query.data?.item;
  const artwork = useBoosterArtwork(monster?.metadataUri, monster);
  const ownership = useNftOwner(
    collection,
    tokenId,
    enabled && Boolean(address && monster && !monster.burned)
  );
  const owner = ownership.data ?? monster?.owner;
  const own = Boolean(
    address && owner && address.toLowerCase() === owner.toLowerCase()
  );
  usePageMetadata(`${artwork.data?.name || `Yunipal #${tokenId}`} — Yunipals`);
  const original = useQuery({
    queryKey: [...boosterQueryKey, "original", collection, tokenId],
    enabled: Boolean(monster?.isOriginal),
    queryFn: ({ signal }) => fetchBoosterOriginal(collection, tokenId, signal),
    refetchInterval: 10_000
  });
  if (evolved.data?.card.level)
    return <Navigate to={`/adventures/cards/${tokenId}`} replace />;
  return (
    <main className="mx-auto min-h-[65vh] max-w-6xl px-4 py-8 sm:py-12">
      <Link
        to="/collection?edition=tcg#collection"
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-bold hover:bg-lavender/20 focus-visible:ring-2 focus-visible:ring-grape"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        Back to collection
      </Link>
      {!enabled && (
        <p className="mt-5">Booster collection details are unavailable.</p>
      )}
      {enabled && query.isPending && (
        <p role="status" className="mt-5 animate-pulse">
          Loading Yunipal…
        </p>
      )}
      {query.error && (
        <p role="alert" className="mt-5">
          {query.error.message}{" "}
          <button
            className="underline"
            type="button"
            onClick={() => void query.refetch()}
          >
            Try again
          </button>
        </p>
      )}
      {monster && (
        <div className="mt-7 grid items-start gap-8 rounded-card bg-gradient-to-b from-lavender/40 via-lavender/10 to-white p-4 sm:p-7 md:grid-cols-2 md:gap-10">
          <div className="overflow-hidden rounded-card border-4 border-white bg-white shadow-card md:sticky md:top-6">
            <BoosterArtwork
              uri={monster.metadataUri}
              card={monster}
              label={`Yunipal #${monster.tokenId}`}
              interactive
              eager
            />
          </div>
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-grape">
              Pack collection · Base
            </p>
            <h1 className="font-display text-3xl sm:text-4xl">
              Yunipal #{monster.tokenId}
            </h1>
            {artwork.data?.name && (
              <p className="mt-2 font-bold">{artwork.data.name}</p>
            )}
            <p className="mt-2 text-muted">
              {monster.isOriginal ? "Original" : "Offspring"}
              {monster.burned && " · Burned"}
            </p>
            {!monster.burned && owner && (
              <section
                aria-label="Ownership and transfer"
                className="mt-5 border-y border-ink/10 py-4"
              >
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">
                  {own ? "In your collection" : "Lives with"}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {!own && (
                    <Link
                      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-sm font-bold hover:bg-lavender/20 focus-visible:ring-2 focus-visible:ring-grape"
                      to={collectorHref(owner, "tcg")}
                      title={owner}
                      aria-label={`View collection owned by ${owner}`}
                    >
                      <UserRound
                        size={16}
                        className="text-grape"
                        aria-hidden="true"
                      />
                      {shortAddress(owner)}
                      <ArrowUpRight
                        size={16}
                        className="text-muted"
                        aria-hidden="true"
                      />
                    </Link>
                  )}
                  <NftTransferButton
                    key={`${collection}:${tokenId}`}
                    collection={collection as Address}
                    tokenId={tokenId}
                    owner={ownership.isError ? undefined : ownership.data}
                    image={artwork.data?.image ?? undefined}
                    isOriginal={monster.isOriginal}
                  />
                </div>
                {address && ownership.isPending && (
                  <p role="status" className="mt-2 text-xs text-muted">
                    Checking current ownership…
                  </p>
                )}
                {ownership.isError && (
                  <p className="mt-2 text-xs text-muted">
                    Live ownership is unavailable. Transfers are paused.{" "}
                    <button
                      type="button"
                      className="font-bold underline"
                      onClick={() => void ownership.refetch()}
                    >
                      Check again
                    </button>
                  </p>
                )}
              </section>
            )}
            <h2 className="mt-6 font-display text-xl">Meet your Yunipal</h2>
            <dl className="mt-2 grid grid-cols-2 gap-x-5 text-sm">
              {[
                ["Type", monster.monsterType],
                ["Color", monster.color],
                ["Horn", monster.horn],
                ["Glitter", monster.glitter],
                ["Variant", monster.variantId]
              ].map(([name, value]) => (
                <div key={name} className="min-w-0 border-b border-ink/10 py-3">
                  <dt className="text-xs font-bold uppercase tracking-wide text-muted">
                    {name}
                  </dt>
                  <dd className="mt-1 break-words font-bold">
                    {artwork.data?.attributes[name.toLowerCase()]
                      ? artwork.data.attributes[name.toLowerCase()]
                      : value}
                  </dd>
                </div>
              ))}
            </dl>
            <BoosterBirthDetails
              collection={monster.collection}
              tokenId={monster.tokenId}
            />
            {original.data && (
              <BoosterOriginalControls
                original={{
                  ...original.data.item,
                  owner: ownership.data ?? original.data.item.owner
                }}
              />
            )}
            {original.error && (
              <p role="alert" className="mt-4">
                Mint-rights data is temporarily unavailable.
              </p>
            )}
            {!monster.isOriginal && (
              <Link
                className="mt-5 block text-sm underline"
                to={`/monsters/${monster.collection}/${monster.originalKey
                  .split(":")
                  .at(-1)}`}
              >
                View original
              </Link>
            )}
          </div>
        </div>
      )}
      {monster && (
        <MonsterActionCards
          tokenId={monster.tokenId}
          canAdventure={!monster.burned && environment.evolutionEnabled}
          canGrade={!monster.burned && artwork.canGrade}
          hasHistory={artwork.hasHistory}
          loading={artwork.isActionsPending}
          error={Boolean(artwork.actionsError)}
          onRetry={() => void artwork.refetch()}
        />
      )}
    </main>
  );
}
