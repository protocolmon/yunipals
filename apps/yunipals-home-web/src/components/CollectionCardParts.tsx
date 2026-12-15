import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode
} from "react";
import { Check, Copy } from "lucide-react";

import { ChainLogo } from "@/components/ui/ChainLogo";
import { collectionChainDetails } from "@/data/chains";
import type { CollectionChain } from "@/lib/collectionBrowserFilters";
import { cn } from "@/lib/utils";

/*
 * The collection card's design, shared by the OG card (TokenCard) and the TCG
 * card (CollectionPackCard), so both read as one collection.
 */

export const RAISED = "relative z-10";
export const GLASS =
  "bg-white/25 text-white ring-1 ring-white/60 backdrop-blur-md";
/** The chain mark's glass over a pale background, in the chain's colour. */
export const LIGHT_GLASS = "bg-white/80 shadow-sm ring-1 backdrop-blur-md";
export const WORD = "text-[10px] font-extrabold uppercase tracking-widest";

/** Frosted-glass chain mark over the artwork, top left. */
export function ChainMark({
  chainId,
  light = false
}: {
  chainId: CollectionChain;
  /** Over a pale background, where white glass would vanish. */
  light?: boolean;
}) {
  const chain = collectionChainDetails[chainId];
  return (
    <span
      title={chain.label}
      className={cn(
        "absolute left-3 top-3 grid h-7 w-7 place-items-center rounded-full",
        light ? [LIGHT_GLASS, chain.badgeClassName] : GLASS
      )}
    >
      <ChainLogo chainId={chainId} className="h-3.5 w-3.5" />
      <span className="sr-only">{chain.label}</span>
    </span>
  );
}

function FourPointStar({ className }: { className?: string }) {
  return (
    <svg
      viewBox="-10 -10 20 20"
      aria-hidden="true"
      className={className}
      fill="currentColor"
    >
      <path d="M0,-10 Q0,0 10,0 Q0,0 0,10 Q0,0 -10,0 Q0,0 0,-10Z" />
    </svg>
  );
}

/** Glitter: three twinkling stars under the chain mark, top left. */
export function GlitterMark({
  label,
  light = false
}: {
  label: string;
  /** Over a pale background: stars in the brand's purple. */
  light?: boolean;
}) {
  return (
    <span
      title={label}
      className={cn(
        "absolute left-2.5 top-11 block h-8 w-8",
        light
          ? "text-grape drop-shadow-[0_1px_2px_rgba(255,255,255,.9)]"
          : "text-white drop-shadow-[0_1px_3px_rgba(13,21,38,.55)]"
      )}
    >
      <FourPointStar className="motion-safe:animate-card-twinkle absolute left-0 top-1 h-5 w-5" />
      <FourPointStar className="motion-safe:animate-card-twinkle absolute right-0 top-0 h-3 w-3 [animation-delay:-0.7s]" />
      <FourPointStar className="motion-safe:animate-card-twinkle absolute bottom-0 right-1 h-2.5 w-2.5 [animation-delay:-1.4s]" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** The id in small type, with a button that copies the whole of it. */
export function CardId({
  value,
  display = `#${value}`,
  what = "token id"
}: {
  /** The whole id, as copied. */
  value: string;
  /** How the id is shown. */
  display?: string;
  /** What the id is, for the copy button's label. */
  what?: string;
}) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">(
    "idle"
  );
  const copied = copyStatus === "copied";

  useEffect(() => {
    if (copyStatus === "idle") return;
    const timer = window.setTimeout(() => setCopyStatus("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [copyStatus]);

  const Icon = copied ? Check : Copy;
  return (
    <span className="flex min-w-0 items-center gap-1 text-[11px] font-medium tabular-nums text-muted [@container_(max-width:158px)]:gap-0.5 [@container_(max-width:158px)]:text-[10px]">
      <span className="relative z-10 select-text truncate" title={value}>
        {display}
      </span>
      <button
        type="button"
        aria-label={`Copy ${what} ${value}`}
        onClick={() => {
          if (!navigator.clipboard?.writeText) {
            setCopyStatus("failed");
            return;
          }
          navigator.clipboard.writeText(value).then(
            () => setCopyStatus("copied"),
            () => setCopyStatus("failed")
          );
        }}
        className={cn(
          RAISED,
          "-my-1 grid h-6 w-6 shrink-0 place-items-center rounded-full transition-colors hover:bg-line/70 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-badge",
          copied && "text-success"
        )}
      >
        <Icon aria-hidden="true" size={12} />
      </button>
      <span role="status" className="sr-only">
        {copied
          ? "Copied"
          : copyStatus === "failed"
            ? `Could not copy. Select and copy the ${what} manually.`
            : ""}
      </span>
    </span>
  );
}

/**
 * The width the card is designed at: the narrowest that shows the wide layout
 * (traits side by side, the id beside the rarity). Its container queries
 * switch at 250px inside the 1px border.
 */
const DESIGN_WIDTH = 252;
/**
 * Below this scale the text would be too small to read, so a narrower card
 * keeps its own narrow layout at full size instead.
 */
const MIN_SCALE = 0.72;

/**
 * Lays the card out at its design width and scales it down to fit a narrower
 * grid cell, so the whole card and every element in it shrink together and
 * the design stays the same. A transform keeps the card's layout width, so
 * its container queries still see the design width (CSS zoom would not); the
 * cell takes the scaled card's height.
 */
export function ScaledCard({ children }: { children: ReactNode }) {
  const cellRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ scale: 1, height: 0 });

  useLayoutEffect(() => {
    const cell = cellRef.current;
    const card = cardRef.current;
    if (!cell || !card) return;
    const update = () => {
      const ratio = cell.getBoundingClientRect().width / DESIGN_WIDTH;
      const scale = ratio < 1 && ratio >= MIN_SCALE ? ratio : 1;
      const height = scale === 1 ? 0 : card.offsetHeight * scale;
      setSize((current) =>
        current.scale === scale && current.height === height
          ? current
          : { scale, height }
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(cell);
    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  const scaled = size.scale !== 1;
  return (
    <div
      ref={cellRef}
      className="min-w-0"
      style={scaled ? { height: size.height } : undefined}
    >
      <div
        ref={cardRef}
        className={cn(scaled && "origin-top-left")}
        style={
          scaled
            ? { width: DESIGN_WIDTH, transform: `scale(${size.scale})` }
            : undefined
        }
      >
        {children}
      </div>
    </div>
  );
}

export const CARD =
  "relative flex flex-col overflow-hidden rounded-card border border-line bg-white [container-type:inline-size]";
/** The text half of the card; its height is reserved for the longest real values. */
export const BODY =
  "flex min-h-[156px] flex-1 flex-col p-3 [@container_(min-width:250px)]:min-h-[132px] [@container_(min-width:250px)]:p-4 [@container_(min-width:250px)]:pb-3";
/**
 * One line of name. Long Type names are shown in their short form (see
 * tokenCard.ts); a long name with no short form is cut with an ellipsis.
 */
export const NAME =
  "h-[18px] truncate text-[13px] font-extrabold leading-[18px] [@container_(max-width:158px)]:text-xs [@container_(max-width:158px)]:tracking-tight [@container_(min-width:250px)]:h-5 [@container_(min-width:250px)]:text-base [@container_(min-width:250px)]:leading-5";
/** Rarity under the name on a narrow card, beside the id on a wide one. */
export const META =
  "mt-0.5 [@container_(min-width:250px)]:flex [@container_(min-width:250px)]:flex-row-reverse [@container_(min-width:250px)]:items-center [@container_(min-width:250px)]:justify-between [@container_(min-width:250px)]:gap-2";
/**
 * Traits as label over value: side by side with a divider on a wide card,
 * one under the other on a narrow one. Values wrap, up to two lines.
 */
export const FACTS =
  "mt-auto min-h-[71px] space-y-1 border-t border-line pt-2.5 [@container_(min-width:250px)]:grid [@container_(min-width:250px)]:min-h-[53px] [@container_(min-width:250px)]:auto-cols-fr [@container_(min-width:250px)]:grid-flow-col [@container_(min-width:250px)]:space-y-0 [@container_(min-width:250px)]:divide-x [@container_(min-width:250px)]:divide-line";

/** Traits as label over value, at the bottom of the card. */
export function CardFacts({
  facts
}: {
  facts: readonly (readonly [label: string, value: string])[];
}) {
  return (
    <dl className={FACTS}>
      {facts.map(([label, value], index) => (
        <div
          key={label}
          className={cn(
            "min-w-0",
            facts.length > 1 &&
              (index === 0
                ? "[@container_(min-width:250px)]:pr-3"
                : "[@container_(min-width:250px)]:pl-3")
          )}
        >
          <dt className="text-[10px] font-bold uppercase leading-[14px] tracking-wider text-muted">
            {label}
          </dt>
          <dd className="break-words text-[11px] font-extrabold tabular-nums leading-[14px] text-ink [@container_(min-width:250px)]:text-xs">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
