import { useEffect, useState, type ReactNode } from "react";
import { RefreshCw, SlidersHorizontal, Tag, X } from "lucide-react";

import {
  FOCUS,
  PILL,
  PILL_OFF,
  PILL_ON,
  Popover
} from "@/components/collection-filters/parts";
import { TokenCard, TokenCardSkeleton } from "@/components/TokenCard";
import { ChainLogo } from "@/components/ui/ChainLogo";
import { Select, SelectItem } from "@/components/ui/select";
import { collectionChainDetails } from "@/data/chains";
import { collectionTokenKey } from "@/lib/collectionBrowser";
import type { CollectionChain } from "@/lib/collectionBrowserFilters";
import { cn } from "@/lib/utils";
import {
  CHAINS,
  CURRENCIES,
  formatPrice,
  useExamples,
  type Currency,
  type Example
} from "./examples";

export type OptionId = "one-tap" | "auto-scope" | "split";

type Sale = "all" | "listed" | "unlisted";
type Sort = "rarity" | "price-asc" | "price-desc";

/** What a shopper has chosen in the preview. */
type Shop = {
  chains: CollectionChain[];
  sale: Sale;
  currency: Currency | null;
  min: string;
  max: string;
  sort: Sort;
};

const START: Shop = {
  chains: [],
  sale: "all",
  currency: null,
  min: "",
  max: "",
  sort: "rarity"
};

const SORTS: { value: Sort; label: string; short: string }[] = [
  { value: "rarity", label: "Rarity: high to low", short: "Rarest" },
  { value: "price-asc", label: "Price: low to high", short: "Cheapest" },
  { value: "price-desc", label: "Price: high to low", short: "Priciest" }
];

const chainName = (chain: CollectionChain) =>
  collectionChainDetails[chain].label;

/** Listings only, and Solana with no listings left out of them. */
function listedOnly(shop: Shop): Shop {
  return { ...shop, sale: "listed" };
}

/** A price sort lists for-sale Yunipals in one currency, ETH to start. */
function sortBy(shop: Shop, sort: Sort): Shop {
  if (sort === "rarity") return { ...shop, sort };
  return { ...listedOnly(shop), sort, currency: shop.currency ?? "ETH" };
}

/** Whether Solana is in the chains picked, which it is when none are. */
function solanaPicked(shop: Shop) {
  return !shop.chains.length || shop.chains.includes("solana");
}

function rarityOf(example: Example) {
  const token = example.token as { rarityPointsCapped?: string | null };
  return Number(token.rarityPointsCapped ?? 0);
}

function matches(examples: Example[], shop: Shop) {
  const low = shop.min ? Number(shop.min) : -Infinity;
  const high = shop.max ? Number(shop.max) : Infinity;
  const found = examples.filter(
    (example) =>
      (!shop.chains.length || shop.chains.includes(example.token.chain)) &&
      (shop.sale === "listed"
        ? example.price !== null
        : shop.sale === "unlisted"
          ? example.price === null
          : true) &&
      (!shop.currency || example.currency === shop.currency) &&
      (!shop.currency ||
        (example.price !== null &&
          example.price >= low &&
          example.price <= high))
  );
  return found.sort((a, b) =>
    shop.sort === "rarity"
      ? rarityOf(b) - rarityOf(a)
      : ((a.price ?? 0) - (b.price ?? 0)) * (shop.sort === "price-asc" ? 1 : -1)
  );
}

/** The filters in use as chips, each with what removing it leaves. */
function chips(shop: Shop) {
  const list: { key: string; label: string; remove: Shop }[] = [];
  for (const chain of shop.chains)
    list.push({
      key: chain,
      label: chainName(chain),
      remove: { ...shop, chains: shop.chains.filter((item) => item !== chain) }
    });
  if (shop.sale !== "all")
    list.push({
      key: "sale",
      label: shop.sale === "listed" ? "For sale" : "Not listed",
      remove: {
        ...shop,
        sale: "all",
        currency: null,
        min: "",
        max: "",
        sort: "rarity"
      }
    });
  if (shop.currency)
    list.push({
      key: "price",
      label:
        shop.min || shop.max
          ? `${shop.min || "0"}–${shop.max || "any"} ${shop.currency}`
          : `Priced in ${shop.currency}`,
      // A price sort needs a currency: without one, back to rarity.
      remove: { ...shop, currency: null, min: "", max: "", sort: "rarity" }
    });
  return list;
}

/* Controls ------------------------------------------------------------- */

function Switch({
  on,
  onChange,
  title,
  hint
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  title: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={cn(
        "flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-line/40",
        FOCUS
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-extrabold text-ink">{title}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "relative h-6 w-11 shrink-0 rounded-full transition",
          on ? "bg-ink" : "bg-line"
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all",
            on ? "left-[22px]" : "left-0.5"
          )}
        />
      </span>
    </button>
  );
}

/** ETH, POL and BNB: picking one picks the chain it is priced on. */
function CurrencyChips({
  value,
  onPick,
  any
}: {
  value: Currency | null;
  onPick: (currency: Currency | null) => void;
  /** An "Any currency" chip first. */
  any?: boolean;
}) {
  return (
    <div role="group" aria-label="Price in" className="flex flex-wrap gap-1.5">
      {any && (
        <button
          type="button"
          aria-pressed={value === null}
          onClick={() => onPick(null)}
          className={cn(PILL, "h-8 px-3", value === null ? PILL_ON : PILL_OFF)}
        >
          Any
        </button>
      )}
      {CURRENCIES.map(({ currency, chain }) => (
        <button
          key={currency}
          type="button"
          aria-pressed={value === currency}
          title={`Listings on ${chainName(chain)}`}
          onClick={() => onPick(currency)}
          className={cn(
            PILL,
            "h-8 px-3",
            value === currency ? PILL_ON : PILL_OFF
          )}
        >
          <ChainLogo chainId={chain} className="h-3.5 w-3.5" />
          {currency}
        </button>
      ))}
    </div>
  );
}

/** Min and max in one currency, applied on Enter or when a field is left. */
function PriceRange({
  shop,
  setShop
}: {
  shop: Shop;
  setShop: (shop: Shop) => void;
}) {
  const [min, setMin] = useState(shop.min);
  const [max, setMax] = useState(shop.max);
  useEffect(() => setMin(shop.min), [shop.min]);
  useEffect(() => setMax(shop.max), [shop.max]);
  if (!shop.currency) return null;
  const apply = () => {
    let low = min.trim();
    let high = max.trim();
    if (low && high && Number(low) > Number(high)) [low, high] = [high, low];
    setShop({ ...listedOnly(shop), min: low, max: high });
  };
  const input =
    "w-full rounded-xl border border-line px-3 py-2 text-sm font-semibold text-ink outline-none placeholder:text-muted/60 focus:border-ink focus:ring-2 focus:ring-ink/15";
  return (
    <form
      aria-label="Price range"
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
      className="grid grid-cols-[1fr_auto_1fr] items-center gap-2"
    >
      {(
        [
          ["Minimum", min, setMin, "Min"],
          ["Maximum", max, setMax, "Max"]
        ] as const
      ).map(([label, value, set, placeholder], index) => (
        <label key={label} className={index ? "col-start-3" : undefined}>
          <span className="sr-only">
            {label} price in {shop.currency}
          </span>
          <input
            type="number"
            min={0}
            step="any"
            value={value}
            onChange={(event) => set(event.target.value)}
            onBlur={apply}
            placeholder={`${placeholder} ${shop.currency}`}
            className={input}
          />
        </label>
      ))}
      <span className="col-start-2 row-start-1 text-xs font-bold text-muted">
        to
      </span>
      <button type="submit" className="sr-only">
        Apply price range
      </button>
    </form>
  );
}

function SolanaNote({ shop }: { shop: Shop }) {
  if (shop.sale !== "listed" || !solanaPicked(shop)) return null;
  return (
    <p className="text-xs text-muted">
      Ethereum, Polygon and BNB Chain. Solana has no listings, so it is left out
      until you turn this off.
    </p>
  );
}

/* The three options' sale controls ------------------------------------- */

/** Option 1: one switch for every listing, then a currency for a price. */
function OneTapMenu({
  shop,
  setShop
}: {
  shop: Shop;
  setShop: (shop: Shop) => void;
}) {
  return (
    <div className="space-y-3">
      <Switch
        on={shop.sale === "listed"}
        onChange={(on) =>
          setShop(
            on
              ? listedOnly(shop)
              : {
                  ...shop,
                  sale: "all",
                  currency: null,
                  min: "",
                  max: "",
                  sort: "rarity"
                }
          )
        }
        title="Listed only"
        hint="Every Yunipal for sale, on every chain with listings"
      />
      <div className="px-2">
        <SolanaNote shop={shop} />
      </div>
      <div className="space-y-2 border-t border-line px-2 pt-3">
        <p className="text-xs font-bold text-ink">Price</p>
        <CurrencyChips
          any
          value={shop.currency}
          onPick={(currency) =>
            setShop(
              currency
                ? { ...listedOnly(shop), currency, min: "", max: "" }
                : { ...shop, currency: null, min: "", max: "" }
            )
          }
        />
        {shop.currency ? (
          <PriceRange shop={shop} setShop={setShop} />
        ) : (
          <p className="text-xs text-muted">
            Pick a currency to set a price range: each chain prices in its own
            coin.
          </p>
        )}
      </div>
    </div>
  );
}

/** Option 2: today's menu, usable at once, with a chain to price on. */
function AutoScopeMenu({
  shop,
  setShop
}: {
  shop: Shop;
  setShop: (shop: Shop) => void;
}) {
  return (
    <div className="space-y-3 px-2 py-1">
      <div>
        <label
          className="mb-1.5 block text-xs font-bold text-ink"
          htmlFor="for-sale-availability"
        >
          Sale availability
        </label>
        <Select
          id="for-sale-availability"
          value={shop.sale}
          onValueChange={(value) =>
            setShop(
              value === "all"
                ? {
                    ...shop,
                    sale: "all",
                    currency: null,
                    min: "",
                    max: "",
                    sort: "rarity"
                  }
                : { ...shop, sale: value as Sale }
            )
          }
          className="h-10 w-full rounded-full py-0"
        >
          <SelectItem value="all">All NFTs</SelectItem>
          <SelectItem value="listed">For sale</SelectItem>
          <SelectItem value="unlisted">Not listed</SelectItem>
        </Select>
      </div>
      <SolanaNote shop={shop} />
      <div className="space-y-2 border-t border-line pt-3">
        <p className="text-xs font-bold text-ink">Chain to price on</p>
        <div
          role="group"
          aria-label="Chain to price on"
          className="flex flex-wrap gap-1.5"
        >
          {CURRENCIES.map(({ currency, chain }) => (
            <button
              key={chain}
              type="button"
              aria-pressed={shop.currency === currency}
              onClick={() =>
                setShop({ ...listedOnly(shop), currency, min: "", max: "" })
              }
              className={cn(
                PILL,
                "h-8 px-3",
                shop.currency === currency ? PILL_ON : PILL_OFF
              )}
            >
              <ChainLogo chainId={chain} className="h-3.5 w-3.5" />
              {chainName(chain)}
            </button>
          ))}
        </div>
        {shop.currency ? (
          <PriceRange shop={shop} setShop={setShop} />
        ) : (
          <p className="text-xs text-muted">
            Choose a chain and its price fields appear here.
          </p>
        )}
      </div>
    </div>
  );
}

/** Option 3's Price menu, also the Price screen of the phone sheet. */
function PriceMenu({
  shop,
  setShop
}: {
  shop: Shop;
  setShop: (shop: Shop) => void;
}) {
  return (
    <div className="space-y-2 px-1 py-1">
      <p className="text-xs font-bold text-ink">Price in</p>
      <CurrencyChips
        value={shop.currency}
        onPick={(currency) =>
          setShop(
            currency && currency !== shop.currency
              ? { ...listedOnly(shop), currency, min: "", max: "" }
              : { ...shop, currency: null, min: "", max: "" }
          )
        }
      />
      {shop.currency ? (
        <PriceRange shop={shop} setShop={setShop} />
      ) : (
        <p className="text-xs text-muted">
          A currency shows its listings; then set a range.
        </p>
      )}
    </div>
  );
}

const saleLabel = (
  <>
    <Tag aria-hidden="true" size={14} />
    For sale
  </>
);

/** The collection's dark price tag, marked as an example listing. */
function ExampleTag({ price }: { price: string }) {
  return (
    <div
      title={`Example price, not a live listing: ${price}`}
      className="flex h-7 max-w-full items-center gap-1.5 rounded-l-full bg-ink pl-3 pr-3 text-xs font-extrabold tabular-nums text-white shadow-sm"
    >
      <span className="text-[9px] uppercase tracking-wider text-white/60 [@container_(max-width:249px)]:sr-only">
        Example
      </span>
      <span className="truncate">{price}</span>
    </div>
  );
}

/* The bar and the cards ------------------------------------------------- */

/** A trait button shown for context; the traits are not part of this idea. */
function ContextPill({ children }: { children: ReactNode }) {
  return (
    <span
      title="Trait filters work as on the collection page"
      className={cn(PILL, PILL_OFF, "cursor-default text-muted")}
    >
      {children}
    </span>
  );
}

export function Prototype({
  option,
  phone
}: {
  option: OptionId;
  phone: boolean;
}) {
  const [shop, setShop] = useState<Shop>(START);
  const examples = useExamples();
  useEffect(() => setShop(START), [option]);
  const shown = matches(examples.data ?? [], shop);
  const listed = shop.sale === "listed";

  const chainMenu = (
    <Popover label="Chain" active={shop.chains.length} width="w-[22rem]">
      {() => (
        <div
          role="group"
          aria-label="Chains"
          className="flex flex-wrap gap-1.5"
        >
          <button
            type="button"
            aria-pressed={!shop.chains.length}
            onClick={() => setShop({ ...shop, chains: [] })}
            className={cn(
              PILL,
              "h-8 px-3",
              shop.chains.length ? PILL_OFF : PILL_ON
            )}
          >
            All chains
          </button>
          {CHAINS.map((chain) => {
            const on = shop.chains.includes(chain);
            return (
              <button
                key={chain}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  setShop({
                    ...shop,
                    chains: on
                      ? shop.chains.filter((item) => item !== chain)
                      : [...shop.chains, chain]
                  })
                }
                className={cn(PILL, "h-8 px-3", on ? PILL_ON : PILL_OFF)}
              >
                <ChainLogo chainId={chain} className="h-3.5 w-3.5" />
                {chainName(chain)}
              </button>
            );
          })}
        </div>
      )}
    </Popover>
  );

  const saleControls =
    option === "split" ? (
      <>
        <button
          type="button"
          aria-pressed={listed}
          onClick={() =>
            setShop(
              listed
                ? {
                    ...shop,
                    sale: "all",
                    currency: null,
                    min: "",
                    max: "",
                    sort: "rarity"
                  }
                : listedOnly(shop)
            )
          }
          className={cn(PILL, listed ? PILL_ON : PILL_OFF)}
        >
          <Tag aria-hidden="true" size={14} />
          For sale
        </button>
        {!phone && (
          <Popover
            label={shop.currency ? `Price · ${shop.currency}` : "Price"}
            name="Price"
            active={shop.currency ? 1 : 0}
            badge={false}
            width="w-[20rem]"
          >
            {() => <PriceMenu shop={shop} setShop={setShop} />}
          </Popover>
        )}
      </>
    ) : (
      <Popover
        label={saleLabel}
        name="For sale"
        active={shop.sale !== "all" ? 1 : 0}
        badge={false}
        width="w-[21rem]"
      >
        {() =>
          option === "one-tap" ? (
            <OneTapMenu shop={shop} setShop={setShop} />
          ) : (
            <AutoScopeMenu shop={shop} setShop={setShop} />
          )
        }
      </Popover>
    );

  const sort = (
    <Select
      aria-label="Sort"
      value={shop.sort}
      display={
        phone
          ? SORTS.find((item) => item.value === shop.sort)?.short
          : undefined
      }
      onValueChange={(value) => setShop(sortBy(shop, value as Sort))}
      className="h-9 gap-1.5 rounded-full px-3 py-0 text-[13px] sm:gap-3 sm:px-4"
    >
      {SORTS.map((item) => (
        <SelectItem key={item.value} value={item.value}>
          {item.label}
        </SelectItem>
      ))}
    </Select>
  );

  const used = chips(shop);
  const grid =
    "grid grid-cols-2 gap-3 [@container_(min-width:600px)]:grid-cols-3 [@container_(min-width:820px)]:grid-cols-4";

  return (
    <div className="space-y-4 [container-type:inline-size]">
      <div
        className={cn(
          "flex items-center gap-2",
          phone ? "flex-nowrap" : "flex-wrap"
        )}
      >
        {phone ? (
          option === "split" ? (
            <Popover
              label={
                <>
                  <SlidersHorizontal aria-hidden="true" size={14} />
                  Filters
                </>
              }
              name="Filters"
              active={shop.currency ? 1 : 0}
              width="w-[19rem]"
            >
              {() => (
                <div>
                  <p className="mb-2 px-1 text-[11px] font-extrabold uppercase tracking-wider text-muted">
                    Price, in the Filters sheet
                  </p>
                  <PriceMenu shop={shop} setShop={setShop} />
                </div>
              )}
            </Popover>
          ) : (
            <ContextPill>
              <SlidersHorizontal aria-hidden="true" size={14} />
              Filters
            </ContextPill>
          )
        ) : (
          <>
            {["Type", "Color", "Horn", "Rarity", "Extras"].map((name) => (
              <ContextPill key={name}>{name}</ContextPill>
            ))}
            {chainMenu}
          </>
        )}
        {saleControls}
        <div className="ml-auto flex min-w-0 justify-end [&>button]:max-w-full">
          {sort}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p role="status" className="text-sm text-muted">
          <span className="font-extrabold tabular-nums text-ink">
            {examples.data ? shown.length : "–"}
          </span>{" "}
          example Yunipals
          {listed && " for sale"}
          <span className="ml-2 rounded-full bg-grape/10 px-2 py-0.5 text-[11px] font-extrabold text-grape">
            Example prices
          </span>
        </p>
        {used.map((chip) => (
          <button
            key={chip.key}
            type="button"
            aria-label={`Remove ${chip.label}`}
            onClick={() => setShop(chip.remove)}
            className={cn(
              "inline-flex h-7 items-center gap-1 rounded-full bg-ink px-2.5 text-xs font-bold text-white",
              FOCUS
            )}
          >
            {chip.label}
            <X aria-hidden="true" size={12} />
          </button>
        ))}
        {used.length > 0 && (
          <button
            type="button"
            onClick={() => setShop(START)}
            className={cn("text-xs font-bold text-muted underline", FOCUS)}
          >
            Clear all
          </button>
        )}
      </div>

      {examples.isError ? (
        <div className="rounded-2xl border border-line bg-white p-6 text-sm text-muted">
          The example Yunipals could not be loaded.{" "}
          <button
            type="button"
            onClick={() => void examples.refetch()}
            className={cn(
              "inline-flex items-center gap-1 font-bold text-ink underline",
              FOCUS
            )}
          >
            <RefreshCw aria-hidden="true" size={12} /> Try again
          </button>
        </div>
      ) : !examples.data ? (
        <div className={grid}>
          {Array.from({ length: 8 }, (_, index) => (
            <TokenCardSkeleton key={index} />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-white px-6 py-10 text-center">
          <p className="font-display text-lg text-ink">
            No example Yunipals match
          </p>
          <button
            type="button"
            onClick={() => setShop(START)}
            className={cn(PILL, PILL_ON, "mt-4")}
          >
            Clear all filters
          </button>
        </div>
      ) : (
        <div className={grid}>
          {shown.slice(0, phone ? 6 : 12).map((example, index) => (
            <TokenCard
              key={collectionTokenKey(example.token)}
              token={example.token}
              eager={index < 4}
              market={
                example.price !== null &&
                example.currency && (
                  <ExampleTag
                    price={formatPrice(example.price, example.currency)}
                  />
                )
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
