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
    ? data.listings.filter(
        (order) =>
          order.side === "listing" &&
          order.status === "active" &&
          order.lifecycle === token.lifecycle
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
    if (order.side !== "listing") return null;
    if (isOwnOrder(order)) return "own";
    if (!ready || !flags?.buy || owns) return null;
    return address ? "buy" : "connect";
  };

  const canList = Boolean(
    asset && address && ready && owns && flags?.createListing
  );
  const canChangePrice = (order: MarketOrder) =>
    canList && order.side === "listing" && isOwnOrder(order);
  const canCreate = canList && !orders.some(isOwnOrder);
  const listing = orders[0];
  const emptyNote =
    data?.listingState === "updating"
      ? "Listings are updating."
      : data?.listingState === "unavailable"
        ? "Prices are temporarily unavailable."
        : "No active listings.";

  return {
    asset,
    address,
    status,
    owns,
    orders,
    listing,
    canCreate,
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
