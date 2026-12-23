import { environment } from "@/environment";
import { fetchAdventureView } from "@/lib/evolution";
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { isAddress, type Address as HexAddress } from "viem";
import { ArrowRight, Sparkles } from "lucide-react";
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
import { Address, FOCUS, HEADING, LABEL } from "@/components/detail/atoms";
import {
  ARTWORK_FRAME,
  BackButton,
  DetailHeader,
  DetailLinks,
  DetailLoading,
  DetailMessage,
  Facts,
  Flags,
  FRAME,
  NOTICE,
  PILL,
  SHELL
} from "@/components/detail/layout";
import { packGridTraits } from "@/lib/boosterCollectionGrid";
import { cn } from "@/lib/utils";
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

const TCG_COLLECTION = "/collection?edition=tcg#collection";

/** A TCG card's own page, in the same design as an OG Yunipal's. */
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
    queryFn: ({ signal }) => fetchAdventureView(tokenId, signal),
    retry: 1
  });
  const item = query.data?.item;
  // Older responses without the index must not trigger live grading reads.
  const monster =
    item && item.grading === undefined ? { ...item, grading: null } : item;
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

  const backToCollection = (
    <Link
      to={TCG_COLLECTION}
      className={cn(PILL, "border border-ink/15 bg-white text-ink")}
    >
      Back to the collection
    </Link>
  );
  if (!enabled)
    return (
      <DetailMessage
        title="This card could not be found"
        body="TCG cards are not available here, or the address is not a TCG card."
        actions={backToCollection}
      />
    );
  if (query.isPending) return <DetailLoading label="Loading card" portrait />;
  if (!monster)
    return (
      <DetailMessage
        title="This card could not be loaded"
        body={
          query.error?.message ??
          "The collection could not be reached just now."
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => void query.refetch()}
              className={cn(PILL, "bg-ink text-white")}
            >
              Try again
            </button>
            {backToCollection}
          </>
        }
      />
    );

  const traits = packGridTraits(monster);
  const attribute = (name: string, fallback: string) =>
    artwork.data?.attributes[name.toLowerCase()] || fallback;
  // The page is named by the card's number, as links and other pages name
  // it, and known before its artwork; the card's own name comes under it.
  const title = `Yunipal #${monster.tokenId}`;
  const name = artwork.data?.name || traits.Type;
  const originalId = monster.originalKey.split(":").at(-1);
  const place = monster.isOriginal
    ? "Original"
    : monster.sequence != null
      ? `Sequence ${monster.sequence}`
      : "Offspring";

  return (
    <main className={SHELL}>
      <article className={FRAME}>
        <BackButton fallback={TCG_COLLECTION} />
        {/* Phones: a small card beside its name, so the daily cards show on
            open. Wider: the OG layout, artwork left. */}
        <div className="mt-5 grid grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-5 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:grid-rows-[auto_1fr] md:items-start md:gap-x-9">
          <div className="md:sticky md:top-6 md:row-span-2">
            <div
              className={cn(
                ARTWORK_FRAME,
                "detail-card-compact rounded-xl border-[3px] md:rounded-[18px] md:border-[5px]",
                monster.burned && "opacity-70 grayscale"
              )}
            >
              <BoosterArtwork
                uri={monster.metadataUri}
                card={monster}
                label={name ? `${title} · ${name}` : title}
                interactive
                eager
              />
            </div>
          </div>

          <div className="min-w-0 md:col-start-2">
            <DetailHeader
              beside
              chain="base"
              eyebrow="Base · TCG card"
              name={title}
              subtitle={name && name !== title ? name : undefined}
              id={{
                display: `Token ID ${monster.tokenId}`,
                value: monster.tokenId,
                label: `Copy token id ${monster.tokenId}`
              }}
              aside={
                <>
                  <p className="text-lg font-extrabold leading-none text-ink">
                    {place}
                  </p>
                  <Flags
                    flags={[
                      monster.burned && {
                        key: "burned",
                        label: "Burned",
                        tone: "text-red-600"
                      },
                      traits.Glitter === "Yes" && {
                        key: "glitter",
                        label: (
                          <>
                            <Sparkles aria-hidden="true" size={11} />
                            Glitter
                          </>
                        ),
                        tone: "text-grape"
                      }
                    ]}
                  />
                </>
              }
            />
          </div>

          <div className="col-span-2 min-w-0 md:col-span-1 md:col-start-2">
            {monster.isOriginal && !monster.burned ? (
              <section
                aria-labelledby="card-daily-heading"
                className="rounded-2xl border border-grape/20 bg-white/90 p-4 shadow-[0_12px_28px_-20px_rgba(79,70,229,.7)]"
              >
                <h2
                  id="card-daily-heading"
                  className="flex items-center gap-1.5 text-[15px] font-extrabold text-ink"
                >
                  <Sparkles
                    aria-hidden="true"
                    size={15}
                    className="text-grape"
                  />
                  Daily cards
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  An original mints new cards of its family, one daily claim at
                  a time.
                </p>
                {original.data && (
                  <BoosterOriginalControls
                    original={{
                      ...original.data.item,
                      owner: ownership.data ?? original.data.item.owner
                    }}
                  />
                )}
                {original.isPending && (
                  <p role="status" className="mt-3 text-[13px] text-muted">
                    Loading daily cards…
                  </p>
                )}
                {original.error && (
                  <p role="alert" className="mt-3 text-[13px] text-muted">
                    Daily cards are temporarily unavailable.
                  </p>
                )}
              </section>
            ) : (
              !monster.isOriginal && (
                <section
                  aria-label="Its family"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink/10 bg-white/80 p-4"
                >
                  <p className="min-w-0 text-[13px] text-ink/80">
                    <span className={cn(LABEL, "block")}>Its family</span>
                    {monster.sequence != null
                      ? `Card ${monster.sequence} minted from its original.`
                      : "Minted from an original."}{" "}
                    The original keeps the family’s mint rights.
                  </p>
                  {originalId && (
                    <Link
                      className={cn(
                        PILL,
                        "shrink-0 border border-ink/15 bg-white text-ink hover:bg-line/30"
                      )}
                      to={`/monsters/${monster.collection}/${originalId}`}
                    >
                      View the original
                      <ArrowRight aria-hidden="true" size={14} />
                    </Link>
                  )}
                </section>
              )
            )}

            {monster.burned && (
              <p
                role="status"
                className={cn(NOTICE, "border-red-200 bg-red-50 text-red-900")}
              >
                This card was burned. It can no longer be owned or moved; its
                traits are kept as a record.
              </p>
            )}

            <h2 className={HEADING}>Traits</h2>
            <Facts
              facts={[
                { label: "Type", value: attribute("Type", traits.Type) },
                { label: "Color", value: attribute("Color", traits.Color) },
                { label: "Horn", value: attribute("Horn", traits.Horn) },
                {
                  label: "Glitter",
                  value: attribute("Glitter", traits.Glitter)
                },
                {
                  label: "Variant",
                  value: attribute("Variant", monster.variantId)
                },
                { label: "Chain", value: "Base", chain: "base" }
              ]}
            />
            <h2 className={HEADING}>Birth</h2>
            <BoosterBirthDetails
              collection={monster.collection}
              tokenId={monster.tokenId}
              facts={
                !monster.burned && owner
                  ? [
                      {
                        label: own ? "In your collection" : "Lives with",
                        value: own ? (
                          <Address value={owner} />
                        ) : (
                          <Address
                            value={owner}
                            href={collectorHref(owner, "tcg")}
                          />
                        )
                      }
                    ]
                  : []
              }
            />
            {!monster.burned && owner && (
              <>
                <div className="mt-3 empty:hidden">
                  <NftTransferButton
                    key={`${collection}:${tokenId}`}
                    collection={collection as HexAddress}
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
                      className={cn("font-bold underline", FOCUS)}
                      onClick={() => void ownership.refetch()}
                    >
                      Check again
                    </button>
                  </p>
                )}
              </>
            )}

            <DetailLinks
              links={[
                {
                  label: "Contract",
                  href: `https://basescan.org/address/${monster.collection}`
                },
                {
                  label: "BaseScan",
                  href: `https://basescan.org/nft/${monster.collection}/${monster.tokenId}`
                },
                artwork.data?.image?.startsWith("https://") && {
                  label: "Artwork",
                  href: artwork.data.image
                }
              ]}
            />
          </div>
        </div>

        <MonsterActionCards
          tokenId={monster.tokenId}
          canAdventure={!monster.burned && environment.evolutionEnabled}
          canGrade={!monster.burned && !query.isError && artwork.canGrade}
          hasHistory={artwork.hasHistory}
          loading={artwork.isActionsPending}
          error={Boolean(
            artwork.actionsError ||
              (environment.portalsEnabled && query.isError)
          )}
          onRetry={() => void query.refetch()}
        />
      </article>
    </main>
  );
}
