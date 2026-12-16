import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode
} from "react";
import {
  Ban,
  Check,
  ChevronDown,
  Search,
  SlidersHorizontal,
  TriangleAlert,
  X
} from "lucide-react";

import { ChainLogo } from "@/components/ui/ChainLogo";
import {
  selectCollectionChains,
  type CollectionChain,
  type CollectionFilters
} from "@/lib/collectionBrowserFilters";
import { formatInteger } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CategoricalTraitFacet } from "@/lib/yunipalsIndexer";
import {
  activeFilters,
  availableFlags,
  chainLabel,
  chainSelected,
  findFacet,
  flagCount,
  isFlagOn,
  RARITY_LEVELS,
  resetFilters,
  scopeChains,
  selectedLevel,
  selectedValues,
  showsCounts,
  swatch,
  toggleChain,
  toggleFlag,
  toggleTraitValue,
  type ActiveFilter,
  type FilterState
} from "./model";
import {
  anyPossible,
  chainPossible,
  clashes,
  clashSentences,
  narrowedBy,
  possibleIn,
  type Clash
} from "./rules";
import { photoCell, SWATCH_PHOTOS, traitPhoto } from "./traitPhotos";
import { groupByVersion } from "./versions";

export const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-badge";

/** A rounded control: a filter button, a chip, a segment. */
export const PILL = cn(
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-bold transition",
  FOCUS
);
export const PILL_OFF = "border-line bg-white text-ink hover:border-ink/30";
export const PILL_ON = "border-ink bg-ink text-white";

/** A count, or a dash while it loads. */
export function count(value: number | undefined) {
  return value === undefined ? "–" : formatInteger(value);
}

/** A picked choice that cannot match with the others. */
export const CLASH = "border-amber-400 bg-amber-50 text-amber-950";

/**
 * Values the other choices rule out, folded under one row that says why:
 * "Not with Ghost Unidragon · 7". They stay pickable.
 */
export function RuledOut({
  count: ruled,
  by,
  children
}: {
  count: number;
  /** The choices that rule them out, said briefly. */
  by: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (ruled === 0) return null;
  return (
    <div className="mt-2 border-t border-dashed border-line pt-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className={cn(
          "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-bold text-muted hover:bg-line/40",
          FOCUS
        )}
      >
        <Ban aria-hidden="true" size={13} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">Not with {by}</span>
        <span className="shrink-0 tabular-nums">{ruled}</span>
        <ChevronDown
          aria-hidden="true"
          size={14}
          className={cn("shrink-0 transition", open && "rotate-180")}
        />
      </button>
      {open && (
        <div id={id} className="mt-1">
          <p className="mb-1.5 px-2 text-[11px] text-muted">
            No Yunipal can have these with your other choices.
          </p>
          {children}
        </div>
      )}
    </div>
  );
}

/**
 * A value as a patch: a piece of a real Yunipal where the trial has one (a
 * Color's body, a Type's head), otherwise a drawn colour. Its size and shape
 * come from `className`; `children` sit on top.
 */
export function TraitPatch({
  traitType = "Color",
  value,
  className,
  children
}: {
  traitType?: string;
  value: string;
  className?: string;
  children?: ReactNode;
}) {
  const photo = traitPhoto(traitType, value);
  return (
    <span
      className={cn(
        "relative grid shrink-0 place-items-center overflow-hidden",
        className
      )}
      style={photo ? undefined : { background: swatch(value) }}
    >
      {photo && (
        // A square cell of the picture sheet, as large as the patch's longer
        // side and centred, so it covers the patch whatever its shape.
        <span aria-hidden className="absolute inset-0 [container-type:size]">
          <span
            className="absolute left-1/2 top-1/2 aspect-square w-[max(100cqw,100cqh)] -translate-x-1/2 -translate-y-1/2 bg-no-repeat"
            style={photoCell(photo)}
          />
        </span>
      )}
      {children && <span className="relative">{children}</span>}
    </span>
  );
}

/** Lists longer than this get a search box. */
const SEARCH_FROM = 12;

/** The phone's one button into every filter, with how many are on. */
export function FiltersButton({
  chosen,
  onClick
}: {
  chosen: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      className={cn(PILL, chosen ? PILL_ON : PILL_OFF)}
    >
      <SlidersHorizontal aria-hidden="true" size={14} />
      Filters
      {chosen > 0 && (
        <span className="grid h-5 min-w-5 place-items-center rounded-full bg-white px-1 text-[10px] font-black text-ink">
          {chosen}
        </span>
      )}
    </button>
  );
}

/* Popover ---------------------------------------------------------------- */

/** A button that opens a panel under it; outside clicks and Escape close it. */
export function Popover({
  label,
  active = 0,
  children,
  width = "w-80",
  panelClassName,
  name,
  badge = true
}: {
  label: ReactNode;
  /** The panel's name, where the label is more than text. */
  name?: string;
  /** How many values are selected inside; shown on the button. */
  active?: number;
  /** Off where the label itself names the choice. */
  badge?: boolean;
  children: (close: () => void) => ReactNode;
  width?: string;
  panelClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  // How far the panel moves left to stay on screen, under a button near
  // the right edge.
  const [shift, setShift] = useState(0);

  useLayoutEffect(() => {
    if (!open || !panel.current) return setShift(0);
    const margin = 16;
    const { left, width } = panel.current.getBoundingClientRect();
    const start = left - shift;
    const over = start + width - (window.innerWidth - margin);
    setShift(over > 0 ? -Math.min(over, start - margin) : 0);
    // Measured once per opening; the panel keeps its place while open.
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Pointer events, not mouse ones: iOS sends no mouse events for a tap
    // on plain page background.
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Element;
      if (root.current?.contains(target)) return;
      // A dropdown or dialog opened from inside the panel is part of it,
      // even where it is drawn elsewhere in the page.
      if (target.closest?.("[data-radix-popper-content-wrapper], dialog"))
        return;
      keepTyped();
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Escape in a dialog or dropdown opened from the panel closes that.
      if (
        (event.target as Element).closest?.(
          "dialog, [data-radix-popper-content-wrapper]"
        )
      )
        return;
      close();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  /**
   * A number typed in the panel applies when its field is left. Leave it
   * before the panel goes, so closing keeps what was typed.
   */
  function keepTyped() {
    const active = document.activeElement;
    if (active instanceof HTMLElement && panel.current?.contains(active))
      active.blur();
  }

  /**
   * Closed from inside, focus goes back to the button, not the page. It
   * waits for the panel to go: a dialog opened from it may still hold focus.
   */
  function close() {
    keepTyped();
    setOpen(false);
    window.requestAnimationFrame(() => button.current?.focus());
  }

  return (
    <div
      ref={root}
      className="relative shrink-0"
      onBlur={(event) => {
        // Focus moving on from the menu by keyboard closes it. A click
        // elsewhere is handled above; a dropdown or dialog opened from the
        // panel keeps it open, as there.
        const next = event.relatedTarget as Element | null;
        if (
          !open ||
          !next ||
          root.current?.contains(next) ||
          next.closest("[data-radix-popper-content-wrapper], dialog")
        )
          return;
        setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
        className={cn(PILL, active ? PILL_ON : PILL_OFF)}
      >
        {label}
        {badge && active > 0 && (
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-white px-1 text-[10px] font-black text-ink">
            {active}
          </span>
        )}
        <ChevronDown
          aria-hidden="true"
          size={14}
          className={cn("transition", open && "rotate-180")}
        />
      </button>
      {open && (
        <div
          ref={panel}
          id={id}
          style={shift ? { left: shift } : undefined}
          role="group"
          aria-label={name ?? (typeof label === "string" ? label : undefined)}
          className={cn(
            "absolute left-0 top-full z-30 mt-2 max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-white p-3 shadow-cardHover",
            width,
            panelClassName
          )}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}

/* Value list -------------------------------------------------------------- */

/**
 * Every value of one trait to tick, most common first, in a list that
 * scrolls. Long lists get a search box above them. Types can come grouped by
 * version instead, in the research's order.
 */
export function ValueList({
  facet,
  selected,
  onToggle,
  byVersion = false,
  possible = () => true,
  ruledOutBy = "your other filters",
  limit,
  counts = true
}: {
  facet: CategoricalTraitFacet | undefined;
  selected: readonly string[];
  onToggle: (value: string) => void;
  byVersion?: boolean;
  /** Whether a value can still match the other choices. */
  possible?: (value: string) => boolean;
  /** What rules values out, for the folded row. */
  ruledOutBy?: string;
  /** Off where the counts are not for these cards. */
  counts?: boolean;
  limit?: number;
}) {
  const [search, setSearch] = useState("");
  const all = useMemo(
    () =>
      (facet?.values ?? [])
        .filter((item) => item.value !== "None")
        .sort((a, b) =>
          counts ? b.count - a.count : a.value.localeCompare(b.value)
        ),
    [facet, counts]
  );
  if (!facet)
    return (
      <div className="space-y-2" aria-label="Loading values">
        {[0, 1, 2, 3].map((index) => (
          <div
            key={index}
            className="h-7 animate-pulse rounded-lg bg-line/60"
          />
        ))}
      </div>
    );
  const term = search.trim().toLowerCase();
  const shown = term
    ? all.filter((item) => item.value.toLowerCase().includes(term))
    : all;
  // Picked values stay in place even when they clash, so they can be unticked.
  const open = shown.filter(
    (item) => possible(item.value) || selected.includes(item.value)
  );
  const out = shown.filter((item) => !open.includes(item));
  const atLimit = limit !== undefined && selected.length >= limit;
  const valueRow = (item: { value: string; count: number }) => {
    const checked = selected.includes(item.value);
    const clash = checked && !possible(item.value);
    return (
      <li key={item.value}>
        <label
          title={clash ? `Not with ${ruledOutBy}` : undefined}
          className={cn(
            "flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm",
            clash
              ? "bg-amber-50 ring-1 ring-amber-300"
              : checked
                ? "bg-lavender/40"
                : "hover:bg-line/40"
          )}
        >
          <input
            type="checkbox"
            checked={checked}
            disabled={!checked && atLimit}
            onChange={() => onToggle(item.value)}
            className="h-4 w-4 shrink-0 rounded accent-ink"
          />
          {traitPhoto(facet.traitType, item.value) && (
            <TraitPatch
              traitType={facet.traitType}
              value={item.value}
              className="h-7 w-7 rounded-md ring-1 ring-ink/10"
            />
          )}
          <span className="min-w-0 flex-1 truncate font-semibold text-ink">
            {item.value}
          </span>
          {clash && (
            <TriangleAlert
              aria-label="Clashes with your other filters"
              size={13}
              className="shrink-0 text-amber-600"
            />
          )}
          {counts && (
            <span className="shrink-0 text-xs tabular-nums text-muted">
              {formatInteger(item.count)}
            </span>
          )}
        </label>
      </li>
    );
  };
  const groups = byVersion
    ? groupByVersion(open, (item) => item.value)
    : [{ name: undefined as string | undefined, items: open }];
  return (
    <div>
      {atLimit && (
        <p role="status" className="mb-2 text-xs text-muted">
          Choose up to {limit} values per trait.
        </p>
      )}
      {all.length > SEARCH_FROM && (
        <label className="relative mb-2 block">
          <span className="sr-only">Search {facet.traitType}</span>
          <Search
            aria-hidden="true"
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={`Search ${all.length} ${facet.traitType.toLowerCase()} values`}
            className="h-9 w-full rounded-xl border border-line pl-9 pr-3 text-sm outline-none focus:border-badge focus:ring-2 focus:ring-badge/20"
          />
        </label>
      )}
      <ul className="-mx-1 max-h-72 overflow-y-auto">
        {groups.map((group) => [
          group.name && (
            <li
              key={`version-${group.name}`}
              role="presentation"
              className="sticky top-0 z-10 bg-white px-2 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-muted"
            >
              {group.name}
            </li>
          ),
          ...group.items.map((item) => valueRow(item))
        ])}
        {shown.length === 0 && (
          <li className="px-2 py-3 text-sm text-muted">
            Nothing matches “{search}”.
          </li>
        )}
      </ul>
      <RuledOut count={out.length} by={ruledOutBy}>
        <ul className="-mx-1 max-h-48 overflow-y-auto opacity-70">
          {out.map((item) => valueRow(item))}
        </ul>
      </RuledOut>
    </div>
  );
}

/** Every colour as a swatch to tap, most common first, in a grid that scrolls. */
export function ColorSwatches({ state }: { state: FilterState }) {
  const facet = findFacet(state.facets, "Color");
  const selected = selectedValues(state.filters, "Color");
  const values = (facet?.values ?? [])
    .filter((item) => item.value !== "None")
    .sort((a, b) => b.count - a.count);
  const possible = possibleIn(state.filters, "Color");
  const open = values.filter(
    (item) => possible(item.value) || selected.includes(item.value)
  );
  const out = values.filter((item) => !open.includes(item));
  if (!facet)
    return (
      <div className="grid grid-cols-5 gap-2" aria-label="Loading colors">
        {Array.from({ length: 10 }, (_, index) => (
          <div
            key={index}
            className="h-11 w-full animate-pulse rounded-lg bg-line/60"
          />
        ))}
      </div>
    );
  const limit = state.offer?.traitLimit;
  const atLimit = limit !== undefined && selected.length >= limit;
  const swatchButton = (item: { value: string; count: number }) => {
    const on = selected.includes(item.value);
    const clash = on && !possible(item.value);
    return (
      <button
        key={item.value}
        type="button"
        aria-pressed={on}
        disabled={!on && atLimit}
        title={`${item.value}${showsCounts(state) ? ` · ${formatInteger(item.count)}` : ""}${SWATCH_PHOTOS[item.value]?.from ? ` · from ${SWATCH_PHOTOS[item.value].from}` : ""}${clash ? " · Not with your other filters" : ""}`}
        onClick={() =>
          state.setFilters(toggleTraitValue(state.filters, "Color", item.value))
        }
        className={cn(
          "flex flex-col items-center gap-1 rounded-xl p-1 disabled:opacity-50",
          clash && "bg-amber-50 ring-1 ring-amber-300",
          FOCUS
        )}
      >
        <TraitPatch
          value={item.value}
          className={cn(
            "h-11 w-full rounded-lg ring-1 ring-ink/15 transition",
            on && "ring-[3px] ring-ink ring-offset-2"
          )}
        >
          {on && (
            <Check
              aria-hidden="true"
              size={16}
              className="text-white drop-shadow"
            />
          )}
        </TraitPatch>
        <span className="w-full truncate text-center text-[10px] font-semibold text-ink">
          {item.value}
        </span>
      </button>
    );
  };
  return (
    <div>
      {atLimit && (
        <p role="status" className="mb-2 text-xs text-muted">
          Choose up to {limit} values per trait.
        </p>
      )}
      <div
        role="group"
        aria-label="Color"
        className="-mx-1 grid max-h-72 grid-cols-5 gap-1 overflow-y-auto"
      >
        {open.map(swatchButton)}
      </div>
      <RuledOut count={out.length} by={narrowedBy(state.filters, "Color")}>
        <div
          role="group"
          aria-label="Colors ruled out"
          className="-mx-1 grid max-h-40 grid-cols-5 gap-1 overflow-y-auto opacity-60"
        >
          {out.map(swatchButton)}
        </div>
      </RuledOut>
    </div>
  );
}

/* Chips of the filters in use ---------------------------------------------- */

export function ActiveChips({
  state,
  className,
  clearAll = true,
  inSheet = false,
  oneLine = false,
  chipsOf = activeFilters,
  reset = resetFilters
}: {
  state: FilterState;
  className?: string;
  /** Off where another "Clear all" button sits nearby. */
  clearAll?: boolean;
  /** One row that swipes, over a phone sheet's buttons. */
  inSheet?: boolean;
  /**
   * One row that swipes, with a clash explained under it: a phone's bar
   * keeps the row's place, so choosing a filter adds no line.
   */
  oneLine?: boolean;
  /** The chips of a filter profile; the OG profile's by default. */
  chipsOf?: (
    filters: CollectionFilters,
    chains?: readonly CollectionChain[]
  ) => ActiveFilter[];
  reset?: (filters: CollectionFilters) => CollectionFilters;
}) {
  const chips = chipsOf(state.filters, state.chains);
  // The rules are the OG profile's: other profiles' chips never clash.
  const found: Clash[] =
    chipsOf === activeFilters ? clashes(state.filters) : [];
  const clashOf = (key: string) =>
    found.find((clash) => clash.chip.key === key);
  const sentences = clashSentences(found);
  if (chips.length === 0) return null;
  const swipes = inSheet || oneLine;
  const note = sentences.length > 0 && (
    <p
      role="status"
      className="flex basis-full items-start gap-1.5 text-xs font-semibold text-amber-800"
    >
      <TriangleAlert aria-hidden="true" size={13} className="mt-px shrink-0" />
      <span>
        {sentences[0]}
        {sentences.length > 1 && ` (and ${sentences.length - 1} more)`}. No
        Yunipal has these together: remove one of the marked filters.
      </span>
    </p>
  );
  const row = (
    <div
      className={cn(
        "flex items-center gap-1.5",
        swipes
          ? "flex-nowrap overflow-x-auto pb-1 [scrollbar-width:none] [&>*]:shrink-0 [&>*]:whitespace-nowrap"
          : "flex-wrap",
        !oneLine && className
      )}
      aria-label="Filters in use"
    >
      {chips.map((chip) => {
        const clash = clashOf(chip.key);
        const why = clash
          ? `Can’t go with ${clash.with?.label ?? "your other filters"}`
          : undefined;
        return (
          <button
            key={chip.key}
            type="button"
            onClick={() => state.setFilters(chip.remove(state.filters))}
            aria-label={`${chip.removeLabel ?? `Remove ${chip.label}`}${why ? `. ${why}` : ""}`}
            title={why}
            className={cn(
              "inline-flex h-7 items-center gap-1 rounded-full pl-3 pr-2 text-xs font-bold",
              clash
                ? "bg-amber-100 text-amber-950 ring-1 ring-amber-300 hover:bg-amber-200"
                : "bg-ink/[.06] text-ink hover:bg-ink/10",
              clash && "pl-2",
              FOCUS
            )}
          >
            {clash && (
              <TriangleAlert
                aria-hidden="true"
                size={12}
                className="text-amber-600"
              />
            )}
            {chip.label}
            <X aria-hidden="true" size={12} />
          </button>
        );
      })}
      {clearAll && (
        <button
          type="button"
          onClick={() => state.setFilters(reset(state.filters))}
          className={cn(
            "h-7 rounded-full px-2 text-xs font-bold text-muted underline underline-offset-2 hover:text-ink",
            FOCUS
          )}
        >
          Clear all
        </button>
      )}
      {!swipes && note}
    </div>
  );
  if (!oneLine) return row;
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      {row}
      {note}
    </div>
  );
}

/* Chains ------------------------------------------------------------------ */

/** Chains as a row of toggles; none selected means every chain. */
export function ChainToggles({
  state,
  compact = false
}: {
  state: FilterState;
  compact?: boolean;
}) {
  const { filters, setFilters } = state;
  return (
    <div role="group" aria-label="Chains" className="flex flex-wrap gap-1.5">
      <button
        type="button"
        aria-pressed={filters.chains.length === 0}
        onClick={() => setFilters(selectCollectionChains(filters, []))}
        className={cn(
          PILL,
          compact && "h-8 px-3",
          filters.chains.length === 0 ? PILL_ON : PILL_OFF
        )}
      >
        All chains
      </button>
      {scopeChains(state).map((chain) => {
        const on = chainSelected(filters, chain);
        const can = chainPossible(filters, chain);
        return (
          <button
            key={chain}
            type="button"
            aria-pressed={on}
            title={can ? undefined : `Not with ${narrowedBy(filters, "chain")}`}
            onClick={() =>
              setFilters(toggleChain(filters, chain, scopeChains(state)))
            }
            className={cn(
              PILL,
              compact && "h-8 px-3",
              on ? (can ? PILL_ON : CLASH) : PILL_OFF,
              !can && !on && "border-dashed text-ink/45"
            )}
          >
            <ChainLogo chainId={chain} className="h-3.5 w-3.5" />
            {chainLabel(chain)}
          </button>
        );
      })}
    </div>
  );
}

/* Flags ------------------------------------------------------------------- */

/**
 * Special, First edition, Glitter… as switches with how many have each.
 * `hide` leaves some out, by flag id.
 */
export function FlagSwitches({
  state,
  hide = []
}: {
  state: FilterState;
  hide?: readonly string[];
}) {
  const flags = availableFlags(state.facets).filter(
    (flag) => !hide.includes(flag.id)
  );
  return (
    <ul className="space-y-1">
      {flags.map((flag) => {
        const on = isFlagOn(flag, state.filters);
        const facet = findFacet(state.facets, flag.traitType);
        const can =
          !facet ||
          anyPossible(state.filters, flag.traitType, flag.values(facet));
        return (
          <li key={flag.id}>
            <button
              type="button"
              role="switch"
              aria-checked={on}
              onClick={() =>
                state.setFilters(toggleFlag(flag, state.filters, state.facets))
              }
              className={cn(
                "flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-line/40",
                FOCUS
              )}
            >
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    "block text-sm font-bold",
                    can ? "text-ink" : on ? "text-amber-900" : "text-ink/45"
                  )}
                >
                  {flag.label}
                </span>
                <span
                  className={cn(
                    "block text-xs",
                    !can && on ? "text-amber-800" : "text-muted"
                  )}
                >
                  {can
                    ? `${flag.hint} · ${count(flagCount(flag, state.facets))}`
                    : `Not with ${narrowedBy(state.filters, flag.traitType)}`}
                </span>
              </span>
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
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/* Rarity ------------------------------------------------------------------ */

/** The eight rarity levels as rungs to pick, rarest first. */
export function LevelPicker({ state }: { state: FilterState }) {
  const { filters, setFilters } = state;
  const current = selectedLevel(filters);
  return (
    <div role="group" aria-label="Rarity level" className="space-y-1">
      {RARITY_LEVELS.map((level) => {
        const on = current?.level === level.level;
        return (
          <button
            key={level.level}
            type="button"
            aria-pressed={on}
            onClick={() =>
              setFilters(
                on
                  ? { ...filters, rarityMin: "", rarityMax: "" }
                  : {
                      ...filters,
                      rarityMode: "capped",
                      rarityMin: level.min ? String(level.min) : "",
                      rarityMax: level.max ?? ""
                    }
              )
            }
            className={cn(
              "flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm transition",
              FOCUS,
              on
                ? "border-ink bg-ink text-white"
                : "border-line bg-white text-ink hover:border-ink/30"
            )}
          >
            <span className="flex w-16 shrink-0 items-center gap-0.5">
              {Array.from({ length: 8 }, (_, index) => (
                <span
                  key={index}
                  aria-hidden="true"
                  className={cn(
                    "h-2.5 w-1.5 rounded-sm",
                    index < level.level
                      ? on
                        ? "bg-white"
                        : "bg-ink"
                      : on
                        ? "bg-white/25"
                        : "bg-ink/10"
                  )}
                />
              ))}
            </span>
            <span className="flex-1 font-bold">
              Level {level.level}
              <span
                className={cn(
                  "ml-1.5 font-semibold",
                  on ? "text-white/70" : "text-muted"
                )}
              >
                {level.label} RP
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Rarity points as the servers read them: digits, and a decimal part. */
const POINTS = /^\d{1,80}(?:\.\d{1,30})?$/;

/**
 * Rarity points between two numbers, capped as the leaderboard scores them
 * or raw from the metadata. A level above sets a capped range too.
 */
export function RarityRange({ state }: { state: FilterState }) {
  const { filters, setFilters } = state;
  const [min, setMin] = useState(filters.rarityMin);
  const [max, setMax] = useState(filters.rarityMax);
  useEffect(() => setMin(filters.rarityMin), [filters.rarityMin]);
  useEffect(() => setMax(filters.rarityMax), [filters.rarityMax]);
  // Keep the API's inclusive decimal bound out of the editable field.
  const presetMax = selectedLevel(filters)?.max;
  const showPreset = presetMax && max === presetMax;
  const mode = filters.rarityMode;
  const raw = state.offer?.rawRarity ?? true;
  const [error, setError] = useState("");
  const errorId = useId();

  function apply(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    let low = min.trim();
    let high = max.trim();
    // A number field also takes "1e3" or ".5", which no server reads.
    if (![low, high].every((value) => !value || POINTS.test(value))) {
      setError("Enter rarity points as plain numbers, such as 120 or 120.5.");
      return;
    }
    setError("");
    if (low && high && Number(low) > Number(high)) [low, high] = [high, low];
    if (low === filters.rarityMin && high === filters.rarityMax) return;
    setFilters({ ...filters, rarityMin: low, rarityMax: high });
  }

  const input =
    "w-full rounded-xl border border-line px-3 py-2 text-sm font-semibold text-ink outline-none placeholder:text-muted/60 focus:border-ink focus:ring-2 focus:ring-ink/15";
  return (
    <form onSubmit={apply} aria-label="Rarity points">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-ink">Rarity points</span>
        {raw && (
          <div
            role="group"
            aria-label="Rarity score type"
            className="grid grid-cols-2 rounded-full bg-line/50 p-0.5"
          >
            {(["capped", "raw"] as const).map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={mode === item}
                onClick={() =>
                  mode !== item &&
                  setFilters({
                    ...filters,
                    rarityMode: item,
                    rarityMin: "",
                    rarityMax: ""
                  })
                }
                className={cn(
                  "rounded-full px-2.5 py-1 text-[11px] font-extrabold transition",
                  FOCUS,
                  mode === item
                    ? "bg-white text-ink shadow-sm"
                    : "text-muted hover:text-ink"
                )}
              >
                {item === "capped" ? "Capped" : "Raw"}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="mt-1 text-xs text-muted">
        {mode === "capped"
          ? "Capped points match leaderboard scoring."
          : "Raw points use the uncapped metadata score."}
      </p>
      <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <label>
          <span className="sr-only">Minimum {mode} rarity points</span>
          <input
            type="number"
            min={0}
            step="any"
            value={min}
            onChange={(event) => setMin(event.target.value)}
            onBlur={() => apply()}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            placeholder="Min"
            className={input}
          />
        </label>
        <span className="text-xs font-bold text-muted">to</span>
        <label>
          <span className="sr-only">Maximum {mode} rarity points</span>
          <input
            type="number"
            min={0}
            step="any"
            value={showPreset ? "" : max}
            onChange={(event) => setMax(event.target.value)}
            onBlur={() => apply()}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            placeholder={
              showPreset ? `Below ${formatInteger(Number(presetMax))}` : "Max"
            }
            className={input}
          />
        </label>
      </div>
      {error && (
        <p id={errorId} role="alert" className="mt-2 text-xs text-red-700">
          {error}
        </p>
      )}
      <button type="submit" className="sr-only">
        Apply rarity range
      </button>
    </form>
  );
}

/** Whether a Yunipal's metadata has loaded, where the page counts it. */
export function MetadataChoice({ state }: { state: FilterState }) {
  const { filters, setFilters, metadata } = state;
  if (!metadata) return null;
  const options = [
    {
      value: "all",
      label: "All",
      count: metadata.available + metadata.missing
    },
    { value: "available", label: "Available", count: metadata.available },
    { value: "missing", label: "Missing", count: metadata.missing }
  ] as const;
  return (
    <div>
      <h3 className="text-sm font-bold text-ink">Metadata</h3>
      <p className="mb-2 text-xs text-muted">
        Whether its traits and artwork have loaded
      </p>
      <div
        role="group"
        aria-label="Metadata"
        className="flex flex-wrap gap-1.5"
      >
        {options.map((option) => {
          const on = filters.metadata === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={on}
              onClick={() => setFilters({ ...filters, metadata: option.value })}
              className={cn(PILL, "h-8 px-3", on ? PILL_ON : PILL_OFF)}
            >
              {option.label}
              <span
                className={cn(
                  "text-xs tabular-nums",
                  on ? "text-white/70" : "text-muted"
                )}
              >
                {formatInteger(option.count)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
