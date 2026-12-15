import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import {
  fetchMarketTotal,
  marketCatalogConfigured
} from "@/hooks/marketplace/useMarketCatalog";
import {
  fetchCollectionPage,
  type CollectionPage
} from "@/lib/collectionBrowser";
import {
  collectionFiltersKey,
  type CollectionChain,
  hasMarketFilters,
  includesSolana,
  toEvmCollectionFilters,
  type CollectionFilters
} from "@/lib/collectionBrowserFilters";
import { collectionFiltersToTokenQuery } from "@/lib/collectionFilters";
import { fetchTokens } from "@/lib/yunipalsIndexer";
import { CHAINS } from "../model";

const STALE = 5 * 60_000;

/** How long the filters must stay still before they are counted. */
const COUNT_DELAY = 400;

/** A page the proposal preview loaded, whose total counts its filters. */
export const previewPageKey = (key: string) => [
  "proposal-filters",
  "page",
  key
];
const countKey = (key: string) => ["proposal-filters", "count", key];

/**
 * No chain picked means every chain of the collection, as on the main
 * page; the indexer would otherwise count every edition.
 */
export function scoped(
  filters: CollectionFilters,
  chains: readonly CollectionChain[] = CHAINS
): CollectionFilters {
  if (filters.chains.length) return filters;
  const excluded = filters.excludedChains ?? [];
  return {
    ...filters,
    chains: chains.filter((chain) => !excluded.includes(chain)),
    excludedChains: []
  };
}

/**
 * Whether filters can be counted before they are shown: sale and price
 * filters are counted by the marketplace, which has no Solana listings.
 */
export function canCountMatches(
  filters: CollectionFilters,
  /** The collection's chains, which no chain picked stands for. */
  chains?: readonly CollectionChain[]
) {
  return (
    !hasMarketFilters(filters) ||
    (marketCatalogConfigured && !includesSolana(scoped(filters, chains)))
  );
}

/**
 * How many Yunipals match, asking for one token rather than a page, or
 * the marketplace when sale or price filters are on.
 */
async function fetchMatchCount(
  filters: CollectionFilters,
  signal: AbortSignal
) {
  if (hasMarketFilters(filters))
    return fetchMarketTotal(toEvmCollectionFilters(filters), signal);
  if (includesSolana(filters))
    return (await fetchCollectionPage(filters, undefined, signal)).total;
  const page = await fetchTokens(
    {
      ...collectionFiltersToTokenQuery(toEvmCollectionFilters(filters)),
      limit: 1,
      burned: false
    },
    signal
  );
  return page.total;
}

/**
 * How many Yunipals match filters that may change quickly, as in a draft.
 * Nothing is asked until the filters have been still for a moment, a count
 * for filters that changed again is cancelled, and a count already known,
 * from an earlier count or a loaded page, is used at once. `total` is
 * undefined while the current filters are being counted.
 */
export function useMatchCount(
  selected: CollectionFilters,
  {
    enabled = true,
    chains
  }: {
    enabled?: boolean;
    /** The collection's chains; the proposal's by default. */
    chains?: readonly CollectionChain[];
  } = {}
) {
  const client = useQueryClient();
  const filters = scoped(selected, chains);
  const key = collectionFiltersKey(filters);
  const [settled, setSettled] = useState({ key, filters });

  useEffect(() => {
    if (key === settled.key) return;
    const timer = setTimeout(() => setSettled({ key, filters }), COUNT_DELAY);
    return () => clearTimeout(timer);
    // `key` describes `filters` fully; a new filters object with the same
    // key must not restart the wait.
  }, [key, settled.key]);

  const known =
    client.getQueryData<number>(countKey(key)) ??
    client.getQueryData<CollectionPage>(previewPageKey(key))?.total;
  const query = useQuery({
    queryKey: countKey(settled.key),
    queryFn: ({ signal }) => fetchMatchCount(settled.filters, signal),
    initialData: () =>
      client.getQueryData<CollectionPage>(previewPageKey(settled.key))?.total,
    staleTime: STALE,
    enabled: enabled && known === undefined
  });

  const total =
    known ?? (settled.key === key && !query.isError ? query.data : undefined);
  return {
    total,
    error: settled.key === key && query.isError,
    retry: () => query.refetch()
  };
}
