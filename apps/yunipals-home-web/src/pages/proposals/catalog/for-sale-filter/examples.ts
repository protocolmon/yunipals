import { useQuery } from "@tanstack/react-query";

import { startFilters } from "@/components/collection-filters/model";
import {
  fetchCollectionPage,
  type CollectionToken
} from "@/lib/collectionBrowser";
import type { CollectionChain } from "@/lib/collectionBrowserFilters";

/*
 * Real Yunipals from the collection, with example listings made up for this
 * proposal. Every price here is fictional and labelled as an example: the
 * marketplace is not asked, so nothing can be mistaken for a live listing.
 */

export type Currency = "ETH" | "POL" | "BNB";

export const CURRENCIES: { currency: Currency; chain: CollectionChain }[] = [
  { currency: "ETH", chain: "ethereum" },
  { currency: "POL", chain: "polygon" },
  { currency: "BNB", chain: "bnb" }
];

export const CHAINS: CollectionChain[] = [
  "ethereum",
  "polygon",
  "bnb",
  "solana"
];

export function currencyOf(chain: CollectionChain): Currency | null {
  return CURRENCIES.find((item) => item.chain === chain)?.currency ?? null;
}

export type Example = {
  token: CollectionToken;
  /** The example asking price, or null where it is not listed. */
  price: number | null;
  currency: Currency | null;
};

/** A stable number from a token id, so an example keeps its price. */
function seed(id: string) {
  let hash = 7;
  for (const character of id)
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return hash;
}

function examplePrice(token: CollectionToken): number | null {
  const currency = currencyOf(token.chain);
  const value = seed(`${token.chain}:${token.tokenId}`);
  // Solana has no listings; about two in three of the others are listed.
  if (!currency || value % 3 === 0) return null;
  if (currency === "ETH") return 0.01 + (value % 40) / 100;
  if (currency === "POL") return 5 + (value % 195);
  return 0.02 + (value % 90) / 100;
}

/** How many Yunipals each chain brings to the examples. */
const PER_CHAIN = 12;

/**
 * A few of the rarest Yunipals on each chain, asked one chain at a time to
 * keep the indexer's load light, each with its example listing.
 */
export function useExamples() {
  return useQuery({
    queryKey: ["proposal-for-sale", "examples"],
    staleTime: 10 * 60_000,
    queryFn: async ({ signal }) => {
      const examples: Example[] = [];
      for (const chain of CHAINS) {
        const page = await fetchCollectionPage(
          { ...startFilters(), chains: [chain] },
          undefined,
          signal
        );
        for (const token of page.items.slice(0, PER_CHAIN)) {
          const price = examplePrice(token);
          examples.push({
            token,
            price,
            currency: price === null ? null : currencyOf(token.chain)
          });
        }
      }
      return examples;
    }
  });
}

/** "0.12 ETH", "45 POL". */
export function formatPrice(price: number, currency: Currency) {
  const digits = currency === "POL" ? 0 : 2;
  return `${price.toFixed(digits)} ${currency}`;
}
