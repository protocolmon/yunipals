import { useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { BookOpen, Loader2, Route } from "lucide-react";
import { Link } from "react-router-dom";

import {
  Address,
  DateToggle,
  FOCUS,
  HEADING,
  ZERO_ADDRESS
} from "@/components/detail/atoms";
import { Journey, type JourneyStep } from "@/components/detail/Journey";
import {
  ARTWORK_FRAME,
  BackButton,
  COLUMNS,
  DetailHeader,
  DetailLinks,
  DetailLoading,
  DetailMessage,
  DetailPanel,
  DetailTabs,
  Facts,
  Flags,
  FRAME,
  NOTICE,
  PILL,
  SHELL
} from "@/components/detail/layout";
import { QueryError } from "@/components/QueryState";
import { TokenArtwork } from "@/components/TokenArtwork";
import { chainDetails } from "@/data/chains";
import { useCollectibleAnalytics } from "@/hooks/useCollectibleAnalytics";
import { usePageMetadata } from "@/hooks/usePageMetadata";
import { formatInteger } from "@/lib/format";
import {
  fetchIsland,
  fetchIslandTransfers,
  islandOwnerHref,
  islandsCollectionHref,
  islandsCollectionId,
  type IslandCollectionId,
  normalizeIslandTokenId
} from "@/lib/islandsIndexer";
import { cn } from "@/lib/utils";
import { IndexerError } from "@/lib/yunipalsIndexer";
import { IslandHostingHistory } from "@/pages/arena/live/IslandHostingHistory";
import { IslandAirdropInfo } from "./IslandAirdropInfo";
import { IslandUnstake } from "./IslandUnstake";

type IslandTab = "story" | "journey";

/** An Island's own page, in the same design as an OG Yunipal's. */
export function IslandDetail({
  tokenId,
  collectionId = islandsCollectionId
}: {
  tokenId: string;
  collectionId?: IslandCollectionId;
}) {
  const chain = collectionId === "base-islands-v2" ? "base" : "ethereum";
  const explorer = chainDetails[chain].explorerUrl;
  const id = normalizeIslandTokenId(tokenId);
  const [tab, setTab] = useState<IslandTab>("story");
  const detail = useQuery({
    queryKey: [collectionId, "token", id],
    queryFn: ({ signal }) => fetchIsland(id!, signal, collectionId),
    enabled: id !== null,
    retry: (count, error) =>
      !(error instanceof IndexerError && error.status === 404) && count < 2,
    staleTime: 30_000,
    refetchInterval: 15_000
  });
  const transfers = useInfiniteQuery({
    queryKey: [collectionId, "transfers", id],
    queryFn: ({ pageParam, signal }) =>
      fetchIslandTransfers(id!, pageParam, signal, collectionId),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor || undefined,
    enabled: id !== null,
    staleTime: 30_000
  });
  const token = detail.data?.token;
  useCollectibleAnalytics(
    Boolean(token),
    `${collectionId}:${tokenId}`,
    "islands",
    chain
  );
  const name =
    token?.metadata?.name || `${token?.edition || "Yunipals"} Island`;
  usePageMetadata(
    `${name} #${id || tokenId} — Yunipals`,
    `Explore this ${chain === "base" ? "airdropped Base" : "original Ethereum"} island, its artwork, current owner, and transfer history.`
  );

  const backToCollection = (
    <Link
      to={islandsCollectionHref}
      className={cn(PILL, "border border-ink/15 bg-white text-ink")}
    >
      Back to islands
    </Link>
  );
  if (id === null)
    return (
      <DetailMessage
        title="That island token ID is not valid"
        body="A token ID is made of digits only. Check the address and try again."
        actions={backToCollection}
      />
    );
  if (detail.isLoading) return <DetailLoading label="Loading island" />;
  if (detail.isError || !token) {
    const missing =
      detail.error instanceof IndexerError && detail.error.status === 404;
    return (
      <DetailMessage
        title={
          missing
            ? "This island could not be found"
            : "This island could not be loaded"
        }
        body={
          missing
            ? "It may not exist in this collection."
            : "The islands collection could not be reached just now."
        }
        actions={
          <>
            {!missing && (
              <button
                type="button"
                onClick={() => void detail.refetch()}
                className={cn(PILL, "bg-ink text-white")}
              >
                Try again
              </button>
            )}
            {backToCollection}
          </>
        }
      />
    );
  }

  const holder = token.staking?.staker ?? token.owner;
  const moves = transfers.data?.pages.flatMap((page) => page.items) ?? [];
  const latest = moves.at(-1);
  const steps: JourneyStep[] = moves.map((transfer) => {
    const minted = transfer.from === ZERO_ADDRESS;
    const burned = transfer.to === ZERO_ADDRESS;
    const block = (
      <a
        href={`${explorer}/tx/${transfer.transactionHash}`}
        target="_blank"
        rel="noreferrer"
        title="View the transaction"
        className={cn(
          "rounded underline decoration-ink/25 underline-offset-[3px] hover:decoration-ink",
          FOCUS
        )}
      >
        Block {formatInteger(transfer.blockNumber)}
      </a>
    );
    return {
      key: transfer.id,
      when: <DateToggle timestamp={Number(transfer.blockTimestamp)} withTime />,
      title: burned ? (
        "Burned"
      ) : (
        <>
          {minted ? "Minted to" : "Moved to"}{" "}
          <Address
            value={transfer.to}
            href={islandOwnerHref(transfer.to, collectionId)}
          />
        </>
      ),
      note: minted ? (
        <>
          Minted on {chainDetails[chain].label} · {block}
        </>
      ) : (
        <>
          From{" "}
          <Address
            value={transfer.from}
            href={islandOwnerHref(transfer.from, collectionId)}
          />
          <span>· {block}</span>
        </>
      )
    };
  });
  if (!token.burned && holder && !transfers.hasNextPage)
    steps.push({
      key: "now",
      current: true,
      when: "Today",
      title: (
        <>
          Lives with{" "}
          <Address
            value={holder}
            href={islandOwnerHref(holder, collectionId)}
          />
        </>
      ),
      note:
        token.staking?.status === "staked"
          ? "Held in the legacy staking contract"
          : "Current collector"
    });

  return (
    <main className={SHELL}>
      <article className={FRAME}>
        <BackButton fallback={islandsCollectionHref} />
        <div className={cn(COLUMNS, "mt-5")}>
          <div
            className={cn(
              ARTWORK_FRAME,
              "aspect-square",
              token.burned && "opacity-70 grayscale"
            )}
          >
            <TokenArtwork
              src={token.metadata?.image || null}
              alt={`${name} #${token.tokenId}`}
              eager
            />
          </div>

          <div className="min-w-0">
            <DetailHeader
              chain={token.chain}
              eyebrow={`${chainDetails[token.chain].label} · Island`}
              name={name}
              id={{
                display: `#${token.tokenId}`,
                value: token.tokenId,
                label: `Copy token id ${token.tokenId}`
              }}
              aside={
                <>
                  <p className="text-lg font-extrabold leading-none text-ink">
                    {token.edition}
                  </p>
                  <Flags
                    flags={[
                      token.burned && {
                        key: "burned",
                        label: "Burned",
                        tone: "text-red-600"
                      },
                      {
                        key: "origin",
                        label:
                          collectionId === "base-islands-v2"
                            ? "Airdropped"
                            : "Original",
                        tone:
                          collectionId === "base-islands-v2"
                            ? "text-bluex"
                            : "text-grape"
                      },
                      token.staking?.status === "staked" && {
                        key: "staked",
                        label: "Staked",
                        tone: "text-ink/70"
                      }
                    ]}
                  />
                </>
              }
            />

            {token.burned && (
              <p
                role="status"
                className={cn(NOTICE, "border-red-200 bg-red-50 text-red-900")}
              >
                This island was burned and has no current owner. Its traits and
                journey are kept as a record.
              </p>
            )}
            {token.chain === "ethereum" && (
              <IslandUnstake key={token.tokenId} token={token} />
            )}

            <DetailTabs
              idPrefix="island"
              label="Island page sections"
              tab={tab}
              onChange={setTab}
              tabs={[
                { id: "story", label: "Story", Icon: BookOpen },
                { id: "journey", label: "Journey", Icon: Route }
              ]}
            />

            {tab === "story" && (
              <DetailPanel idPrefix="island" id="story">
                {!token.metadata && (
                  <p
                    role="status"
                    className={cn(
                      NOTICE,
                      "border-amber-200 bg-amber-50 text-amber-900"
                    )}
                  >
                    Artwork and description are currently unavailable. Its owner
                    and journey are still shown.
                  </p>
                )}
                {token.metadata?.description && (
                  <p className="mt-4 whitespace-pre-line text-base leading-[1.65] text-ink/90 first-letter:float-left first-letter:pr-2 first-letter:pt-1.5 first-letter:font-display first-letter:text-[46px] first-letter:leading-[.8] first-letter:text-grape">
                    {token.metadata.description}
                  </p>
                )}
                <h2 className={HEADING}>Traits</h2>
                <Facts
                  facts={[
                    ...(token.metadata?.attributes ?? []).map((attribute) => ({
                      label: attribute.trait_type,
                      value: String(attribute.value)
                    })),
                    { label: "Edition", value: token.edition },
                    {
                      label: "Minted",
                      value: (
                        <DateToggle timestamp={Number(token.mintTimestamp)} />
                      )
                    },
                    {
                      label: "Mint block",
                      value: formatInteger(token.mintBlock)
                    },
                    {
                      label: "Chain",
                      value: chainDetails[token.chain].label,
                      chain: token.chain
                    },
                    ...(token.owner && !token.burned && holder
                      ? [
                          {
                            label:
                              token.staking?.status === "unverified"
                                ? "Custody address"
                                : "Lives with",
                            value: (
                              <Address
                                value={holder}
                                href={islandOwnerHref(holder, collectionId)}
                              />
                            )
                          }
                        ]
                      : [])
                  ]}
                />
                {!token.burned && token.staking?.status === "staked" && (
                  <p className="mt-3 text-xs text-muted">
                    Staked: held in the legacy staking contract. Lives with
                    shows the verified staking wallet.
                  </p>
                )}
                {!token.burned && token.staking?.status === "unverified" && (
                  <p role="status" className="mt-3 text-xs text-muted">
                    Held in the staking contract. Its staking wallet has not
                    been verified yet.
                  </p>
                )}
                {detail.data?.indexingStatus?.indexedBlock && (
                  <p className="mt-3 text-[11px] text-muted">
                    Ownership indexed through {chainDetails[chain].label} block{" "}
                    {formatInteger(detail.data.indexingStatus.indexedBlock)}.
                  </p>
                )}
              </DetailPanel>
            )}

            {tab === "journey" && (
              <DetailPanel idPrefix="island" id="journey">
                <h2 className="mt-5 font-display text-xl">
                  The journey so far
                </h2>
                {transfers.isLoading ? (
                  <p role="status" className="mt-3 text-[13px] text-muted">
                    Loading the journey…
                  </p>
                ) : transfers.isError && !transfers.data ? (
                  <div className="mt-4">
                    <QueryError
                      message="The journey could not be loaded."
                      onRetry={() => void transfers.refetch()}
                    />
                  </div>
                ) : (
                  <Journey steps={steps} />
                )}
                {transfers.isError && transfers.data && (
                  <div className="mt-4">
                    <QueryError
                      message="More transfers could not be loaded."
                      onRetry={() =>
                        void (transfers.isFetchNextPageError
                          ? transfers.fetchNextPage()
                          : transfers.refetch())
                      }
                    />
                  </div>
                )}
                {transfers.hasNextPage && (
                  <button
                    type="button"
                    disabled={transfers.isFetchingNextPage}
                    onClick={() => void transfers.fetchNextPage()}
                    className={cn(
                      PILL,
                      "mt-4 border border-ink/15 bg-white text-ink hover:bg-line/30 disabled:opacity-60"
                    )}
                  >
                    {transfers.isFetchingNextPage && (
                      <Loader2
                        aria-hidden="true"
                        className="animate-spin"
                        size={14}
                      />
                    )}
                    Show more moves
                  </button>
                )}
                <IslandAirdropInfo token={token} name={name} />
              </DetailPanel>
            )}

            <DetailLinks
              links={[
                {
                  label: "OpenSea",
                  href: `https://opensea.io/assets/${token.chain}/${token.contractAddress}/${token.tokenId}`
                },
                {
                  label: chain === "base" ? "BaseScan" : "Etherscan",
                  href: `${explorer}/token/${token.contractAddress}?a=${token.tokenId}`
                },
                latest && {
                  label: "Latest transfer",
                  href: `${explorer}/tx/${latest.transactionHash}`
                }
              ]}
            />
          </div>
        </div>

        <IslandHostingHistory
          chainId={token.chainId}
          collection={token.contractAddress}
          tokenId={token.tokenId}
        />
      </article>
    </main>
  );
}
