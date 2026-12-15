import { useMemo } from "react";
import { getAddress, isAddress } from "viem";
import { useAccount } from "wagmi";

import { useMarketplace } from "@/hooks/marketplace/useMarketplace";
import {
  parseMarketAssetId,
  type MarketOrder
} from "@/lib/marketplace/marketApi";
import type { YunipalToken } from "@/lib/yunipalsIndexer";

export type TokenMarketStatus =
  /** No marketplace is configured for this deployment. */
  | "off"
  | "loading"
  | "error"
  /** The marketplace does not cover this chain. */
  | "unsupported"
  /** Ownership or availability must be checked again before trading. */
  | "stale"
  | "ready";

/** What the viewer can do with one order. */
export type OrderAction =
  | "buy"
  | "accept"
  | "connect"
  /** The viewer's own order: cancel it, and change its price when allowed. */
  | "own"
  | null;

/**
 * The marketplace state of one Yunipal and what the connected wallet may do
 * with it. The rules match the marketplace panel the page used before.
 */
export function useTokenMarket(token: YunipalToken) {
  const asset = useMemo(() => {
    try {
      return parseMarketAssetId(token);
    } catch {
      return null;
    }
  }, [token.chain, token.chainId, token.contractAddress, token.tokenId]);
  const { address } = useAccount();
  const { configured, capabilities, market } = useMarketplace(
    asset,
    token.lastTransferBlock
  );
  const flags = capabilities.data?.[token.chain];
  const data = market.data;
  const owns = Boolean(
    address &&
    isAddress(token.owner) &&
    getAddress(address) === getAddress(token.owner)
  );
  const valid = Boolean(
    data &&
    !data.hidden &&
    !data.burned &&
    !token.hidden &&
    !token.burned &&
    data.lifecycle === token.lifecycle &&
    data.availability.evidence === "current"
  );
  const orders: MarketOrder[] = data
    ? [...data.listings, ...data.offers].filter(
        (order) =>
          order.status === "active" && order.lifecycle === token.lifecycle
      )
    : [];

  const status: TokenMarketStatus = !configured
    ? "off"
    : capabilities.isLoading || market.isLoading
      ? "loading"
      : capabilities.isError || market.isError || !asset
        ? "error"
        : !flags?.read
          ? "unsupported"
          : !valid
            ? "stale"
            : "ready";
  const ready = status === "ready";

  const isOwnOrder = (order: MarketOrder) =>
    Boolean(address && getAddress(address) === getAddress(order.maker));

  const actionFor = (order: MarketOrder): OrderAction => {
    if (isOwnOrder(order)) return "own";
    if (!ready || !flags) return null;
    if (!address)
      return order.side === "listing" && flags.buy ? "connect" : null;
    if (order.side === "listing") return flags.buy && !owns ? "buy" : null;
    return flags.acceptOffer && owns ? "accept" : null;
  };

  /** Whether the viewer's own order may be replaced at a new price. */
  const canChangePrice = (order: MarketOrder) =>
    ready &&
    Boolean(
      order.side === "listing"
        ? flags?.createListing && owns
        : flags?.createOffer && !owns
    );

  /** The order the viewer can create: owners list, everyone else offers. */
  const createSide: MarketOrder["side"] = owns ? "listing" : "offer";
  const canCreate =
    Boolean(asset && address && ready) &&
    Boolean(owns ? flags?.createListing : flags?.createOffer) &&
    !orders.some((order) => isOwnOrder(order) && order.side === createSide);
  /** Without a wallet, "Make an offer" asks the viewer to connect first. */
  const canOfferAfterConnect = !address && ready && Boolean(flags?.createOffer);

  const listing = orders.find((order) => order.side === "listing");
  const offer = orders.find((order) => order.side === "offer");

  /** Why there is nothing to show when the market is readable but empty. */
  const emptyNote =
    data?.listingState === "updating" || data?.offerAvailability === "partial"
      ? "Listings or offers are updating."
      : data?.listingState === "unavailable" ||
          data?.offerAvailability === "unavailable"
        ? "Prices are temporarily unavailable."
        : "No active listings or offers.";

  return {
    asset,
    address,
    status,
    owns,
    orders,
    listing,
    offer,
    listingState: data?.listingState,
    offersComplete: data?.offerAvailability === "complete",
    createSide,
    canCreate,
    canOfferAfterConnect,
    emptyNote,
    actionFor,
    canChangePrice,
    refreshing: capabilities.isFetching || market.isFetching,
    refresh: () => {
      void capabilities.refetch();
      void market.refetch();
    }
  };
}

export type TokenMarket = ReturnType<typeof useTokenMarket>;
