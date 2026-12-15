import { RefreshCw, Search } from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";

import { FilterBar } from "@/components/collection-filters/FilterBar";
import {
  startFilters,
  type FilterOffer,
  type FilterState
} from "@/components/collection-filters/model";
import { Select, SelectItem } from "@/components/ui/select";
import type { CollectionFilters } from "@/lib/collectionBrowserFilters";
import {
  collectorTraitLimit,
  normalizeCollectorRarityRange,
  normalizeCollectorSearch,
  type CollectorFilters,
  type CollectorSort
} from "@/lib/collector";
import { cn } from "@/lib/utils";
import {
  collectionDefinitions,
  type CollectionEdition
} from "@/lib/collectionEdition";
import {
  type CategoricalTraitFacet,
  type TraitFacets
} from "@/lib/yunipalsIndexer";

type CollectorControlsProps = {
  edition: Exclude<CollectionEdition, "tcg">;
  filters: CollectorFilters;
  facets?: TraitFacets;
  facetsError: boolean;
  nameSearch: boolean;
  rarityRange: boolean;
  onChange: (filters: CollectorFilters) => void;
  onRetryFacets: () => void;
};

const controlClass =
  "rounded-full border border-line bg-white px-4 py-2.5 text-sm font-bold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ethereum";

/**
 * A wallet's filters as the collection filter bar's. The collector server
 * filters Type, Color, capped rarity points and chains; all of a
 * collection's chains, or none, means every chain.
 */
function toBarFilters(
  filters: CollectorFilters,
  allChains: readonly string[]
): CollectionFilters {
  const traits: Record<string, string[]> = {};
  if (filters.types.length) traits.Type = [...filters.types];
  if (filters.colors.length) traits.Color = [...filters.colors];
  return {
    ...startFilters(),
    chains:
      filters.chains.length === allChains.length ? [] : [...filters.chains],
    traits,
    rarityMode: "capped",
    rarityMin: filters.rarityMin,
    rarityMax: filters.rarityMax,
    sort: filters.sort
  };
}

/** The bar's filters back as the wallet's, keeping its search and sort. */
function fromBarFilters(
  next: CollectionFilters,
  current: CollectorFilters,
  allChains: CollectorFilters["chains"]
): CollectorFilters {
  let range = { rarityMin: current.rarityMin, rarityMax: current.rarityMax };
  try {
    range = normalizeCollectorRarityRange(next.rarityMin, next.rarityMax);
  } catch {
    // The range inputs only take numbers; anything else keeps the last range.
  }
  const chains = next.chains.filter((chain) =>
    (allChains as readonly string[]).includes(chain)
  ) as CollectorFilters["chains"];
  return {
    ...current,
    chains: chains.length ? chains : allChains,
    types: [...(next.traits.Type ?? [])].sort(),
    colors: [...(next.traits.Color ?? [])].sort(),
    ...range
  };
}

export function CollectorControls({
  edition,
  filters,
  facets,
  facetsError,
  nameSearch,
  rarityRange,
  onChange,
  onRetryFacets
}: CollectorControlsProps) {
  const [search, setSearch] = useState(filters.search);
  const [searchError, setSearchError] = useState("");
  const id = useId();

  useEffect(() => {
    setSearch(filters.search);
    setSearchError("");
  }, [filters.search]);
  useEffect(() => {
    if (search === filters.search) return;
    const timer = window.setTimeout(() => {
      try {
        const normalized = normalizeCollectorSearch(search);
        if (normalized && !/^\d+$/.test(normalized) && !nameSearch)
          throw new Error("Enter a token ID to search this collection.");
        setSearchError("");
        if (normalized !== filters.search)
          onChange({ ...filters, search: normalized });
      } catch (error) {
        setSearchError(
          error instanceof Error ? error.message : "Check your search."
        );
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search, filters, nameSearch, onChange]);
  function submitSearch(event: FormEvent) {
    event.preventDefault();
    try {
      const normalized = normalizeCollectorSearch(search);
      if (normalized && !/^\d+$/.test(normalized) && !nameSearch)
        throw new Error("Enter a token ID to search this collection.");
      setSearchError("");
      onChange({ ...filters, search: normalized });
    } catch (error) {
      setSearchError(
        error instanceof Error ? error.message : "Check your search."
      );
    }
  }

  const allowedChains = collectionDefinitions[edition].chains;
  const offer: FilterOffer = {
    panes: [
      "Type",
      "Color",
      ...(rarityRange ? ["Rarity"] : []),
      ...(allowedChains.length > 1 ? ["Chain"] : [])
    ],
    rawRarity: false,
    traitLimit: collectorTraitLimit,
    // The collection's counts are not this wallet's.
    counts: false
  };
  const barState: FilterState = {
    filters: toBarFilters(filters, allowedChains),
    setFilters: (next) =>
      onChange(fromBarFilters(next, filters, allowedChains)),
    facets: facets?.items.filter(
      (item): item is CategoricalTraitFacet => item.kind === "categorical"
    ),
    chains: allowedChains,
    offer
  };

  return (
    <div className="mt-6 space-y-3">
      <form onSubmit={submitSearch}>
        <label htmlFor={`${id}-search`} className="sr-only">
          Search your collection
        </label>
        <div className="relative">
          <Search
            aria-hidden="true"
            size={17}
            className="pointer-events-none absolute left-4 top-3 text-muted"
          />
          <input
            id={`${id}-search`}
            type="search"
            value={search}
            maxLength={80}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={
              nameSearch ? "Token ID or name prefix…" : "Search token ID…"
            }
            aria-invalid={Boolean(searchError)}
            aria-describedby={searchError ? `${id}-search-error` : undefined}
            className={cn(controlClass, "w-full pl-11 font-medium")}
          />
        </div>
        {searchError && (
          <p
            id={`${id}-search-error`}
            role="status"
            className="mt-2 text-sm text-red-700"
          >
            {searchError}
          </p>
        )}
      </form>
      {facetsError && (
        <p role="alert" className="text-sm text-red-700">
          Trait filters could not be loaded.{" "}
          <button
            type="button"
            onClick={onRetryFacets}
            className="inline-flex items-center gap-1 font-bold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ethereum"
          >
            <RefreshCw aria-hidden="true" size={12} /> Try again
          </button>
        </p>
      )}
      <FilterBar
        state={barState}
        sort={
          <>
            <label className="sr-only" htmlFor={`${id}-sort`}>
              Sort collection
            </label>
            <Select
              id={`${id}-sort`}
              value={filters.sort}
              onValueChange={(value) =>
                onChange({ ...filters, sort: value as CollectorSort })
              }
              className="h-9 gap-1.5 rounded-full border border-line bg-white px-3 py-0 text-[13px] font-bold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ethereum sm:gap-3 sm:px-4"
            >
              <SelectItem value="rarity-capped-desc">
                Rarity: highest first
              </SelectItem>
              <SelectItem value="rarity-capped-asc">
                Rarity: lowest first
              </SelectItem>
            </Select>
          </>
        }
      />
    </div>
  );
}
