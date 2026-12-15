import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { CHAINS } from "@/components/collection-filters/model";
import {
  previewPageKey,
  scoped
} from "@/components/collection-filters/hooks/useFilterData";
import {
  fetchCollectionFacets,
  fetchCollectionPage
} from "@/lib/collectionBrowser";
import {
  collectionFiltersKey,
  effectiveCollectionChains,
  type CollectionFilters
} from "@/lib/collectionBrowserFilters";
import type { CategoricalTraitFacet } from "@/lib/yunipalsIndexer";

const STALE = 5 * 60_000;

/** Trait values and their counts for the chosen chains. */
export function useFacets(filters: CollectionFilters) {
  const chains = effectiveCollectionChains(filters).filter((chain) =>
    CHAINS.includes(chain)
  );
  const query = useQuery({
    queryKey: ["proposal-filters", "facets", chains.join(",")],
    queryFn: ({ signal }) => fetchCollectionFacets(chains, signal),
    staleTime: STALE,
    placeholderData: keepPreviousData
  });
  const facets = query.data?.items.filter(
    (facet): facet is CategoricalTraitFacet => facet.kind === "categorical"
  );
  return { facets, error: query.isError, retry: () => query.refetch() };
}

/** The first page of Yunipals that match, and how many match in all. */
export function useResults(selected: CollectionFilters) {
  const filters = scoped(selected);
  const query = useQuery({
    queryKey: previewPageKey(collectionFiltersKey(filters)),
    queryFn: ({ signal }) => fetchCollectionPage(filters, undefined, signal),
    staleTime: STALE,
    placeholderData: keepPreviousData
  });
  return {
    items: query.data?.items ?? [],
    total: query.data?.total,
    loading: query.isLoading,
    updating: query.isFetching && !query.isLoading,
    error: query.isError,
    retry: () => query.refetch()
  };
}
