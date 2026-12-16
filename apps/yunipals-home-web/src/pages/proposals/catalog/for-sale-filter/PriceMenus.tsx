import { useState, type ReactNode } from "react";
import { ArrowLeft, Check, ChevronDown, ChevronRight, Tag } from "lucide-react";

import {
  FOCUS,
  PILL,
  PILL_OFF,
  PILL_ON
} from "@/components/collection-filters/parts";
import { ChainLogo } from "@/components/ui/ChainLogo";
import { Select, SelectItem } from "@/components/ui/select";
import { catalogCurrencies } from "@/lib/marketplace/catalogCurrency";
import { cn } from "@/lib/utils";

/*
 * Five designs for the Price menu, side by side. Each is a working mock with
 * its own state: nothing here asks the marketplace. The currencies are the
 * site's own, by chain, as the marketplace prices them.
 */

type Chain = "ethereum" | "polygon" | "bnb";
type Key = "native" | "weth";

const CHAINS: { chain: Chain; name: string; short: string }[] = [
  { chain: "ethereum", name: "Ethereum", short: "Ethereum" },
  { chain: "polygon", name: "Polygon", short: "Polygon" },
  { chain: "bnb", name: "BNB Chain", short: "BNB" }
];

const currencies = (chain: Chain) =>
  catalogCurrencies(chain).map((item) => ({
    key: item.key as Key,
    symbol: item.symbol
  }));

const COINS = CHAINS.flatMap(({ chain, name }) =>
  currencies(chain).map((currency) => ({ chain, name, ...currency }))
);

const symbolOf = (chain: Chain, key: Key) =>
  currencies(chain).find((item) => item.key === key)?.symbol ?? "";

const nameOf = (chain: Chain) =>
  CHAINS.find((item) => item.chain === chain)?.name ?? chain;

/** What a design has chosen, and the filter it would apply. */
type Price = {
  chain: Chain | null;
  currency: Key | null;
  min: string;
  max: string;
  unlisted: boolean;
};

const START: Price = {
  chain: null,
  currency: null,
  min: "",
  max: "",
  unlisted: false
};

type PriceApi = ReturnType<typeof usePrice>;

function usePrice() {
  const [price, setPrice] = useState<Price>(START);
  return {
    price,
    pick: (chain: Chain, currency: Key) =>
      setPrice({ chain, currency, min: "", max: "", unlisted: false }),
    range: (min: string, max: string) => setPrice((p) => ({ ...p, min, max })),
    unlisted: (on: boolean) =>
      setPrice(on ? { ...START, unlisted: true } : START),
    reset: () => setPrice(START)
  };
}

function applied(price: Price) {
  if (price.unlisted) return "Not listed";
  if (!price.chain || !price.currency) return "Any price";
  const symbol = symbolOf(price.chain, price.currency);
  const range =
    price.min || price.max
      ? `${price.min || "0"}–${price.max || "Any"} ${symbol}`
      : symbol;
  return `For sale · ${range} on ${nameOf(price.chain)}`;
}

/* Shared bits ------------------------------------------------------------- */

/** A coin mark: the chain's logo, with a W for its wrapped ether. */
function Coin({
  chain,
  currency,
  size = "md"
}: {
  chain: Chain;
  currency: Key;
  size?: "md" | "lg";
}) {
  const tone =
    chain === "ethereum"
      ? "bg-[#ecf0ff] text-[#627eea]"
      : chain === "polygon"
        ? "bg-[#f3ecff] text-[#8247e5]"
        : "bg-[#fff6db] text-[#d9a400]";
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative grid shrink-0 place-items-center rounded-full",
        tone,
        size === "lg" ? "h-10 w-10" : "h-7 w-7"
      )}
    >
      <ChainLogo
        chainId={currency === "weth" ? "ethereum" : chain}
        className={size === "lg" ? "h-5 w-5" : "h-3.5 w-3.5"}
      />
      {currency === "weth" && (
        <span className="absolute -bottom-0.5 -right-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-ink text-[8px] font-black text-white ring-2 ring-white">
          W
        </span>
      )}
    </span>
  );
}

/** Min and max, the currency written inside each field. */
function RangeFields({
  price,
  onRange,
  symbol
}: {
  price: Price;
  onRange: (min: string, max: string) => void;
  symbol: string;
}) {
  const field =
    "w-full rounded-xl border border-line bg-white py-2 pl-3 pr-12 text-sm font-semibold text-ink outline-none placeholder:text-muted/60 focus:border-ink focus:ring-2 focus:ring-ink/15";
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
      {(["min", "max"] as const).map((end, index) => (
        <label
          key={end}
          className={cn("relative min-w-0", index && "col-start-3")}
        >
          <span className="sr-only">
            {end === "min" ? "Minimum" : "Maximum"} price in {symbol}
          </span>
          <input
            type="text"
            inputMode="decimal"
            value={price[end]}
            placeholder={end === "min" ? "Min" : "Max"}
            onChange={(event) =>
              end === "min"
                ? onRange(event.target.value, price.max)
                : onRange(price.min, event.target.value)
            }
            className={field}
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-muted">
            {symbol}
          </span>
        </label>
      ))}
      <span className="col-start-2 row-start-1 text-xs font-bold text-muted">
        to
      </span>
    </div>
  );
}

function ApplyButton() {
  return (
    <button
      type="button"
      className={cn(
        "w-full rounded-full bg-ink px-4 py-2.5 text-sm font-bold text-white hover:opacity-90",
        FOCUS
      )}
    >
      Show listings
    </button>
  );
}

/** Two or three choices in a sliding track. */
function Segmented<T extends string>({
  label,
  value,
  options,
  onChange
}: {
  label: string;
  value: T | null;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="grid auto-cols-fr grid-flow-col gap-1 rounded-full bg-line/50 p-1"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-full px-2 py-1.5 text-xs font-bold transition",
            FOCUS,
            value === option.value
              ? "bg-white text-ink shadow-sm"
              : "text-muted hover:text-ink"
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative h-5 w-9 shrink-0 rounded-full transition",
        on ? "bg-ink" : "bg-line"
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all",
          on ? "left-[18px]" : "left-0.5"
        )}
      />
    </span>
  );
}

const PANEL =
  "w-full max-w-[22rem] rounded-2xl border border-line bg-white shadow-cardHover";
const HEADING =
  "text-[11px] font-extrabold uppercase tracking-wider text-muted";

/* 1. Chain tabs ------------------------------------------------------------ */

/** A chain first, as tabs; then its coin, then the range. */
function ChainTabs({ p }: { p: PriceApi }) {
  const { price, pick, range, unlisted } = p;
  const chain = price.chain;
  return (
    <div className={cn(PANEL, "space-y-4 p-4")}>
      <Segmented
        label="Chain"
        value={chain}
        options={CHAINS.map(({ chain, short }) => ({
          value: chain,
          label: (
            <>
              <ChainLogo chainId={chain} className="h-3.5 w-3.5 shrink-0" />
              {short}
            </>
          )
        }))}
        onChange={(next) => pick(next, currencies(next)[0].key)}
      />
      {chain && price.currency ? (
        <>
          {currencies(chain).length > 1 && (
            <div className="space-y-1.5">
              <p className={HEADING}>Pay with</p>
              <Segmented
                label="Currency"
                value={price.currency}
                options={currencies(chain).map((item) => ({
                  value: item.key,
                  label: item.symbol
                }))}
                onChange={(key) => pick(chain, key)}
              />
            </div>
          )}
          <div className="space-y-1.5">
            <p className={HEADING}>Price</p>
            <RangeFields
              price={price}
              onRange={range}
              symbol={symbolOf(chain, price.currency)}
            />
          </div>
          <ApplyButton />
        </>
      ) : (
        <p className="rounded-xl bg-lavender/30 px-3 py-3 text-center text-xs text-muted">
          Pick a chain to see its listings and set a price.
        </p>
      )}
      <button
        type="button"
        onClick={() => unlisted(!price.unlisted)}
        className={cn(
          "w-full text-center text-xs font-bold text-muted underline underline-offset-2 hover:text-ink",
          FOCUS
        )}
      >
        {price.unlisted
          ? "Showing Yunipals not listed · undo"
          : "Show Yunipals not listed instead"}
      </button>
    </div>
  );
}

/* 2. Coin list ------------------------------------------------------------- */

/** Every coin as one row to tick; the row picked opens its range. */
function CoinList({ p }: { p: PriceApi }) {
  const { price, pick, range, unlisted } = p;
  return (
    <div className={cn(PANEL, "p-2")}>
      <p className={cn(HEADING, "px-2 pb-1 pt-2")}>Price in</p>
      <ul role="radiogroup" aria-label="Price in">
        {COINS.map((coin) => {
          const on = price.chain === coin.chain && price.currency === coin.key;
          return (
            <li key={`${coin.chain}:${coin.key}`}>
              <button
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => pick(coin.chain, coin.key)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-line/40",
                  FOCUS,
                  on && "bg-lavender/40 hover:bg-lavender/40"
                )}
              >
                <Coin chain={coin.chain} currency={coin.key} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-extrabold text-ink">
                    {coin.symbol}
                  </span>
                  <span className="block text-xs text-muted">
                    on {coin.name}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "grid h-5 w-5 place-items-center rounded-full border-2",
                    on ? "border-ink bg-ink text-white" : "border-line"
                  )}
                >
                  {on && <Check size={12} strokeWidth={3} />}
                </span>
              </button>
              {on && (
                <div className="space-y-2 px-2 pb-3 pt-1">
                  <RangeFields
                    price={price}
                    onRange={range}
                    symbol={coin.symbol}
                  />
                  <ApplyButton />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-1 border-t border-line pt-1">
        <button
          type="button"
          role="switch"
          aria-checked={price.unlisted}
          onClick={() => unlisted(!price.unlisted)}
          className={cn(
            "flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-line/40",
            FOCUS
          )}
        >
          <span className="flex-1 text-sm font-bold text-ink">
            Not listed only
          </span>
          <Toggle on={price.unlisted} />
        </button>
      </div>
    </div>
  );
}

/* 3. Range first ---------------------------------------------------------- */

/** Quick ranges that suit each coin's prices. */
const QUICK: Record<string, [string, string][]> = {
  ETH: [
    ["", "0.01"],
    ["0.01", "0.1"],
    ["0.1", "1"],
    ["1", ""]
  ],
  WETH: [
    ["", "0.01"],
    ["0.01", "0.1"],
    ["0.1", "1"],
    ["1", ""]
  ],
  POL: [
    ["", "10"],
    ["10", "100"],
    ["100", "1000"],
    ["1000", ""]
  ],
  BNB: [
    ["", "0.05"],
    ["0.05", "0.5"],
    ["0.5", "5"],
    ["5", ""]
  ]
};

/** The range is the point; the coin is a dropdown beside it. */
function RangeFirst({ p }: { p: PriceApi }) {
  const { price, pick, range, unlisted } = p;
  const value =
    price.chain && price.currency ? `${price.chain}:${price.currency}` : "";
  const symbol =
    price.chain && price.currency ? symbolOf(price.chain, price.currency) : "";
  return (
    <div className={cn(PANEL, "space-y-4 p-4")}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-extrabold text-ink">Price range</p>
        <Select
          aria-label="Currency"
          value={value}
          placeholder="Choose a coin"
          onValueChange={(next) => {
            const [chain, key] = next.split(":") as [Chain, Key];
            pick(chain, key);
          }}
          className="h-8 rounded-full px-3 py-0 text-xs"
        >
          {COINS.map((coin) => (
            <SelectItem
              key={`${coin.chain}:${coin.key}`}
              value={`${coin.chain}:${coin.key}`}
            >
              {coin.symbol} · {coin.name}
            </SelectItem>
          ))}
        </Select>
      </div>
      {symbol ? (
        <>
          <div className="flex flex-wrap gap-1.5">
            {QUICK[symbol].map(([low, high]) => {
              const on = price.min === low && price.max === high;
              return (
                <button
                  key={`${low}-${high}`}
                  type="button"
                  aria-pressed={on}
                  onClick={() => range(low, high)}
                  className={cn(
                    PILL,
                    "h-8 px-3 text-xs",
                    on ? PILL_ON : PILL_OFF
                  )}
                >
                  {!low
                    ? `Under ${high}`
                    : !high
                      ? `${low}+`
                      : `${low}–${high}`}
                </button>
              );
            })}
          </div>
          <RangeFields price={price} onRange={range} symbol={symbol} />
          <ApplyButton />
        </>
      ) : (
        <p className="text-xs leading-relaxed text-muted">
          Prices compare in one coin of one chain. Choose it above, then a
          range.
        </p>
      )}
      <div className="flex items-center justify-between border-t border-line pt-3">
        <span className="text-xs text-muted">Looking for unlisted ones?</span>
        <button
          type="button"
          aria-pressed={price.unlisted}
          onClick={() => unlisted(!price.unlisted)}
          className={cn(
            PILL,
            "h-8 px-3 text-xs",
            price.unlisted ? PILL_ON : PILL_OFF
          )}
        >
          Not listed
        </button>
      </div>
    </div>
  );
}

/* 4. Coin tiles ------------------------------------------------------------ */

/** Listed or not on top; listed shows the coins as tiles. */
function CoinTiles({ p }: { p: PriceApi }) {
  const { price, pick, range, unlisted } = p;
  return (
    <div className={cn(PANEL, "space-y-4 p-4")}>
      <Segmented
        label="Listing"
        value={price.unlisted ? "unlisted" : "listed"}
        options={[
          { value: "listed", label: "For sale" },
          { value: "unlisted", label: "Not listed" }
        ]}
        onChange={(next) => unlisted(next === "unlisted")}
      />
      {price.unlisted ? (
        <p className="rounded-xl bg-lavender/30 px-3 py-4 text-center text-xs text-muted">
          Yunipals nobody is selling, on Ethereum, Polygon and BNB Chain.
        </p>
      ) : (
        <>
          <div
            role="radiogroup"
            aria-label="Price in"
            className="grid grid-cols-3 gap-2"
          >
            {COINS.map((coin) => {
              const on =
                price.chain === coin.chain && price.currency === coin.key;
              return (
                <button
                  key={`${coin.chain}:${coin.key}`}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => pick(coin.chain, coin.key)}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-2xl border px-1 py-2.5 transition",
                    FOCUS,
                    on
                      ? "border-ink bg-ink text-white"
                      : "border-line bg-white hover:border-ink/30"
                  )}
                >
                  <Coin chain={coin.chain} currency={coin.key} size="lg" />
                  <span className="text-sm font-extrabold">{coin.symbol}</span>
                  <span
                    className={cn(
                      "text-[10px] font-bold",
                      on ? "text-white/70" : "text-muted"
                    )}
                  >
                    {coin.name}
                  </span>
                </button>
              );
            })}
          </div>
          {price.chain && price.currency && (
            <>
              <RangeFields
                price={price}
                onRange={range}
                symbol={symbolOf(price.chain, price.currency)}
              />
              <ApplyButton />
            </>
          )}
        </>
      )}
    </div>
  );
}

/* 5. Step by step ---------------------------------------------------------- */

/** A chain on the first screen; its coin and range on the next. */
function StepByStep({ p }: { p: PriceApi }) {
  const { price, pick, range, unlisted, reset } = p;
  const [open, setOpen] = useState<Chain | null>(null);
  if (open) {
    const key = price.chain === open && price.currency ? price.currency : null;
    return (
      <div className={cn(PANEL, "space-y-4 p-4")}>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Back to chains"
            onClick={() => setOpen(null)}
            className={cn(
              "grid h-8 w-8 place-items-center rounded-full hover:bg-line/50",
              FOCUS
            )}
          >
            <ArrowLeft aria-hidden="true" size={16} />
          </button>
          <ChainLogo chainId={open} className="h-4 w-4" />
          <p className="text-sm font-extrabold text-ink">{nameOf(open)}</p>
        </div>
        <Segmented
          label="Currency"
          value={key}
          options={currencies(open).map((item) => ({
            value: item.key,
            label: item.symbol
          }))}
          onChange={(next) => pick(open, next)}
        />
        {key ? (
          <>
            <RangeFields
              price={price}
              onRange={range}
              symbol={symbolOf(open, key)}
            />
            <ApplyButton />
          </>
        ) : (
          <p className="text-xs text-muted">Pick the coin its prices are in.</p>
        )}
      </div>
    );
  }
  return (
    <div className={cn(PANEL, "p-2")}>
      <ul>
        {CHAINS.map(({ chain, name }) => {
          const on = price.chain === chain;
          return (
            <li key={chain}>
              <button
                type="button"
                onClick={() => {
                  if (!on) reset();
                  setOpen(chain);
                }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-line/40",
                  FOCUS
                )}
              >
                <span className="grid h-8 w-8 place-items-center rounded-full bg-line/50">
                  <ChainLogo chainId={chain} className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-extrabold text-ink">
                    {name}
                  </span>
                  <span className="block text-xs text-muted">
                    {on && price.currency
                      ? applied(price)
                          .replace("For sale · ", "")
                          .replace(` on ${name}`, "")
                      : currencies(chain)
                          .map((item) => item.symbol)
                          .join(" or ")}
                  </span>
                </span>
                <ChevronRight
                  aria-hidden="true"
                  size={16}
                  className="text-muted"
                />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-1 border-t border-line pt-1">
        <button
          type="button"
          role="switch"
          aria-checked={price.unlisted}
          onClick={() => unlisted(!price.unlisted)}
          className={cn(
            "flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-line/40",
            FOCUS
          )}
        >
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-ink">Not listed</span>
            <span className="block text-xs text-muted">
              Only Yunipals nobody is selling
            </span>
          </span>
          <Toggle on={price.unlisted} />
        </button>
      </div>
    </div>
  );
}

/* The five, in a bar each -------------------------------------------------- */

const DESIGNS: {
  name: string;
  idea: string;
  chosen?: boolean;
  Menu: (props: { p: PriceApi }) => JSX.Element;
}[] = [
  {
    name: "Chain tabs",
    idea: "Pick a chain from tabs, then its coin, then type a range. Not listed is a quiet link at the bottom.",
    Menu: ChainTabs
  },
  {
    name: "Coin list",
    idea: "Every coin is one row with its chain under it. The row you pick opens its range in place.",
    Menu: CoinList,
    chosen: true
  },
  {
    name: "Range first",
    idea: "The range is the point: quick ranges sized to each coin, and the coin in a dropdown beside the title.",
    Menu: RangeFirst
  },
  {
    name: "Coin tiles",
    idea: "For sale or Not listed on top. Coins are big tiles to tap, then the range appears under them.",
    Menu: CoinTiles
  },
  {
    name: "Step by step",
    idea: "A short list of chains, like the phone's Filters sheet. Each opens its coins and range on a second screen.",
    Menu: StepByStep
  }
];

/** One design under a mock of the bar's For sale and Price buttons. */
function Design({
  index,
  name,
  idea,
  chosen,
  Menu
}: (typeof DESIGNS)[number] & { index: number }) {
  const p = usePrice();
  return (
    <article className="flex min-w-0 flex-col gap-3 rounded-card border border-line bg-[#f7f7fb] p-4 sm:p-5">
      <div>
        <p className="flex items-center gap-2 text-xs font-extrabold text-grape">
          Design {index + 1}
          {chosen && (
            <span className="rounded-full bg-grape/10 px-2 py-0.5 text-[11px]">
              Chosen
            </span>
          )}
        </p>
        <h3 className="font-extrabold text-ink">{name}</h3>
        <p className="mt-1 text-sm leading-relaxed text-muted">{idea}</p>
      </div>
      <div className="flex items-center gap-2" aria-hidden="true">
        <span className={cn(PILL, PILL_OFF, "cursor-default")}>
          <Tag size={14} />
          For sale
        </span>
        <span className={cn(PILL, PILL_OFF, "cursor-default")}>
          Price
          <ChevronDown size={14} className="rotate-180" />
        </span>
      </div>
      <Menu p={p} />
      <p role="status" className="mt-auto text-xs text-muted">
        Would show:{" "}
        <span className="font-bold text-ink">{applied(p.price)}</span>
      </p>
    </article>
  );
}

export function PriceMenuDesigns() {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {DESIGNS.map((design, index) => (
        <Design key={design.name} index={index} {...design} />
      ))}
    </div>
  );
}
