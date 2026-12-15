import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Tag, X } from "lucide-react";

import { CollectionPackCard } from "@/components/CollectionPackCard";
import { TokenCard, TokenCardSkeleton } from "@/components/TokenCard";
import { Select, SelectItem } from "@/components/ui/select";
import {
  CLASH,
  count,
  FOCUS,
  PILL,
  PILL_OFF,
  PILL_ON
} from "@/components/collection-filters/parts";
import {
  resetFilters,
  type FilterState
} from "@/components/collection-filters/model";
import {
  sequenceLabel,
  tcgStartFilters,
  tcgTraitFiltered
} from "@/components/collection-filters/profiles";
import { clashes, clashSentences } from "@/components/collection-filters/rules";
import { useBoosterCollectionCards } from "@/hooks/useBoosterCollectionCards";
import {
  collectionGridIdentity,
  packGridFilters
} from "@/lib/boosterCollectionGrid";
import { collectionTokenKey } from "@/lib/collectionBrowser";
import type {
  CollectionFilters,
  CollectionSort
} from "@/lib/collectionBrowserFilters";
import { formatInteger } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useResults } from "./usePreviewData";

/*
 * The proposal's own preview around the shared filter bar: a few live
 * cards, their count, a sort and the sale switch where it would sit. The
 * collection page passes its own grid, count, sort and sale filters.
 */

const reset = () => tcgStartFilters();

/** Cards shown in each preview. */
const SHOWN = 8;
/** Pages of 24 looked through for TCG matches before asking to look further. */
const SCAN_PAGES = 6;

const SORTS: { value: CollectionSort; label: string }[] = [
  { value: "rarity-capped-desc", label: "Rarest first" },
  { value: "rarity-capped-asc", label: "Most common first" },
  { value: "token-id-asc", label: "Oldest first" },
  { value: "token-id-desc", label: "Newest first" }
];

/* Sort ------------------------------------------------------------------- */

export function SortSelect({
  state,
  className
}: {
  state: FilterState;
  className?: string;
}) {
  return (
    <Select
      aria-label="Sort"
      value={state.filters.sort}
      onValueChange={(value) =>
        state.setFilters({
          ...state.filters,
          sort: value as CollectionFilters["sort"]
        })
      }
      className={cn(PILL, PILL_OFF, className)}
    >
      {SORTS.map((option) => (
        <SelectItem key={option.value} value={option.value}>
          {option.label}
        </SelectItem>
      ))}
    </Select>
  );
}

/* Sale ---------------------------------------------------------------------- */

/**
 * For sale only. The marketplace is not connected in this preview, so the
 * switch is shown where it would sit but does nothing.
 */
export function ForSaleSwitch({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        PILL,
        PILL_OFF,
        "cursor-not-allowed border-dashed text-muted",
        className
      )}
      title="Connects to the marketplace on the live site"
    >
      <Tag aria-hidden="true" size={14} />
      For sale
      <span className="sr-only">(not connected in this preview)</span>
    </span>
  );
}

/* Results ------------------------------------------------------------------ */

/** "566,691 Yunipals", updating as the filters change. */
export function ResultCount({
  filters,
  className
}: {
  filters: CollectionFilters;
  className?: string;
}) {
  const { total, updating } = useResults(filters);
  return (
    <p
      role="status"
      className={cn(
        "text-sm text-muted transition-opacity",
        updating && "opacity-50",
        className
      )}
    >
      <span className="font-extrabold tabular-nums text-ink">
        {count(total)}
      </span>{" "}
      {total === 1 ? "Yunipal" : "Yunipals"}
    </p>
  );
}

/** The first eight Yunipals that match: real cards from the live collection. */
export function Results({ state }: { state: FilterState }) {
  const { items, total, loading, updating, error, retry } = useResults(
    state.filters
  );
  const grid =
    "grid grid-cols-2 gap-3 [@container_(min-width:600px)]:grid-cols-3 [@container_(min-width:820px)]:grid-cols-4";
  return (
    <div className="[container-type:inline-size]">
      {error ? (
        <div className="rounded-2xl border border-line bg-white p-6 text-sm text-muted">
          These Yunipals could not be loaded.{" "}
          <button
            type="button"
            onClick={() => void retry()}
            className={cn(
              "inline-flex items-center gap-1 font-bold text-ink underline",
              FOCUS
            )}
          >
            <RefreshCw aria-hidden="true" size={12} /> Try again
          </button>
        </div>
      ) : loading ? (
        <div className={grid}>
          {Array.from({ length: SHOWN }, (_, index) => (
            <TokenCardSkeleton key={index} />
          ))}
        </div>
      ) : total === 0 ? (
        <NoMatches state={state} />
      ) : (
        <div
          className={cn(grid, "transition-opacity", updating && "opacity-50")}
        >
          {items.slice(0, SHOWN).map((token, index) => (
            <TokenCard
              key={collectionTokenKey(token)}
              token={token}
              eager={index < 4}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Nothing matches. When the rules know why, say which choices clash and
 * offer to remove either; otherwise offer to clear.
 */
function NoMatches({ state }: { state: FilterState }) {
  const found = clashes(state.filters);
  const sentences = clashSentences(found);
  // Each chip that clashes, once, to remove.
  const removable = found
    .map((clash) => clash.chip)
    .filter(
      (chip, index, all) =>
        all.findIndex((other) => other.key === chip.key) === index
    )
    .slice(0, 3);
  return (
    <div className="rounded-2xl border border-dashed border-line bg-white px-6 py-10 text-center">
      <p className="font-display text-lg text-ink">No Yunipals match</p>
      {sentences.length > 0 ? (
        <>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            {sentences.join(". ")}. No Yunipal has these together: remove one to
            see more.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {removable.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => state.setFilters(chip.remove(state.filters))}
                className={cn(PILL, CLASH)}
              >
                <X aria-hidden="true" size={13} />
                Remove {chip.label}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted">
            Remove a filter to see more.
          </p>
          <button
            type="button"
            onClick={() => state.setFilters(resetFilters(state.filters))}
            className={cn(PILL, PILL_ON, "mt-4")}
          >
            Clear all filters
          </button>
        </>
      )}
    </div>
  );
}

/**
 * The first cards that match, from the live TCG collection. The indexer
 * filters only the sequence, so trait matches are looked for among the
 * cards loaded, a few pages at a time.
 */
export function TcgResults({ state }: { state: FilterState }) {
  const { filters } = state;
  const pack = useMemo(() => packGridFilters(filters), [filters]);
  const { query, enabled, items } = useBoosterCollectionCards(pack);
  const pages = query.data?.pages ?? [];
  const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
  const total = pages[0]?.total;
  const traitFiltered = tcgTraitFiltered(filters);
  const [scanLimit, setScanLimit] = useState(SCAN_PAGES);
  const scanKey = JSON.stringify(pack);
  useEffect(() => setScanLimit(SCAN_PAGES), [scanKey]);

  // Look through a few more pages while too few loaded cards match.
  const wantMore =
    items.length < SHOWN &&
    query.hasNextPage &&
    !query.isFetchingNextPage &&
    !query.isError &&
    pages.length < scanLimit;
  const { fetchNextPage } = query;
  useEffect(() => {
    if (wantMore) void fetchNextPage();
  }, [wantMore, fetchNextPage]);

  const grid =
    "grid grid-cols-2 gap-3 [@container_(min-width:600px)]:grid-cols-3 [@container_(min-width:820px)]:grid-cols-4";
  const scanning = query.isFetchingNextPage || wantMore;
  const clear = (
    <button
      type="button"
      onClick={() => state.setFilters(reset())}
      className={cn(PILL, PILL_ON, "mt-4")}
    >
      Clear all filters
    </button>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p role="status" className="text-sm text-muted">
          {total === undefined ? (
            "Counting cards…"
          ) : traitFiltered ? (
            <>
              <span className="font-extrabold tabular-nums text-ink">
                {formatInteger(items.length)}
              </span>{" "}
              matching in the {formatInteger(loaded)} cards looked through
            </>
          ) : (
            <>
              <span className="font-extrabold tabular-nums text-ink">
                {formatInteger(Number(total))}
              </span>{" "}
              TCG cards
              {sequenceLabel(filters) && " in the collection"}
            </>
          )}
        </p>
      </div>
      <div className="[container-type:inline-size]">
        {!enabled ? (
          <p className="rounded-2xl border border-line bg-white p-6 text-sm text-muted">
            TCG cards are not available in this deployment.
          </p>
        ) : query.isError && !items.length ? (
          <div className="rounded-2xl border border-line bg-white p-6 text-sm text-muted">
            These cards could not be loaded.{" "}
            <button
              type="button"
              onClick={() => void query.refetch()}
              className={cn(
                "inline-flex items-center gap-1 font-bold text-ink underline",
                FOCUS
              )}
            >
              <RefreshCw aria-hidden="true" size={12} /> Try again
            </button>
          </div>
        ) : query.isLoading || (!items.length && scanning) ? (
          <div className={grid}>
            {Array.from({ length: SHOWN }, (_, index) => (
              <TokenCardSkeleton key={index} />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-white px-6 py-10 text-center">
            <p className="font-display text-lg text-ink">No cards match</p>
            <p className="mt-1 text-sm text-muted">
              {query.hasNextPage
                ? `None of the ${formatInteger(loaded)} cards looked through match.`
                : "Remove a filter to see more."}
            </p>
            {query.hasNextPage && (
              <button
                type="button"
                onClick={() => setScanLimit((limit) => limit + SCAN_PAGES)}
                className={cn(PILL, PILL_OFF, "mr-2 mt-4")}
              >
                Look through more cards
              </button>
            )}
            {clear}
          </div>
        ) : (
          <div className={grid}>
            {items.slice(0, SHOWN).map((monster, index) => (
              <CollectionPackCard
                key={collectionGridIdentity({ kind: "pack", monster })}
                monster={monster}
                eager={index < 4}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
