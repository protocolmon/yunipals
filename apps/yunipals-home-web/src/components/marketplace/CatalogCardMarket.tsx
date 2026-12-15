import { ArrowRight, Check, Loader2 } from "lucide-react";
import { Link } from "react-router-dom";
import { getAddress, type Address } from "viem";

import type { CatalogMarket } from "@/lib/marketplace/catalog";
import { OpenSeaAttribution } from "@/components/marketplace/OpenSeaAttribution";
import {
  formatMarketAmount,
  formatMarketCardAmount
} from "@/lib/marketplace/format";
import type { MarketOrder } from "@/lib/marketplace/marketApi";
import { cn } from "@/lib/utils";

/** The price tag on the artwork's top right corner. */
const TAG =
  "flex h-7 max-w-full items-center gap-1.5 rounded-l-full bg-ink pl-3 pr-3 text-xs font-extrabold tabular-nums text-white shadow-sm [@container_(max-width:249px)]:gap-1 [@container_(max-width:249px)]:pl-2.5 [@container_(max-width:249px)]:pr-2";
const ACTION =
  "flex min-w-0 flex-1 items-center gap-1.5 rounded-l-full py-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-badge [@container_(max-width:249px)]:gap-1";
const COMPACT = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumSignificantDigits: 3
});

/**
 * The card's rounded price split into amount and currency. Amounts of ten
 * thousand and more are shown in short form: 1250000 → 1.25M.
 */
function cardPrice(order: MarketOrder) {
  const rounded = formatMarketCardAmount(order.grossAmount, order);
  const split = rounded.lastIndexOf(" ");
  const amount = rounded.slice(0, split);
  const currency = rounded.slice(split + 1);
  const value = Number(amount.replace(/^≈ /, ""));
  return {
    amount:
      Number.isFinite(value) && value >= 10_000
        ? `${amount.startsWith("≈ ") ? "≈ " : ""}${COMPACT.format(value)}`
        : amount,
    currency
  };
}

function Price({ order }: { order: MarketOrder }) {
  const { amount, currency } = cardPrice(order);
  return (
    <span className="truncate">
      {amount}{" "}
      <span className="ml-1 text-[10px] font-bold text-white/70 [@container_(max-width:249px)]:ml-0.5 [@container_(max-width:249px)]:text-[9px]">
        {currency}
      </span>
    </span>
  );
}

function StatusNote({ status }: { status: CatalogMarket["status"] }) {
  const Icon =
    status === "purchased" ? Check : status === "updating" ? Loader2 : null;
  return (
    <p role="status">
      {Icon && (
        <Icon
          size={12}
          strokeWidth={3}
          aria-hidden="true"
          className={cn(
            "shrink-0",
            status === "updating" && "motion-safe:animate-spin"
          )}
        />
      )}
      {status === "purchased" ? (
        <span className="truncate">Purchased</span>
      ) : status === "updating" ? (
        <span className="truncate" title="Updating listing…">
          Updating…
        </span>
      ) : (
        <>
          <span
            className="truncate [@container_(max-width:249px)]:hidden"
            title="Prices temporarily unavailable"
          >
            Price unavailable
          </span>
          <span
            className="hidden truncate [@container_(max-width:249px)]:inline"
            title="Prices temporarily unavailable"
          >
            No price
          </span>
        </>
      )}
    </p>
  );
}

export function CatalogCardMarket({
  market,
  account,
  canBuy,
  onBuy
}: {
  market: CatalogMarket;
  account?: Address;
  canBuy: boolean;
  onBuy: (order: MarketOrder, trigger: HTMLElement) => void;
}) {
  if (market.status === "unlisted") return null;
  const [order, ...others] = market.listings;
  if (market.status !== "listed" || !order) {
    return <StatusNote status={market.status} />;
  }
  const own = account && getAddress(account) === getAddress(order.maker);
  const buy = canBuy && !own;
  const exactPrice = formatMarketAmount(order.grossAmount, order);
  const more = others
    .map((other) => formatMarketAmount(other.grossAmount, other))
    .join(", ");
  return (
    <div className={cn(TAG, buy && "transition-colors hover:bg-grape")}>
      {buy ? (
        <button
          type="button"
          aria-label="Buy"
          title={`Buy for ${exactPrice}`}
          onClick={(event) => onBuy(order, event.currentTarget)}
          className={ACTION}
        >
          <Price order={order} />
          <span className="flex shrink-0 items-center gap-1 border-l border-white/25 pl-2 text-[11px] font-bold [@container_(max-width:249px)]:pl-1.5">
            <span className="[@container_(max-width:249px)]:sr-only">Buy</span>
            <ArrowRight aria-hidden="true" size={12} />
          </span>
        </button>
      ) : (
        <Link
          aria-label={own ? "Manage listing" : "View listing"}
          title={`${own ? "Your listing" : "View listing"}: ${exactPrice}`}
          className={cn(ACTION, "hover:text-lavender")}
          to={
            own
              ? `/orders?chain=${order.asset.chain}`
              : `/collection/${order.asset.chain}/${order.asset.tokenId}`
          }
        >
          <Price order={order} />
          {own && (
            <span className="shrink-0 text-[10px] font-bold uppercase text-white/70 [@container_(max-width:249px)]:sr-only">
              Yours
            </span>
          )}
        </Link>
      )}
      <OpenSeaAttribution order={order} compact />
      {others.length > 0 && (
        <span
          title={`Also listed for ${more}`}
          className="hidden shrink-0 text-[10px] font-bold text-white/70 [@container_(min-width:250px)]:inline"
        >
          +{others.length}
          <span className="sr-only"> more: {more}</span>
        </span>
      )}
    </div>
  );
}
