import { useEffect, useId, useState, type FormEvent } from "react";
import { Check, Tag, X } from "lucide-react";

import { ChainLogo } from "@/components/ui/ChainLogo";
import {
  clearMarketFilters,
  effectiveCollectionChains,
  priceCurrencyForFilters,
  showPricedIn,
  showSale,
  toEvmCollectionFilters,
  type CollectionFilters,
  type CollectionSort
} from "@/lib/collectionBrowserFilters";
import { validateCatalogFilters } from "@/lib/marketplace/catalog";
import { catalogCurrencies } from "@/lib/marketplace/catalogCurrency";
import { cn } from "@/lib/utils";
import { isIndexedChain, type IndexedChain } from "@/lib/yunipalsIndexer";
import { chainLabel, scopeChains, type FilterState } from "./model";
import { FOCUS, PILL, PILL_OFF, PILL_ON, Popover } from "./parts";

/*
 * Sale and price filters, in two parts: For sale, one tap for every listing,
 * and Price, a currency of one chain and a range in it. Solana has no
 * listings, so either leaves it out of view until the sale filters are
 * cleared, which brings back the chains shown before.
 */

/** The filters with none picked read as every chain of the collection. */
function inScope(state: FilterState): CollectionFilters {
  const { filters } = state;
  return filters.chains.length
    ? filters
    : { ...filters, chains: [...scopeChains(state)] };
}

/** The one chain shown with listings to price, if there is one. */
function pricedChain(state: FilterState): IndexedChain | undefined {
  const shown = effectiveCollectionChains(inScope(state));
  return shown.length === 1 && isIndexedChain(shown[0]) ? shown[0] : undefined;
}

/** The currency prices are in, where one chain is shown: "WETH". */
function priceSymbol(state: FilterState) {
  const chain = pricedChain(state);
  if (!chain) return undefined;
  const key = priceCurrencyForFilters(inScope(state));
  return catalogCurrencies(chain).find((item) => item.key === key)?.symbol;
}

/** For sale: on, every listing at once; off, the chains shown before. */
export function ForSaleButton({ state }: { state: FilterState }) {
  const { filters, setFilters } = state;
  const on = filters.sale === "listed";
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() =>
        setFilters(
          on
            ? clearMarketFilters(filters)
            : showSale(filters, "listed", scopeChains(state))
        )
      }
      className={cn(PILL, "shrink-0", on ? PILL_ON : PILL_OFF)}
    >
      <Tag aria-hidden="true" size={14} />
      For sale
    </button>
  );
}

type Coin = { chain: IndexedChain; key: "native" | "weth"; symbol: string };

/** Every coin of the collection's chains with listings, chain by chain. */
function coinsOf(state: FilterState): Coin[] {
  return scopeChains(state)
    .filter(isIndexedChain)
    .flatMap((chain) =>
      catalogCurrencies(chain).map((currency) => ({
        chain,
        key: currency.key,
        symbol: currency.symbol
      }))
    );
}

/**
 * The coin chosen, where a currency of one chain is. A collection on one
 * chain, such as OG Base, has none picked: it is that chain.
 */
function chosenCoin(state: FilterState) {
  const chain = pricedChain(state);
  return chain && state.filters.currency !== "all"
    ? `${chain}:${state.filters.currency}`
    : undefined;
}

const COIN_TONE: Record<IndexedChain, string> = {
  ethereum: "bg-ethereum/10 text-ethereum",
  base: "bg-basechain/10 text-basechain",
  polygon: "bg-polygon/10 text-polygon",
  bnb: "bg-bnbchain/10 text-bnbchain"
};

/** A coin's mark: its chain's logo, or ether's with a W for wrapped ether. */
function CoinMark({ coin }: { coin: Coin }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative grid h-7 w-7 shrink-0 place-items-center rounded-full",
        COIN_TONE[coin.chain]
      )}
    >
      <ChainLogo
        chainId={coin.key === "weth" ? "ethereum" : coin.chain}
        className="h-3.5 w-3.5"
      />
      {coin.key === "weth" && (
        <span className="absolute -bottom-0.5 -right-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-ink text-[8px] font-black text-white ring-2 ring-white">
          W
        </span>
      )}
    </span>
  );
}

const coinName = (coin: Coin) => `${coin.symbol} on ${chainLabel(coin.chain)}`;

/**
 * Every coin as a row to choose, its chain under it. The row chosen opens
 * its price range in place.
 */
function CoinList({ state, draft }: { state: FilterState; draft: boolean }) {
  const { filters, setFilters } = state;
  const chosen = chosenCoin(state);
  return (
    <ul role="radiogroup" aria-label="Price in">
      {coinsOf(state).map((coin) => {
        const on = chosen === `${coin.chain}:${coin.key}`;
        return (
          <li key={`${coin.chain}:${coin.key}`}>
            <button
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={coinName(coin)}
              onClick={() =>
                setFilters(
                  showPricedIn(
                    filters,
                    coin.chain,
                    coin.key,
                    scopeChains(state)
                  )
                )
              }
              className={cn(
                "flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-line/40",
                FOCUS,
                on && "bg-lavender/40 hover:bg-lavender/40"
              )}
            >
              <CoinMark coin={coin} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-extrabold text-ink">
                  {coin.symbol}
                </span>
                <span className="block text-xs text-muted">
                  on {chainLabel(coin.chain)}
                </span>
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "grid h-5 w-5 shrink-0 place-items-center rounded-full border-2",
                  on ? "border-ink bg-ink text-white" : "border-line"
                )}
              >
                {on && <Check size={12} strokeWidth={3} />}
              </span>
            </button>
            {on && (
              <div className="px-2 pb-3 pt-1">
                <PriceRange state={state} draft={draft} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function priceRangeError(filters: CollectionFilters) {
  try {
    validateCatalogFilters(toEvmCollectionFilters(filters));
    return "";
  } catch (cause) {
    return cause instanceof Error ? cause.message : "Check the price range.";
  }
}

/** Keep edits local to the popover. In the sheet the draft owns even
 * invalid bounds, so Show cannot submit a previous price or lose an error
 * when the collector switches panes.
 */
function PriceRange({
  state,
  draft = false
}: {
  state: FilterState;
  draft?: boolean;
}) {
  const { filters, setFilters } = state;
  const id = useId();
  const [range, setRange] = useState({
    priceMin: filters.priceMin,
    priceMax: filters.priceMax
  });
  const [submitError, setSubmitError] = useState("");
  const symbol = priceSymbol(state);
  useEffect(() => {
    if (draft) return;
    setRange({ priceMin: filters.priceMin, priceMax: filters.priceMax });
    setSubmitError("");
  }, [draft, filters.priceMin, filters.priceMax]);
  if (!symbol) return null;
  const error = draft ? priceRangeError(inScope(state)) : submitError;

  function apply(event: FormEvent) {
    event.preventDefault();
    if (draft) return;
    const next = {
      ...filters,
      priceMin: range.priceMin.trim(),
      priceMax: range.priceMax.trim(),
      sale: "listed" as const
    };
    const message = priceRangeError(inScope({ ...state, filters: next }));
    setSubmitError(message);
    if (!message) setFilters(next);
  }

  const input =
    "w-full rounded-xl border border-line bg-white py-2 pl-3 pr-12 text-sm font-semibold text-ink outline-none placeholder:text-muted/60 focus:border-ink focus:ring-2 focus:ring-ink/15";
  const field = (end: "Minimum" | "Maximum", key: "priceMin" | "priceMax") => (
    <label className="relative min-w-0">
      <span className="sr-only">{end} listing price</span>
      <input
        type="text"
        inputMode="decimal"
        maxLength={80}
        value={draft ? filters[key] : range[key]}
        onChange={(event) => {
          const value = event.target.value;
          if (draft)
            setFilters({ ...filters, sale: "listed", [key]: value.trim() });
          else {
            setRange({ ...range, [key]: value });
            setSubmitError("");
          }
        }}
        placeholder={end === "Minimum" ? "Min" : "Max"}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className={input}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-muted"
      >
        {symbol}
      </span>
    </label>
  );
  return (
    <form onSubmit={apply} className="space-y-2">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        {field("Minimum", "priceMin")}
        <span className="text-xs font-bold text-muted">to</span>
        {field("Maximum", "priceMax")}
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
      {draft ? (
        <button type="submit" className="sr-only">
          Show listings
        </button>
      ) : (
        <button
          type="submit"
          className={cn(
            "w-full rounded-full bg-ink px-4 py-2.5 text-sm font-bold text-white hover:opacity-90",
            FOCUS
          )}
        >
          Show listings
        </button>
      )}
    </form>
  );
}

/**
 * The Price menu: a coin, its range, and the Yunipals not for sale.
 * `draft` is the explorer's, applied with its Show button.
 */
export function PriceFilters({
  state,
  draft = false
}: {
  state: FilterState;
  draft?: boolean;
}) {
  const { filters, setFilters } = state;
  const unlisted = filters.sale === "unlisted";
  return (
    <div>
      <p className="px-2 pb-1 pt-1 text-[11px] font-extrabold uppercase tracking-wider text-muted">
        Price in
      </p>
      <CoinList state={state} draft={draft} />
      <div className="mt-1 border-t border-line pt-1">
        <button
          type="button"
          role="switch"
          aria-checked={unlisted}
          onClick={() =>
            setFilters(
              unlisted
                ? clearMarketFilters(filters)
                : showSale(filters, "unlisted", scopeChains(state))
            )
          }
          className={cn(
            "flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-line/40",
            FOCUS
          )}
        >
          <span className="min-w-0 flex-1 text-sm font-bold text-ink">
            Not listed only
          </span>
          <span
            aria-hidden="true"
            className={cn(
              "relative h-5 w-9 shrink-0 rounded-full transition",
              unlisted ? "bg-ink" : "bg-line"
            )}
          >
            <span
              className={cn(
                "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all",
                unlisted ? "left-[18px]" : "left-0.5"
              )}
            />
          </span>
        </button>
      </div>
    </div>
  );
}

/**
 * "Price", with the currency in use: "Price · WETH". The range is on the
 * sale filter's chip, which keeps the bar to one line.
 */
function priceLabel(state: FilterState) {
  const { filters } = state;
  const symbol = filters.currency !== "all" ? priceSymbol(state) : undefined;
  return symbol ? `Price · ${symbol}` : "Price";
}

/** The bar's Price button and menu. */
export function PriceMenu({ state }: { state: FilterState }) {
  const { filters } = state;
  const active =
    filters.currency !== "all" ||
    Boolean(filters.priceMin || filters.priceMax) ||
    filters.sale === "unlisted";
  return (
    <Popover
      label={
        filters.sale === "unlisted" ? "Price · Not listed" : priceLabel(state)
      }
      name="Price"
      active={active ? 1 : 0}
      badge={false}
      width="w-[22rem]"
      panelClassName="p-2"
    >
      {() => <PriceFilters state={state} />}
    </Popover>
  );
}

/**
 * Asked when a price sort comes without one currency: prices compare in one
 * currency of one chain, and none is chosen for the collector.
 */
export function PriceSortQuestion({
  state,
  sort,
  onDone
}: {
  state: FilterState;
  sort: CollectionSort;
  onDone: () => void;
}) {
  return (
    <section
      aria-label="Sort by price"
      className="mb-4 rounded-2xl border border-line bg-white p-4"
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-ink">
            Sort by price in which currency?
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            Prices compare in one currency of one chain.
          </p>
        </div>
        <button
          type="button"
          aria-label="Cancel price sort"
          onClick={onDone}
          className={cn(
            "grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted hover:bg-line/50 hover:text-ink",
            FOCUS
          )}
        >
          <X aria-hidden="true" size={16} />
        </button>
      </div>
      <div
        role="group"
        aria-label="Sort by price in"
        className="flex flex-wrap gap-2"
      >
        {coinsOf(state).map((coin) => (
          <button
            key={`${coin.chain}:${coin.key}`}
            type="button"
            aria-label={coinName(coin)}
            onClick={() => {
              state.setFilters({
                ...showPricedIn(
                  state.filters,
                  coin.chain,
                  coin.key,
                  scopeChains(state)
                ),
                sort
              });
              onDone();
            }}
            className={cn(PILL, PILL_OFF, "h-11 gap-2 pl-1.5 pr-4")}
          >
            <CoinMark coin={coin} />
            <span className="text-left leading-tight">
              <span className="block">{coin.symbol}</span>
              <span className="block text-[10px] font-semibold text-muted">
                {chainLabel(coin.chain)}
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Whether a price sort can apply as it is: one chain with listings shown. */
export function canSortByPrice(state: FilterState) {
  return Boolean(pricedChain(state));
}
