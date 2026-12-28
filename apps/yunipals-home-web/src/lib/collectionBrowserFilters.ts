import * as evm from "@/lib/collectionFilters";
import { collectionAddress } from "@/lib/collectionAddress";
import { environment } from "@/environment";
import { indexedChains, isIndexedChain } from "@/lib/yunipalsIndexer";

export type CollectionChain = (typeof indexedChains)[number] | "solana";
export type CollectionSort = evm.CollectionSort;
export type CollectionFilters = Omit<evm.CollectionFilters, "chains"> & {
  chains: CollectionChain[];
  excludedChains: CollectionChain[];
  /** Original selection before explicitly narrowing to priced networks. */
  marketReturnChains?: CollectionChain[];
  sequenceMin?: string;
  sequenceMax?: string;
  originalOnly?: boolean;
};
export const collectionChains: readonly CollectionChain[] = [
  ...indexedChains,
  ...(environment.exomonEnabled ? ["solana" as const] : [])
];
export const isPriceSort = evm.isPriceSort;

/** Resolve exclusions before asking an API for pages, counts or facets. */
export function effectiveCollectionChains(filters: CollectionFilters) {
  return collectionChains.filter(
    (chain) =>
      (chain !== "solana" || environment.exomonEnabled) &&
      (!filters.chains.length || filters.chains.includes(chain)) &&
      !(filters.excludedChains ?? []).includes(chain)
  );
}

/** Marketplace and wallet clients retain their EVM-only types. */
export function toEvmCollectionFilters(
  filters: CollectionFilters
): evm.CollectionFilters {
  const chains = effectiveCollectionChains(filters).filter(isIndexedChain);
  return {
    ...filters,
    chains: chains.length === indexedChains.length ? [] : chains
  };
}

export function includesSolana(filters: CollectionFilters) {
  return effectiveCollectionChains(filters).includes("solana");
}

export function parseCollectionFilters(
  params: URLSearchParams
): CollectionFilters {
  const selected = collectionChains.filter((chain) =>
    params.getAll("chain").includes(chain)
  );
  const parsed = evm.parseCollectionFilters(params);
  const back = collectionChains.filter((chain) =>
    params.getAll("marketReturnChain").includes(chain)
  );
  return {
    ...parsed,
    chains: selected.length === collectionChains.length ? [] : selected,
    excludedChains: collectionChains.filter((chain) =>
      params.getAll("excludeChain").includes(chain)
    ),
    marketReturnChains:
      evm.hasMarketFilters(parsed) && back.length ? back : undefined
  };
}

export function serializeCollectionFilters(filters: CollectionFilters) {
  const params = evm.serializeCollectionFilters(
    toEvmCollectionFilters(filters)
  );
  params.delete("chain");
  // Canonical order keeps equivalent multi-chain selections in one query cache.
  for (const chain of collectionChains) {
    if (filters.chains.includes(chain)) params.append("chain", chain);
  }
  for (const chain of collectionChains) {
    if ((filters.excludedChains ?? []).includes(chain))
      params.append("excludeChain", chain);
  }
  for (const chain of filters.marketReturnChains ?? [])
    params.append("marketReturnChain", chain);
  if (filters.originalOnly) params.set("originalOnly", "true");
  else {
    if (filters.sequenceMin) params.set("sequenceMin", filters.sequenceMin);
    if (filters.sequenceMax) params.set("sequenceMax", filters.sequenceMax);
  }
  return params;
}

export function collectionFiltersKey(filters: CollectionFilters) {
  return serializeCollectionFilters(filters).toString();
}

export function cloneCollectionFilters(
  filters: CollectionFilters
): CollectionFilters {
  return {
    ...evm.cloneCollectionFilters(toEvmCollectionFilters(filters)),
    chains: [...filters.chains],
    excludedChains: [...(filters.excludedChains ?? [])],
    marketReturnChains: filters.marketReturnChains
      ? [...filters.marketReturnChains]
      : undefined
  };
}

export function clearCollectionFilters(
  filters: CollectionFilters
): CollectionFilters {
  return {
    ...evm.clearCollectionFilters(toEvmCollectionFilters(filters)),
    excludedChains: []
  };
}

export function clearMarketFilters(
  filters: CollectionFilters
): CollectionFilters {
  return {
    ...evm.clearMarketFilters(toEvmCollectionFilters(filters)),
    chains: filters.marketReturnChains ?? filters.chains,
    excludedChains: filters.marketReturnChains ? [] : filters.excludedChains,
    marketReturnChains: undefined
  };
}

/** A manual chain edit ends automatic restoration and invalidates prices.
 * Apply it at the control, including every intermediate edit in a draft.
 */
export function selectCollectionChains(
  filters: CollectionFilters,
  chains: CollectionChain[],
  excludedChains: CollectionChain[] = []
): CollectionFilters {
  const next = { ...filters, chains, excludedChains };
  if (
    sameChains(
      effectiveCollectionChains(filters),
      effectiveCollectionChains(next)
    )
  )
    return next;
  return {
    ...evm.clearMarketFilters(toEvmCollectionFilters(next)),
    chains,
    excludedChains,
    marketReturnChains: undefined,
    sale: includesSolana(next) ? "all" : filters.sale
  };
}

const sameChains = (a: readonly string[], b: readonly string[]) =>
  [...a].sort().join(",") === [...b].sort().join(",");

/** The chains shown, reading none picked as every chain in scope. */
function shownChains(
  filters: CollectionFilters,
  scope: readonly CollectionChain[]
) {
  return effectiveCollectionChains(
    filters.chains.length ? filters : { ...filters, chains: [...scope] }
  );
}

/**
 * Yunipals for sale, or not listed, at once. Solana has no listings, so it
 * leaves the view; clearing the sale filters brings back the chains shown
 * before. A price and its currency go, as they belong to one chain.
 */
export function showSale(
  filters: CollectionFilters,
  sale: "listed" | "unlisted",
  /** The collection's chains, which none picked means. */
  scope: readonly CollectionChain[]
): CollectionFilters {
  const back = filters.marketReturnChains ?? shownChains(filters, scope);
  const supported = back.filter(isIndexedChain);
  const chains = supported.length ? supported : scope.filter(isIndexedChain);
  return {
    ...evm.clearMarketFilters(toEvmCollectionFilters(filters)),
    sale,
    chains,
    excludedChains: [],
    marketReturnChains: sameChains(chains, back) ? undefined : back
  };
}

/**
 * Listings in one currency of one chain, which a price range and a price
 * sort need. Bounds go, as they were in another currency; a price sort
 * stays.
 */
export function showPricedIn(
  filters: CollectionFilters,
  chain: (typeof indexedChains)[number],
  currency: "native" | "weth",
  scope: readonly CollectionChain[]
): CollectionFilters {
  const shown = shownChains(filters, scope);
  if (
    filters.sale === "listed" &&
    filters.currency === currency &&
    shown.length === 1 &&
    shown[0] === chain
  )
    return filters;
  const back = filters.marketReturnChains ?? shown;
  return {
    ...filters,
    sale: "listed",
    currency,
    priceMin: "",
    priceMax: "",
    chains: [chain],
    excludedChains: [],
    marketReturnChains: sameChains([chain], back) ? undefined : back
  };
}

export function hasMarketFilters(filters: CollectionFilters) {
  return evm.hasMarketFilters(toEvmCollectionFilters(filters));
}

export function priceCurrencyForFilters(filters: CollectionFilters) {
  return evm.priceCurrencyForFilters(toEvmCollectionFilters(filters));
}

export function countCollectionFilters(filters: CollectionFilters) {
  return (
    evm.countCollectionFilters({
      ...toEvmCollectionFilters(filters),
      chains: []
    }) +
    (filters.chains.length || filters.excludedChains?.length ? 1 : 0) +
    (filters.originalOnly || filters.sequenceMin || filters.sequenceMax ? 1 : 0)
  );
}

/** Old Exomon links used rarityMin/Max for capped rarity. Preserve that meaning. */
export function exomonCollectionRedirect(search: string) {
  const params = new URLSearchParams(search);
  params.delete("chain");
  params.delete("excludeChain");
  params.delete("collection");
  params.append("chain", "solana");
  for (const bound of ["Min", "Max"]) {
    const value = params.get(`rarity${bound}`);
    if (value !== null) {
      params.set(`rarityCapped${bound}`, value);
      params.delete(`rarity${bound}`);
    }
  }
  return collectionAddress(params);
}
