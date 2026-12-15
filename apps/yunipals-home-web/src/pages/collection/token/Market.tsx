import {
  BookOpen,
  Check,
  HandCoins,
  Pencil,
  Route,
  ShoppingBag,
  Store,
  Tag,
  Wallet,
  X
} from "lucide-react";
import { Link } from "react-router-dom";

import { MarketActivity } from "@/components/marketplace/MarketActivity";
import { OpenSeaAttribution } from "@/components/marketplace/OpenSeaAttribution";
import {
  formatMarketAmount,
  formatMarketCardAmount
} from "@/lib/marketplace/format";
import type { MarketOrder } from "@/lib/marketplace/marketApi";
import { cn } from "@/lib/utils";
import type { YunipalToken } from "@/lib/yunipalsIndexer";
import { Address, FOCUS, LABEL, PLAIN_LINK } from "@/components/detail/atoms";
import { DetailTabs } from "@/components/detail/layout";
import type { TokenMarket } from "./hooks/useTokenMarket";

export type PageTab = "story" | "journey" | "market";

/** What the page does when a market button is pressed. */
export type MarketActions = {
  buy: (order: MarketOrder, trigger: HTMLElement) => void;
  accept: (order: MarketOrder, trigger: HTMLElement) => void;
  create: (
    side: MarketOrder["side"],
    trigger: HTMLElement,
    replacing?: MarketOrder
  ) => void;
  cancel: (order: MarketOrder, trigger: HTMLElement) => void;
  connect: () => void;
};

const BUTTON = cn(
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50",
  FOCUS
);
const PRIMARY = cn(BUTTON, "bg-ink text-white hover:opacity-90");
const SECONDARY = cn(
  BUTTON,
  "border border-ink/15 bg-white text-ink hover:bg-line/40"
);
const QUIET = "mt-2 text-[13px] text-muted";
const TABLE_BOX =
  "mt-2 overflow-x-auto rounded-xl border border-ink/10 bg-white [container-type:inline-size]";
const CELL = "px-2 py-2.5 align-middle [@container_(min-width:480px)]:px-3";
const HEAD_CELL = cn(
  LABEL,
  "px-2 py-2 text-left [@container_(min-width:480px)]:px-3"
);
const HEAD_ROW = "border-b border-ink/10 bg-ink/[.03]";
const SMALL_BUTTON = "h-7 px-2.5 [@container_(min-width:480px)]:px-3";
const SMALL_ICON = "hidden [@container_(min-width:480px)]:block";

/** The rounded price split into amount and currency, with the exact price. */
function price(order: MarketOrder) {
  const rounded = formatMarketCardAmount(order.grossAmount, order);
  const split = rounded.lastIndexOf(" ");
  return {
    amount: rounded.slice(0, split),
    currency: rounded.slice(split + 1),
    exact: formatMarketAmount(order.grossAmount, order)
  };
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Orders that end more than ten years out are treated as open-ended. */
const OPEN_ENDED = 10 * 365 * DAY;

/** "Ends in 3 days", "Ends in 5 hours"… from the order's end time. */
export function endsIn(order: MarketOrder, now = Date.now()) {
  const left = Number(order.endTime) - Math.floor(now / 1000);
  if (!Number.isFinite(left) || left > OPEN_ENDED) return "No end date";
  if (left <= 0) return "Ending now";
  const unit = (count: number, word: string) =>
    `Ends in ${count} ${word}${count === 1 ? "" : "s"}`;
  if (left >= DAY) return unit(Math.floor(left / DAY), "day");
  if (left >= HOUR) return unit(Math.floor(left / HOUR), "hour");
  return unit(Math.max(1, Math.floor(left / MINUTE)), "minute");
}

/**
 * The asking price and the highest known offer side by side, at the top of the page
 * while a Yunipal is listed or has offers, with the two things the viewer can
 * do.
 */
export function PriceSection({
  market,
  actions
}: {
  market: TokenMarket;
  actions: MarketActions;
}) {
  const { listing, offer, owns, listingState, offersComplete } = market;
  const listingNote =
    listingState === "unlisted"
      ? "Not listed"
      : listingState === "updating"
        ? "Listings updating"
        : "Listings unavailable";
  if (market.status !== "ready" || (!listing && !offer)) return null;
  const ownListing = listing && market.actionFor(listing) === "own";
  const listingAction = listing ? market.actionFor(listing) : null;
  const offerAction = offer ? market.actionFor(offer) : null;

  // The first button: buy the listing, or cancel your own.
  const first =
    listing &&
    (ownListing ? (
      <button
        type="button"
        className={SECONDARY}
        onClick={(event) => actions.cancel(listing, event.currentTarget)}
      >
        <X aria-hidden="true" size={16} />
        Cancel listing
      </button>
    ) : listingAction === "buy" ? (
      <button
        type="button"
        className={PRIMARY}
        onClick={(event) => actions.buy(listing, event.currentTarget)}
      >
        <ShoppingBag aria-hidden="true" size={16} />
        Buy now
      </button>
    ) : listingAction === "connect" ? (
      <button type="button" className={PRIMARY} onClick={actions.connect}>
        <Wallet aria-hidden="true" size={16} />
        Connect to buy
      </button>
    ) : null);

  // The second button: accept the displayed offer as the owner, or make one.
  const second =
    owns && offer && offerAction === "accept" ? (
      <button
        type="button"
        className={PRIMARY}
        onClick={(event) => actions.accept(offer, event.currentTarget)}
      >
        <Check aria-hidden="true" size={16} />
        {offersComplete ? "Accept best offer" : "Accept offer"}
      </button>
    ) : !owns && (market.canCreate || market.canOfferAfterConnect) ? (
      <button
        type="button"
        className={listing ? SECONDARY : PRIMARY}
        onClick={(event) =>
          market.canCreate
            ? actions.create("offer", event.currentTarget)
            : actions.connect()
        }
      >
        <HandCoins aria-hidden="true" size={16} />
        Make an offer
      </button>
    ) : null;

  // Both numbers sit side by side; one number alone shares its row with the
  // buttons.
  const split = Boolean(listing && offer);
  const stat = "font-display text-[26px] leading-tight";
  const unit = "ml-1.5 text-[0.57em]";
  const big =
    "[&>button]:h-10 [&>button]:flex-1 [&>button]:justify-center [&>button]:whitespace-nowrap [&>button]:px-3 [&>button]:text-sm";
  const listed = listing && price(listing);
  const offered = offer && price(offer);
  return (
    <section
      aria-label="Price"
      className={cn(
        "mt-4 rounded-2xl border border-white bg-white/75 p-4 shadow-[0_10px_24px_-18px_rgba(79,70,229,.6)]",
        !split && "flex flex-wrap items-center gap-x-6 gap-y-3"
      )}
    >
      <div className={cn(split && "grid grid-cols-2 divide-x divide-ink/10")}>
        {listing && listed && (
          <div className={cn(split && "pr-4")}>
            <p className={LABEL}>{ownListing ? "Your listing" : "Price"}</p>
            <p className={cn(stat, "text-ink")} title={listed.exact}>
              {listed.amount}
              <span className={unit}>{listed.currency}</span>
            </p>
            <p className="flex items-center gap-1 text-[13px] text-muted">
              {endsIn(listing)}
              <OpenSeaAttribution order={listing} compact />
            </p>
          </div>
        )}
        {offer && offered && (
          <div className={cn(split && "pl-4")}>
            <p className={LABEL}>
              {!listing && `${listingNote} · `}
              {offersComplete ? "Best offer" : "Offer"}
            </p>
            <p
              className={cn(stat, listing ? "text-ink/55" : "text-ink")}
              title={offered.exact}
            >
              {offered.amount}
              <span className={unit}>{offered.currency}</span>
            </p>
            <p className="flex items-center gap-1 text-[13px] text-muted">
              {endsIn(offer)}
              <OpenSeaAttribution order={offer} compact />
            </p>
            {!offersComplete && (
              <p className="text-xs text-muted">Some offers may be missing.</p>
            )}
          </div>
        )}
      </div>
      {(first || second) && (
        <div
          className={cn(
            "flex gap-2",
            big,
            split
              ? "mt-3 flex-wrap"
              : first && second
                ? "ml-auto max-w-[340px] grow basis-[260px]"
                : "ml-auto max-w-[200px] grow basis-[160px]"
          )}
        >
          {first}
          {second}
        </div>
      )}
    </section>
  );
}

/** Folder tabs that split the page into its story, market and journey. */
export function PageTabs({
  tab,
  onChange,
  orders
}: {
  tab: PageTab;
  onChange: (tab: PageTab) => void;
  orders: number;
}) {
  return (
    <DetailTabs
      idPrefix="yunipal"
      label="Yunipal page sections"
      tab={tab}
      onChange={onChange}
      tabs={[
        { id: "story", label: "Story", Icon: BookOpen },
        {
          id: "market",
          label: "Market",
          Icon: Store,
          badge: orders > 0 && (
            <span className="rounded-full bg-grape/10 px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums text-grape">
              {orders}
              <span className="sr-only">
                {" "}
                active {orders === 1 ? "order" : "orders"}
              </span>
            </span>
          )
        },
        { id: "journey", label: "Journey", Icon: Route }
      ]}
    />
  );
}

function OrderButtons({
  order,
  market,
  actions
}: {
  order: MarketOrder;
  market: TokenMarket;
  actions: MarketActions;
}) {
  const action = market.actionFor(order);
  if (action === "buy" || action === "connect")
    return (
      <button
        type="button"
        aria-label={action === "buy" ? "Buy" : "Connect to buy"}
        className={cn(PRIMARY, SMALL_BUTTON)}
        onClick={(event) =>
          action === "buy"
            ? actions.buy(order, event.currentTarget)
            : actions.connect()
        }
      >
        <ShoppingBag aria-hidden="true" size={13} className={SMALL_ICON} />
        Buy
      </button>
    );
  if (action === "accept")
    return (
      <button
        type="button"
        aria-label="Accept offer"
        className={cn(PRIMARY, SMALL_BUTTON)}
        onClick={(event) => actions.accept(order, event.currentTarget)}
      >
        <Check aria-hidden="true" size={13} className={SMALL_ICON} />
        Accept
      </button>
    );
  if (action === "own")
    return (
      <span className="inline-flex flex-wrap justify-end gap-1.5">
        {market.canChangePrice(order) && (
          <button
            type="button"
            aria-label="Change price"
            className={cn(SECONDARY, SMALL_BUTTON)}
            onClick={(event) =>
              actions.create(order.side, event.currentTarget, order)
            }
          >
            <Pencil aria-hidden="true" size={13} className={SMALL_ICON} />
            Price
          </button>
        )}
        <button
          type="button"
          aria-label={`Cancel ${order.side}`}
          className={cn(SECONDARY, SMALL_BUTTON)}
          onClick={(event) => actions.cancel(order, event.currentTarget)}
        >
          <X aria-hidden="true" size={13} className={SMALL_ICON} />
          Cancel
        </button>
      </span>
    );
  return null;
}

function OrdersTable({
  market,
  actions
}: {
  market: TokenMarket;
  actions: MarketActions;
}) {
  return (
    <div className={TABLE_BOX}>
      <table className="w-full text-[13px]">
        <thead>
          <tr className={HEAD_ROW}>
            <th className={HEAD_CELL}>Type</th>
            <th className={HEAD_CELL}>Price</th>
            <th
              className={cn(
                HEAD_CELL,
                "hidden [@container_(min-width:480px)]:table-cell"
              )}
            >
              From
            </th>
            <th className={HEAD_CELL}>Ends in</th>
            <th className={HEAD_CELL}>
              <span className="sr-only">Action</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink/10">
          {market.orders.map((order) => {
            const listing = order.side === "listing";
            const { amount, currency, exact } = price(order);
            return (
              <tr key={`${order.source}:${order.orderHash}`}>
                <td className={cn(CELL, "font-semibold text-ink")}>
                  <span className="flex items-center gap-2">
                    <span
                      className={cn(
                        "grid h-6 w-6 shrink-0 place-items-center rounded-full",
                        listing
                          ? "bg-grape/10 text-grape"
                          : "bg-bluex/10 text-bluex"
                      )}
                    >
                      {listing ? (
                        <Tag aria-hidden="true" size={13} />
                      ) : (
                        <HandCoins aria-hidden="true" size={13} />
                      )}
                    </span>
                    <span className="[@container_(max-width:315px)]:sr-only">
                      {listing ? "Listing" : "Offer"}
                    </span>
                  </span>
                </td>
                <td
                  className={cn(
                    CELL,
                    "whitespace-nowrap font-bold tabular-nums text-ink"
                  )}
                >
                  <span className="inline-flex items-center gap-1">
                    <span title={exact}>
                      {amount} {currency}
                    </span>
                    <OpenSeaAttribution order={order} compact />
                  </span>
                </td>
                <td
                  className={cn(
                    CELL,
                    "hidden text-muted [@container_(min-width:480px)]:table-cell"
                  )}
                >
                  {market.actionFor(order) === "own" ? (
                    <span>You</span>
                  ) : (
                    <Address value={order.maker} />
                  )}
                </td>
                <td className={cn(CELL, "whitespace-nowrap text-muted")}>
                  {endsIn(order).replace("Ends in ", "")}
                </td>
                <td className={cn(CELL, "text-right")}>
                  <OrderButtons
                    order={order}
                    market={market}
                    actions={actions}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Everything inside the Market tab: listings and offers, then sales. */
export function MarketTab({
  token,
  market,
  actions
}: {
  token: YunipalToken;
  market: TokenMarket;
  actions: MarketActions;
}) {
  const { status } = market;
  const owner = market.createSide === "listing";
  return (
    <>
      <section aria-label="Listings and offers">
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-display text-xl">
            <Tag aria-hidden="true" size={18} className="text-grape" />
            Listings and offers
          </h2>
          {(market.canCreate || market.canOfferAfterConnect) && (
            <button
              type="button"
              className={SECONDARY}
              onClick={(event) =>
                market.canCreate
                  ? actions.create(market.createSide, event.currentTarget)
                  : actions.connect()
              }
            >
              {owner ? (
                <Tag aria-hidden="true" size={14} />
              ) : (
                <HandCoins aria-hidden="true" size={14} />
              )}
              {owner ? "List for sale" : "Make an offer"}
            </button>
          )}
        </div>
        {status === "off" && (
          <p className={QUIET}>Buying and selling are not available yet.</p>
        )}
        {status === "loading" && (
          <div
            role="status"
            aria-label="Loading listings and offers"
            className="mt-3 space-y-2.5"
          >
            <div className="h-9 animate-pulse rounded-xl bg-line/70" />
            <div className="h-9 w-4/5 animate-pulse rounded-xl bg-line/50" />
          </div>
        )}
        {status === "error" && (
          <p className={QUIET}>
            Listings and offers are temporarily unavailable.{" "}
            <button
              type="button"
              className={PLAIN_LINK}
              onClick={market.refresh}
            >
              Try again
            </button>
          </p>
        )}
        {status === "unsupported" && (
          <p className={QUIET}>
            Buying and selling are not available on this chain yet.
          </p>
        )}
        {status === "stale" && (
          <p className={QUIET}>
            Current ownership and market availability need to be checked before
            continuing.{" "}
            <button
              type="button"
              disabled={market.refreshing}
              className={cn(PLAIN_LINK, "disabled:opacity-50")}
              onClick={market.refresh}
            >
              Refresh listings and offers
            </button>
          </p>
        )}
        {status === "ready" &&
          (market.orders.length > 0 ? (
            <OrdersTable market={market} actions={actions} />
          ) : (
            <p className={QUIET}>{market.emptyNote}</p>
          ))}
        {market.address && status !== "off" && (
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
            <Link to="/orders" className={PLAIN_LINK}>
              My orders
            </Link>
            <Link to="/orders/recovery" className={PLAIN_LINK}>
              Review saved orders and cancellations
            </Link>
          </p>
        )}
      </section>
      <MarketActivity scope={{ kind: "asset", asset: token }} variant="tab" />
    </>
  );
}
