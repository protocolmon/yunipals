import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";

import { TokenArtwork } from "@/components/TokenArtwork";
import { TokenVersionInfo } from "@/components/TokenVersions";
import { OrderCancellationDialog } from "@/components/marketplace/OrderCancellationDialog";
import { OrderCreationDialog } from "@/components/marketplace/OrderCreationDialog";
import { TradeReviewDialog } from "@/components/marketplace/TradeReviewDialog";
import { useTradingConsent } from "@/components/marketplace/TradingConsentProvider";
import { Parachute } from "@/components/ui/Parachute";
import { chainDetails } from "@/data/chains";
import { useAnalyticsConnectModal } from "@/hooks/useAnalyticsConnectModal";
import { useCollectibleAnalytics } from "@/hooks/useCollectibleAnalytics";
import { usePageMetadata } from "@/hooks/usePageMetadata";
import { collectorHref, originalTokenEdition } from "@/lib/collectionEdition";
import { formatInteger } from "@/lib/format";
import type { MarketOrder } from "@/lib/marketplace/marketApi";
import { cn } from "@/lib/utils";
import {
  fetchToken,
  getDisplayedRarity,
  getTokenAttribute,
  hasRarityCap,
  type IndexedChain,
  type Transfer,
  type YunipalToken
} from "@/lib/yunipalsIndexer";
import {
  Address,
  DateToggle,
  FOCUS,
  HEADING,
  ZERO_ADDRESS
} from "@/components/detail/atoms";
import {
  ARTWORK_FRAME,
  BackButton,
  COLUMNS,
  DetailHeader,
  DetailLinks,
  DetailLoading,
  DetailMessage,
  Flags,
  FRAME,
  NOTICE,
  PILL,
  RarityPoints,
  SHELL
} from "@/components/detail/layout";
import { useTokenMarket } from "./hooks/useTokenMarket";
import { Journey, type JourneyStep } from "@/components/detail/Journey";
import {
  MarketTab,
  PageTabs,
  PriceSection,
  type MarketActions,
  type PageTab
} from "./Market";
import { Traits } from "./Traits";

/** Burned, Special, First Edition and Airdrop, like the card. */
function TokenFlags({ token }: { token: YunipalToken }) {
  const has = (label: string) => getTokenAttribute(token, label) === "Yes";
  return (
    <Flags
      flags={[
        token.burned && {
          key: "burned",
          label: "Burned",
          tone: "text-red-600"
        },
        has("Special") && {
          key: "special",
          label: "Special",
          tone: "text-grape"
        },
        has("First Edition") && {
          key: "first",
          label: "First edition",
          tone: "text-ink/70"
        },
        has("Airdrop") && {
          key: "airdrop",
          label: (
            <>
              <Parachute className="h-3 w-3" />
              Airdrop
            </>
          ),
          tone: "text-bluex"
        }
      ]}
    />
  );
}

/** The Yunipal's displayed rarity, with its raw points when capped. */
function Rarity({ token }: { token: YunipalToken }) {
  return (
    <RarityPoints
      points={getDisplayedRarity(token)}
      raw={hasRarityCap(token) ? token.rarityPoints : null}
    />
  );
}

/** How many transfer steps a journey shows before the middle is folded. */
const JOURNEY_FOLD = 4;

function dateAttribute(token: YunipalToken, label: string) {
  const value = getTokenAttribute(token, label);
  return typeof value === "number" && value > 0 ? value : undefined;
}

function textAttribute(token: YunipalToken, label: string) {
  const value = getTokenAttribute(token, label);
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

/** The Yunipal's life as a logbook: hatched, every move, and where it is now. */
function journeySteps(
  token: YunipalToken,
  transfers: readonly Transfer[],
  options: { owns: boolean; expanded: boolean; onExpand: () => void }
): JourneyStep[] {
  const chain = chainDetails[token.chain];
  const collector = (address: string) =>
    collectorHref(address, originalTokenEdition(token.chain));
  const block = (transfer: Transfer) => (
    <a
      href={`${chain.explorerUrl}/tx/${transfer.transaction_hash}`}
      target="_blank"
      rel="noreferrer"
      title="View the transaction"
      className={cn(
        "rounded underline decoration-ink/25 underline-offset-[3px] hover:decoration-ink",
        FOCUS
      )}
    >
      Block {formatInteger(transfer.block_number)}
    </a>
  );
  const steps: JourneyStep[] = [];

  const birthday = dateAttribute(token, "Birthday");
  if (birthday) {
    const home = textAttribute(token, "Opening Network");
    steps.push({
      key: "hatched",
      when: <DateToggle timestamp={birthday} />,
      title: home ? `Hatched on ${home}` : "Hatched",
      note:
        textAttribute(token, "Background") ?? textAttribute(token, "Type") ?? ""
    });
  }

  const moves = transfers.map((transfer) => {
    const minted = transfer.from === ZERO_ADDRESS;
    return {
      key: transfer.id,
      when: (
        <DateToggle timestamp={Number(transfer.block_timestamp)} withTime />
      ),
      title: (
        <>
          {minted ? "Went home with" : "Moved in with"}{" "}
          <Address value={transfer.to} href={collector(transfer.to)} />
        </>
      ),
      note: minted ? (
        <>
          Minted on {chain.label} · {block(transfer)}
        </>
      ) : (
        <>
          From <Address value={transfer.from} href={collector(transfer.from)} />
          <span>· {block(transfer)}</span>
        </>
      )
    };
  });
  if (moves.length > JOURNEY_FOLD && !options.expanded) {
    steps.push(moves[0], {
      key: "more",
      when: "",
      title: (
        <button
          type="button"
          onClick={options.onExpand}
          className={cn(
            "rounded-full border border-ink/15 bg-white px-3 py-1 text-xs font-bold text-ink hover:bg-line/40",
            FOCUS
          )}
        >
          Show {moves.length - 3} more moves
        </button>
      ),
      note: ""
    });
    steps.push(...moves.slice(-2));
  } else {
    steps.push(...moves);
  }

  const refreshed = dateAttribute(token, "Last metadata update");
  if (refreshed) {
    steps.push({
      key: "refreshed",
      when: <DateToggle timestamp={refreshed} />,
      title: "Details refreshed",
      note: "Latest metadata update"
    });
  }

  if (token.burned) {
    steps.push({
      key: "burned",
      current: true,
      when: "Today",
      title: "Burned",
      note: "Sent to the burn address. It has no collector now."
    });
  } else {
    steps.push({
      key: "now",
      current: true,
      when: "Today",
      title: options.owns ? (
        "Lives with you"
      ) : (
        <>
          Lives with{" "}
          <Address value={token.owner} href={collector(token.owner)} />
        </>
      ),
      note: options.owns ? (
        <>
          Your wallet <Address value={token.owner} />
        </>
      ) : (
        "Current collector"
      )
    });
  }
  return steps;
}

/** The trading dialog that is open, if any. */
type Dialog =
  | { kind: "trade"; order: MarketOrder; returnFocus: HTMLElement }
  | {
      kind: "create";
      side: MarketOrder["side"];
      replacing?: MarketOrder;
      returnFocus: HTMLElement;
    }
  | { kind: "cancel"; order: MarketOrder; returnFocus: HTMLElement };

function YunipalPage({
  token,
  transfers
}: {
  token: YunipalToken;
  transfers: readonly Transfer[];
}) {
  const pageRef = useRef<HTMLElement>(null);
  const [tab, setTab] = useState<PageTab>("story");
  const [expanded, setExpanded] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const market = useTokenMarket(token);
  const { requestTradingConsent } = useTradingConsent();
  const { openConnectModal } = useAnalyticsConnectModal("token-market");

  // A different Yunipal, or a new lifecycle of this one, closes any dialog.
  useEffect(() => {
    setDialog(null);
  }, [token.chain, token.contractAddress, token.tokenId, token.lifecycle]);

  const chain = chainDetails[token.chain];
  const name = token.name || "Unknown Yunipal";
  const noMetadata = token.metadataAvailable === false;
  const description =
    typeof token.description === "string" && token.description.trim() !== ""
      ? token.description
      : null;
  const latest = transfers.at(-1);

  const actions: MarketActions = {
    buy: (order, returnFocus) =>
      requestTradingConsent(() =>
        setDialog({ kind: "trade", order, returnFocus })
      ),
    accept: (order, returnFocus) =>
      requestTradingConsent(() =>
        setDialog({ kind: "trade", order, returnFocus })
      ),
    create: (side, returnFocus, replacing) =>
      requestTradingConsent(() =>
        setDialog({ kind: "create", side, replacing, returnFocus })
      ),
    cancel: (order, returnFocus) =>
      setDialog({ kind: "cancel", order, returnFocus }),
    connect: () => openConnectModal?.()
  };

  return (
    <main ref={pageRef} tabIndex={-1} className={cn(SHELL, "outline-none")}>
      <article className={FRAME}>
        <BackButton fallback={`/?chain=${token.chain}`} />

        <div className={cn(COLUMNS, "mt-5")}>
          <div
            className={cn(
              ARTWORK_FRAME,
              "aspect-square",
              token.burned && "opacity-70 grayscale"
            )}
          >
            <TokenArtwork
              src={noMetadata ? null : token.image}
              alt={`${name} artwork`}
              eager
            />
          </div>

          <div className="min-w-0">
            <DetailHeader
              chain={token.chain}
              eyebrow={chain.label}
              name={name}
              muted={!token.name}
              id={{
                display: `#${token.tokenId}`,
                value: token.tokenId,
                label: `Copy token id ${token.tokenId}`
              }}
              aside={
                <>
                  {!noMetadata && <Rarity token={token} />}
                  <TokenFlags token={token} />
                </>
              }
            />

            {!token.burned && (
              <PriceSection market={market} actions={actions} />
            )}

            <PageTabs
              tab={tab}
              onChange={setTab}
              orders={market.orders.length}
            />

            {tab === "story" && (
              <div
                role="tabpanel"
                id="yunipal-panel-story"
                aria-labelledby="yunipal-tab-story"
              >
                {noMetadata && (
                  <p
                    role="status"
                    className={cn(
                      NOTICE,
                      "border-amber-200 bg-amber-50 text-amber-900"
                    )}
                  >
                    Metadata is currently unavailable for this Yunipal. Its
                    on-chain identity, owner and journey are still shown.
                  </p>
                )}
                {token.burned && (
                  <p
                    role="status"
                    className={cn(
                      NOTICE,
                      "border-red-200 bg-red-50 text-red-900"
                    )}
                  >
                    This Yunipal was burned. It can no longer be owned, bought
                    or sold; its traits and journey are kept as a record.
                  </p>
                )}
                <TokenVersionInfo token={token} />

                {description && !noMetadata && (
                  <p className="mt-4 text-base leading-[1.65] text-ink/90 first-letter:float-left first-letter:pr-2 first-letter:pt-1.5 first-letter:font-display first-letter:text-[46px] first-letter:leading-[.8] first-letter:text-grape">
                    {description}
                  </p>
                )}

                <h2 className={HEADING}>Traits</h2>
                <Traits token={token} />
              </div>
            )}

            {tab === "journey" && (
              <div
                role="tabpanel"
                id="yunipal-panel-journey"
                aria-labelledby="yunipal-tab-journey"
              >
                <h2 className="mt-5 font-display text-xl">
                  The journey so far
                </h2>
                <Journey
                  steps={journeySteps(token, transfers, {
                    owns: market.owns && !token.burned,
                    expanded,
                    onExpand: () => setExpanded(true)
                  })}
                />
                {transfers.length === 0 && (
                  <p className="mt-3 text-[13px] text-muted">
                    No transfers have been indexed for this lifecycle yet.
                  </p>
                )}
              </div>
            )}

            {tab === "market" && (
              <div
                role="tabpanel"
                id="yunipal-panel-market"
                aria-labelledby="yunipal-tab-market"
              >
                {token.burned ? (
                  <p className="mt-5 text-[13px] text-muted">
                    A burned Yunipal cannot be listed or bought.
                  </p>
                ) : (
                  <MarketTab token={token} market={market} actions={actions} />
                )}
              </div>
            )}

            <DetailLinks
              links={[
                {
                  label: "Contract",
                  href: `${chain.explorerUrl}/address/${token.contractAddress}`
                },
                token.tokenUri &&
                  !noMetadata && { label: "Metadata", href: token.tokenUri },
                latest && {
                  label: "Latest transfer",
                  href: `${chain.explorerUrl}/tx/${latest.transaction_hash}`
                }
              ]}
            />
          </div>
        </div>
      </article>

      {dialog?.kind === "trade" && (
        <TradeReviewDialog
          key={dialog.order.orderHash}
          order={dialog.order}
          returnFocus={dialog.returnFocus}
          fallbackFocus={pageRef}
          name={token.name || "Yunipal"}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "create" && market.asset && (
        <OrderCreationDialog
          key={`${market.asset.chainId}:${market.asset.contractAddress}:${market.asset.tokenId}:${dialog.side}:${dialog.replacing?.orderHash ?? "new"}`}
          asset={market.asset}
          lifecycle={token.lifecycle}
          side={dialog.side}
          replacing={dialog.replacing}
          name={token.name || "Yunipal"}
          returnFocus={dialog.returnFocus}
          fallbackFocus={pageRef}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "cancel" && (
        <OrderCancellationDialog
          key={dialog.order.orderHash}
          order={dialog.order}
          returnFocus={dialog.returnFocus}
          fallbackFocus={pageRef}
          onClose={() => setDialog(null)}
        />
      )}
    </main>
  );
}

/** A Yunipal's own page: its story, its market and its journey. */
export function TokenDetail({
  chain,
  tokenId
}: {
  chain: IndexedChain;
  tokenId: string;
}) {
  const validTokenId = /^\d+$/.test(tokenId);
  const chainLabel = chainDetails[chain].label;
  const detailQuery = useQuery({
    enabled: validTokenId,
    queryKey: ["collection", "token", chain, tokenId],
    queryFn: ({ signal }) => fetchToken(chain, tokenId, signal)
  });
  useCollectibleAnalytics(
    Boolean(detailQuery.data),
    `${chain}:${tokenId}`,
    "yunipals",
    chain
  );

  usePageMetadata(
    detailQuery.data?.token.name
      ? `${detailQuery.data.token.name} #${tokenId} on ${chainLabel} — Yunipals`
      : `Yunipal #${tokenId} on ${chainLabel}`
  );

  const backToCollection = (
    <Link
      to={`/?chain=${chain}`}
      className={cn(PILL, "border border-ink/15 bg-white text-ink")}
    >
      Back to the collection
    </Link>
  );

  if (!validTokenId) {
    return (
      <DetailMessage
        title="That token ID is not valid"
        body="A token ID is made of digits only. Check the address and try again."
        actions={backToCollection}
      />
    );
  }

  if (detailQuery.isLoading) return <DetailLoading label="Loading Yunipal" />;

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <DetailMessage
        title="This Yunipal could not be found"
        body="It may not exist on this chain, or the collection could not be reached just now."
        actions={
          <>
            <button
              type="button"
              onClick={() => void detailQuery.refetch()}
              className={cn(PILL, "bg-ink text-white")}
            >
              Try again
            </button>
            {backToCollection}
          </>
        }
      />
    );
  }

  return (
    <YunipalPage
      token={detailQuery.data.token}
      transfers={detailQuery.data.transfers}
    />
  );
}
