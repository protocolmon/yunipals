import type { ReactNode } from "react";
import {
  ArrowLeft,
  ExternalLink,
  SearchX,
  type LucideIcon
} from "lucide-react";
import { useNavigate } from "react-router-dom";

import { ChainLogo } from "@/components/ui/ChainLogo";
import type { DisplayChainId } from "@/data/chains";
import { formatDecimal } from "@/lib/format";
import { cardRarityLevel } from "@/lib/tokenCard";
import { cn } from "@/lib/utils";
import { CopyButton, FOCUS, PLAIN_LINK } from "./atoms";

/*
 * The details page every collectible shares: OG Yunipals, TCG cards, Exomon
 * and Islands. Lavender at the top fading to white, the artwork in a white
 * frame on the left, and its name, facts and story on the right.
 */

/** The page background: lavender at the top, fading to white. */
export const SHELL =
  "min-h-[65vh] bg-[linear-gradient(180deg,#c7c9f9_0%,#e9eafc_30%,#ffffff_58%)] text-ink";
export const FRAME = "mx-auto max-w-6xl px-4 pb-14 pt-6 md:pt-10";
export const COLUMNS =
  "grid gap-5 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:items-start md:gap-x-9";
export const PILL = cn(
  "inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-xs font-bold",
  FOCUS
);
export const NOTICE =
  "mt-4 rounded-2xl border px-4 py-3 text-[13px] leading-relaxed";
/** Small capital words beside the name: Special, Original, Burned… */
export const FLAG_WORD = "text-[10px] font-extrabold uppercase tracking-widest";
/** The white frame around the artwork. */
export const ARTWORK_FRAME =
  "overflow-hidden rounded-[18px] border-[5px] border-white bg-white shadow-[0_22px_44px_-22px_rgba(79,70,229,.65)]";

/**
 * Back to the page the visitor came from on this site, or to `fallback`
 * when this is the first page of the visit: opened in a new tab, from
 * another site or a bookmark. The router numbers this visit's pages in
 * the history state from 0, and a redirect keeps the number. (The
 * browser's history length counts other sites' pages too, so it cannot
 * tell.)
 */
export function BackButton({ fallback }: { fallback: string }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => {
        const index: unknown = window.history.state?.idx;
        if (typeof index === "number" && index > 0) navigate(-1);
        else navigate(fallback);
      }}
      className={cn(PILL, "bg-white/70 text-ink hover:bg-white")}
    >
      <ArrowLeft aria-hidden="true" size={14} /> Back
    </button>
  );
}

/** The page while the collectible loads: the same layout, as placeholders. */
export function DetailLoading({
  label,
  portrait = false
}: {
  label: string;
  /** A trading card's tall frame instead of a square one. */
  portrait?: boolean;
}) {
  const bar = "animate-pulse rounded-full bg-white/80";
  return (
    <main className={SHELL}>
      <div role="status" aria-label={label} className={FRAME}>
        <div className={cn(bar, "h-8 w-20")} />
        <div className={cn(COLUMNS, "mt-5")}>
          <div
            className={cn(
              "animate-pulse rounded-[18px] border-[5px] border-white bg-white/60",
              portrait
                ? "mx-auto aspect-[2/3] w-full max-w-sm"
                : "aspect-square"
            )}
          />
          <div aria-hidden="true">
            <div className={cn(bar, "mt-1 h-3 w-24")} />
            <div className="mt-3 flex items-start justify-between gap-3">
              <div className={cn(bar, "h-10 w-3/5")} />
              <div className={cn(bar, "h-5 w-20")} />
            </div>
            <div className={cn(bar, "mt-3 h-3 w-28")} />
            <div className="mt-6 space-y-2.5">
              <div className={cn(bar, "h-3.5")} />
              <div className={cn(bar, "h-3.5")} />
              <div className={cn(bar, "h-3.5 w-2/3")} />
            </div>
            <div className="mt-9 h-5 w-20 animate-pulse rounded-full bg-line" />
            <div className="mt-4 grid grid-cols-2 gap-x-[18px] gap-y-4">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="space-y-1.5">
                  <div className="h-2.5 w-14 animate-pulse rounded-full bg-line" />
                  <div className="h-3.5 w-24 animate-pulse rounded-full bg-line/70" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

/** A full-page message: the collectible is missing or the address is wrong. */
export function DetailMessage({
  title,
  body,
  actions
}: {
  title: string;
  body: string;
  actions: ReactNode;
}) {
  return (
    <main
      className={cn(SHELL, "grid place-items-center px-6 py-14 text-center")}
    >
      <div className="max-w-sm">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full border-[5px] border-white bg-lavender/60 text-grape">
          <SearchX aria-hidden="true" size={22} />
        </span>
        <h1 className="mt-5 font-display text-[28px] leading-tight">{title}</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">{body}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {actions}
        </div>
      </div>
    </main>
  );
}

/**
 * The top of the right column: the chain (or collection) in small capitals,
 * the name, the id with its copy button, and `aside` on the right for the
 * rarity, flags or the card's place in its family.
 */
export function DetailHeader({
  chain,
  eyebrow,
  name,
  subtitle,
  muted = false,
  id,
  aside,
  beside = false
}: {
  /** Beside a small artwork on phones: smaller name, aside under it. */
  beside?: boolean;
  chain?: DisplayChainId;
  eyebrow: string;
  name: string;
  /** A line under the name, such as a card's own name under its number. */
  subtitle?: string;
  /** A placeholder name, shown softer. */
  muted?: boolean;
  id: { display: string; value: string; label: string };
  aside?: ReactNode;
}) {
  const long = name.length > 16;
  return (
    <>
      <p className="mt-1 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[.14em] text-grape">
        {chain && (
          <ChainLogo chainId={chain} className="h-3.5 w-3.5 shrink-0" />
        )}
        {eyebrow}
      </p>
      <div
        className={cn(
          "mt-2 flex items-start justify-between gap-x-3 gap-y-2",
          (long || beside) && "flex-wrap",
          beside && "md:flex-nowrap"
        )}
      >
        <div className="min-w-0">
          <h1
            className={cn(
              "break-words font-display leading-none",
              beside
                ? "text-[24px] sm:text-[32px] md:text-[40px]"
                : long
                  ? "text-[26px] sm:text-[30px]"
                  : "text-[32px] sm:text-[40px]",
              muted && "text-ink/60"
            )}
          >
            {name}
          </h1>
          {subtitle && (
            <p className="mt-1.5 break-words text-lg font-extrabold leading-tight text-ink">
              {subtitle}
            </p>
          )}
          <p className="mt-1.5 flex min-w-0 items-center gap-0.5 text-[13px] tabular-nums text-muted">
            <span className="truncate" title={id.value}>
              {id.display}
            </span>
            <CopyButton value={id.value} label={id.label} />
          </p>
        </div>
        {aside && (
          <div
            className={cn(
              "ml-auto shrink-0 pt-3 text-right",
              beside &&
                "max-md:ml-0 max-md:w-full max-md:pt-0 max-md:text-left max-md:[&_ul]:items-start"
            )}
          >
            {aside}
          </div>
        )}
      </div>
    </>
  );
}

/** Small capital words, one per line, under the aside's main value. */
export function Flags({
  flags
}: {
  flags: (
    false | null | undefined | { key: string; label: ReactNode; tone: string }
  )[];
}) {
  const shown = flags.filter(
    (flag): flag is { key: string; label: ReactNode; tone: string } =>
      Boolean(flag)
  );
  if (shown.length === 0) return null;
  return (
    <ul className="mt-1.5 flex flex-col items-end gap-1">
      {shown.map((flag) => (
        <li
          key={flag.key}
          className={cn("flex items-center gap-1", flag.tone, FLAG_WORD)}
        >
          {flag.label}
        </li>
      ))}
    </ul>
  );
}

export type Fact = {
  label: string;
  value: ReactNode;
  /** A chain the value names, drawn with its logo. */
  chain?: DisplayChainId;
};

/** Facts as label over value, two to a row, with a rule under each. */
export function Facts({ facts }: { facts: readonly Fact[] }) {
  return (
    <dl className="mt-2 grid grid-cols-2 gap-x-[18px]">
      {facts.map((fact) => (
        <div key={fact.label} className="min-w-0 border-b border-ink/10 py-2">
          <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">
            {fact.label}
          </dt>
          <dd className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm font-bold tabular-nums text-ink [overflow-wrap:anywhere]">
            {fact.chain && (
              <ChainLogo
                chainId={fact.chain}
                className="h-3.5 w-3.5 shrink-0 self-center"
              />
            )}
            {fact.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export type DetailTab<T extends string> = {
  id: T;
  label: string;
  Icon: LucideIcon;
  /** A count beside the label, such as active orders. */
  badge?: ReactNode;
};

/** Folder tabs that split the page into its sections. */
export function DetailTabs<T extends string>({
  tabs,
  tab,
  onChange,
  idPrefix,
  label
}: {
  tabs: readonly DetailTab<T>[];
  tab: T;
  onChange: (tab: T) => void;
  /** Ids are `${idPrefix}-tab-${id}`, panels `${idPrefix}-panel-${id}`. */
  idPrefix: string;
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="mt-5 flex gap-1 border-b border-ink/15 [container-type:inline-size]"
      onKeyDown={(event) => {
        // Arrow keys move between the tabs, as in any tab list.
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        const index = tabs.findIndex((entry) => entry.id === tab);
        const step = event.key === "ArrowRight" ? 1 : -1;
        const next = tabs[(index + step + tabs.length) % tabs.length];
        onChange(next.id);
        document.getElementById(`${idPrefix}-tab-${next.id}`)?.focus();
      }}
    >
      {tabs.map((entry) => {
        const selected = tab === entry.id;
        return (
          <button
            key={entry.id}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${entry.id}`}
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel-${entry.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(entry.id)}
            className={cn(
              "-mb-px flex h-10 items-center gap-1.5 whitespace-nowrap rounded-t-xl border px-2.5 text-sm font-bold [@container_(min-width:400px)]:px-4",
              FOCUS,
              selected
                ? "border-ink/15 border-b-white bg-white text-ink"
                : "border-transparent text-muted hover:text-ink"
            )}
          >
            <entry.Icon
              aria-hidden="true"
              size={15}
              className="[@container_(max-width:300px)]:hidden"
            />
            {entry.label}
            {entry.badge}
          </button>
        );
      })}
    </div>
  );
}

/** The panel a tab controls. */
export function DetailPanel({
  idPrefix,
  id,
  children
}: {
  idPrefix: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <div
      role="tabpanel"
      id={`${idPrefix}-panel-${id}`}
      aria-labelledby={`${idPrefix}-tab-${id}`}
    >
      {children}
    </div>
  );
}

/** Explorer, metadata and marketplace links at the foot of the column. */
export function DetailLinks({
  links
}: {
  links: (false | null | undefined | "" | { label: string; href: string })[];
}) {
  return (
    <p className="mt-6 flex flex-wrap gap-3.5 text-[13px]">
      {links.map(
        (link) =>
          link && (
            <a
              key={link.label}
              href={link.href}
              target="_blank"
              rel="noreferrer"
              className={cn(PLAIN_LINK, "inline-flex items-center gap-1")}
            >
              {link.label} <ExternalLink aria-hidden="true" size={12} />
            </a>
          )
      )}
    </p>
  );
}

/**
 * Rarity points with a line underneath that grows with the level. The
 * decimal part is set smaller so it is not read as thousands. `raw` shows
 * the uncapped points under a capped value.
 */
export function RarityPoints({
  points,
  raw
}: {
  points: string | null;
  raw?: string | null;
}) {
  const level = cardRarityLevel(points);
  if (points === null || level === null) return null;
  const [whole, fraction] = formatDecimal(points, 3).split(".");
  return (
    <>
      <p
        title={`Rarity level ${level} of 8`}
        className="relative inline-block whitespace-nowrap pb-1.5 text-lg font-extrabold leading-none tabular-nums text-ink"
      >
        {whole}
        {fraction && <span className="text-xs font-bold">.{fraction}</span>}
        <abbr
          title="Rarity points"
          className="ml-1 text-[11px] font-bold text-muted no-underline"
        >
          RP
        </abbr>
        <span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-ink/10"
        >
          <span
            className="block h-full rounded-full bg-ink"
            style={{ width: `${(level / 8) * 100}%` }}
          />
        </span>
        <span className="sr-only">, level {level} of 8</span>
      </p>
      {raw && (
        <p className="mt-1 text-[11px] tabular-nums text-muted">
          Capped · raw {formatDecimal(raw, 3)}
        </p>
      )}
    </>
  );
}
