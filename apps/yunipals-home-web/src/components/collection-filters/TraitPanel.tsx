import { useMemo, useState, type ReactNode } from "react";
import { Search, Sparkles } from "lucide-react";

import { ChainLogo } from "@/components/ui/ChainLogo";
import { Select, SelectItem } from "@/components/ui/select";
import {
  clearMarketFilters,
  hasMarketFilters,
  selectCollectionChains,
  type CollectionFilters
} from "@/lib/collectionBrowserFilters";
import { formatInteger } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  availableFlags,
  FLAGS,
  CHAIN_TRAITS,
  chainLabel,
  flagCount,
  toggleFlag,
  chainOfValue,
  facetTotal,
  FLAG_TRAITS,
  findFacet,
  isFlagOn,
  marketLabel,
  offers,
  rarityLabel,
  scopeChains,
  showsCounts,
  MAIN_TRAITS,
  MORE_TRAITS,
  selectedValues,
  setTraitValues,
  share,
  toggleTraitValue,
  type FilterState
} from "./model";
import {
  ChainToggles,
  CLASH,
  TraitPatch,
  FlagSwitches,
  FOCUS,
  RarityRange,
  LevelPicker,
  MetadataChoice,
  PILL,
  PILL_OFF,
  PILL_ON,
  RuledOut
} from "./parts";
import {
  SHORTCUTS,
  shortcutCount,
  shortcutHint,
  shortcutOn,
  toggleShortcut
} from "./shortcuts";
import { anyPossible, chainPossible, narrowedBy, possibleIn } from "./rules";
import { PriceFilters } from "./SaleFilters";
import { SheetMenu, SheetScreen } from "./SheetMenu";
import { traitPhoto } from "./traitPhotos";
import { TypeGroups } from "./TypeGroups";
import { groupByVersion } from "./versions";

const CHAIN_TRAIT_TYPES: readonly string[] = CHAIN_TRAITS.map(
  (item) => item.traitType
);

/** Small traits shown together on the Extras page. */
const EXTRA_TRAITS = [
  { traitType: "Sound", title: "Sound", hint: "The music it moves to" },
  { traitType: "Variant", title: "Variant", hint: "Special animated versions" }
] as const;
const EXTRA_TRAIT_TYPES: readonly string[] = EXTRA_TRAITS.map(
  (item) => item.traitType
);

/** The phone's first screen: a menu of Shortcuts and every trait. */
export const MENU = "Menu";

/** Yes/no extras switched straight from the menu, not from a page. */
const MENU_FLAGS = ["first-edition", "glitter", "airdrop"];

/**
 * Chain-naming traits are shown inside "Chain", and Sound and Variant inside
 * "Extras", not as entries of their own.
 */
const PANES = [
  "Shortcuts",
  ...MAIN_TRAITS,
  "Rarity",
  "Extras",
  "Chain",
  "Price",
  ...MORE_TRAITS.filter(
    (name) =>
      !CHAIN_TRAIT_TYPES.includes(name) && !EXTRA_TRAIT_TYPES.includes(name)
  )
];

/**
 * Every trait on the left and all its values on the right, each with its
 * count and share of the collection. The open trait is kept by the caller,
 * so a button elsewhere can open the panel on a given trait.
 */
const VALUE_ORDERS: Order[] = ["common", "rare", "name"];
type Order = "version" | "common" | "rare" | "name";
const ORDER_LABELS: Record<Order, string> = {
  version: "By version",
  common: "Most",
  rare: "Rarest",
  name: "A–Z"
};
/** A phone's sort menu has room to say more. */
const ORDER_NAMES: Record<Order, string> = {
  ...ORDER_LABELS,
  common: "Most common"
};

export function TraitPanel({
  state,
  pane: openPane,
  onPane,
  listClassName = "max-h-80",
  compact = false,
  className
}: {
  state: FilterState;
  pane: string;
  onPane: (pane: string) => void;
  /**
   * Phone layout: the tabs are one row that swipes, only the content below
   * scrolls, and the yes/no switches live in Extras.
   */
  compact?: boolean;
  /** Height of the value list, which scrolls. */
  listClassName?: string;
  className?: string;
}) {
  const { filters, setFilters, facets } = state;
  const panes = PANES.filter((name) =>
    name === "Price"
      ? Boolean(state.market)
      : offers(state, name) &&
        (["Shortcuts", "Rarity", "Extras", "Chain"].includes(name) ||
          findFacet(facets, name))
  );
  const pane = !compact && openPane === MENU ? (panes[0] ?? MENU) : openPane;
  const counts = showsCounts(state);
  const limit = state.offer?.traitLimit;
  const [search, setSearch] = useState("");
  const [order, setOrder] = useState<Order>("version");
  // A phone picks the Types' category from a menu, not a row of tabs.
  const [group, setGroup] = useState("All");
  const menuFlags = compact ? [] : MENU_FLAGS;
  // Only Types come by version; other traits fall back to most common, or
  // A–Z where the page shows no counts.
  const orders: Order[] = [
    ...(pane === "Type" ? (["version"] as const) : []),
    ...(counts ? VALUE_ORDERS : (["name"] as const))
  ];
  const sortBy: Order = orders.includes(order) ? order : orders[0];
  const facet = findFacet(facets, pane);
  const total = facet ? facetTotal(facet) : 0;
  const values = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (facet?.values ?? [])
      .filter(
        (item) =>
          item.value !== "None" && item.value.toLowerCase().includes(term)
      )
      .sort((a, b) =>
        sortBy === "name"
          ? a.value.localeCompare(b.value)
          : sortBy === "rare"
            ? a.count - b.count
            : b.count - a.count
      );
  }, [facet, search, sortBy]);
  const picked = (name: string) =>
    name === "Shortcuts"
      ? SHORTCUTS.filter((item) => shortcutOn(item, filters)).length +
        selectedValues(filters, "Glitter").length
      : name === "Price"
        ? Number(hasMarketFilters(filters))
        : name === "Rarity"
          ? Number(Boolean(filters.rarityMin || filters.rarityMax))
          : name === "Extras"
            ? availableFlags(facets).filter(
                (flag) =>
                  !menuFlags.includes(flag.id) && isFlagOn(flag, filters)
              ).length +
              Number(filters.metadata !== "all") +
              EXTRA_TRAIT_TYPES.reduce(
                (sum, item) => sum + selectedValues(filters, item).length,
                0
              )
            : name === "Chain"
              ? filters.chains.length +
                (filters.excludedChains ?? []).length +
                CHAIN_TRAIT_TYPES.reduce(
                  (sum, item) => sum + selectedValues(filters, item).length,
                  0
                )
              : selectedValues(filters, name).length;
  const selected = selectedValues(filters, pane);
  const possible = useMemo(() => possibleIn(filters, pane), [filters, pane]);
  // Picked values stay in place even when they clash, so they can be unticked.
  const open = values.filter(
    (item) => possible(item.value) || selected.includes(item.value)
  );
  const versionGroups = groupByVersion(open, (item) => item.value);
  // A search can empty the category chosen: "All" then shows the matches.
  const shownGroup = versionGroups.some((item) => item.name === group)
    ? group
    : "All";
  const searchField = (className: string) => (
    <label className={cn("relative", className)}>
      <span className="sr-only">Search {pane}</span>
      <Search
        aria-hidden="true"
        size={14}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
      />
      <input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={`Search ${values.length} values`}
        className="h-9 w-full rounded-xl border border-line pl-9 pr-3 text-sm outline-none focus:border-badge focus:ring-2 focus:ring-badge/20"
      />
    </label>
  );
  const out = values.filter((item) => !open.includes(item));
  /** What a menu row says is picked, or what it would offer. */
  const summary = (name: string) => {
    if (name === "Shortcuts") {
      const on = [
        ...SHORTCUTS.filter((item) => shortcutOn(item, filters)).map(
          (item) => item.label
        ),
        ...selectedValues(filters, "Glitter").filter(
          (value) => value !== "None"
        )
      ];
      return on.length ? on.join(", ") : "OG, Crystals, Ghost, Glitter…";
    }
    if (name === "Rarity") return rarityLabel(filters) ?? "Any rarity";
    if (name === "Price")
      return hasMarketFilters(filters)
        ? marketLabel(filters, scopeChains(state))
        : "For sale, a currency and a price range";
    if (name === "Extras") {
      const on = [
        ...availableFlags(facets)
          .filter((flag) => isFlagOn(flag, filters))
          .map((flag) => flag.label),
        ...EXTRA_TRAIT_TYPES.flatMap((item) => selectedValues(filters, item)),
        ...(filters.metadata !== "all" ? [`Metadata ${filters.metadata}`] : [])
      ];
      return on.length
        ? on.join(", ")
        : "First edition, Glitter, Airdrop, Sound…";
    }
    if (name === "Chain") {
      const on = [
        ...filters.chains.map(chainLabel),
        ...(filters.excludedChains ?? []).map(
          (chain) => `Not ${chainLabel(chain)}`
        ),
        ...CHAIN_TRAIT_TYPES.flatMap((item) => selectedValues(filters, item))
      ];
      return on.length
        ? on.join(", ")
        : scopeChains(state).length > 1
          ? "Every chain"
          : "Where it was minted and opened";
    }
    const on = selectedValues(filters, name);
    return on.length ? on.join(", ") : `Any ${name.toLowerCase()}`;
  };
  /** The filters without anything picked on one page. */
  const clearPane = (name: string): CollectionFilters => {
    if (name === "Shortcuts")
      return setTraitValues(
        SHORTCUTS.filter((item) =>
          shortcutOn(item, filters)
        ).reduce<CollectionFilters>(
          (next, item) => toggleShortcut(item, next, facets),
          filters
        ),
        "Glitter",
        []
      );
    if (name === "Rarity") return { ...filters, rarityMin: "", rarityMax: "" };
    if (name === "Price") return clearMarketFilters(filters);
    if (name === "Extras")
      return [
        ...availableFlags(facets).map((flag) => flag.traitType),
        ...EXTRA_TRAIT_TYPES
      ].reduce<CollectionFilters>(
        (next, item) => setTraitValues(next, item, []),
        { ...filters, metadata: "all" }
      );
    if (name === "Chain")
      return CHAIN_TRAIT_TYPES.reduce<CollectionFilters>(
        (next, item) => setTraitValues(next, item, []),
        selectCollectionChains(filters, [])
      );
    return setTraitValues(filters, name, []);
  };
  const valueItem = (item: { value: string; count: number }) => {
    const on = selected.includes(item.value);
    // Colours always lead with a patch; Types where the trial has a head.
    const patch = pane === "Color" || Boolean(traitPhoto(pane, item.value));
    const clash = on && !possible(item.value);
    return (
      <li key={item.value}>
        <button
          type="button"
          aria-pressed={on}
          disabled={!on && limit !== undefined && selected.length >= limit}
          title={clash ? `Not with ${narrowedBy(filters, pane)}` : undefined}
          onClick={() =>
            setFilters(toggleTraitValue(filters, pane, item.value))
          }
          className={cn(
            "relative flex w-full items-center gap-2 overflow-hidden rounded-xl border px-3 py-2 text-left text-sm disabled:opacity-50",
            FOCUS,
            clash
              ? CLASH
              : on
                ? "border-ink bg-ink text-white"
                : "border-line hover:border-ink/30"
          )}
        >
          {counts && (
            <span
              aria-hidden="true"
              className={cn(
                "absolute inset-y-0",
                patch ? "left-11" : "left-0",
                clash ? "bg-amber-100" : on ? "bg-white/10" : "bg-lavender/35"
              )}
              style={{
                width: `${Math.max(1.5, (item.count / (total || 1)) * 100)}%`
              }}
            />
          )}
          {patch && (
            // The patch fills the start of the block, its full height.
            <TraitPatch
              traitType={pane}
              value={item.value}
              className="-my-2 -ml-3 w-11 self-stretch border-r border-ink/10"
            />
          )}
          <span className="relative min-w-0 flex-1 truncate font-bold">
            {item.value}
          </span>
          {counts && (
            <span
              className={cn(
                "relative shrink-0 text-right text-[11px] tabular-nums leading-tight",
                on && !clash ? "text-white/75" : "text-muted"
              )}
            >
              {formatInteger(item.count)}
              <br />
              {share(item.count, total)}
            </span>
          )}
        </button>
      </li>
    );
  };

  const navigation = (
    <nav
      aria-label="Traits"
      className={
        compact
          ? "flex shrink-0 gap-1.5 overflow-x-auto border-b border-line px-4 pb-3 [scrollbar-width:none]"
          : "flex gap-1 overflow-x-auto border-b border-line p-2 [@container_(min-width:700px)]:flex-col [@container_(min-width:700px)]:border-b-0 [@container_(min-width:700px)]:border-r"
      }
    >
      {panes.map((name) => (
        <button
          key={name}
          type="button"
          aria-pressed={pane === name}
          onClick={() => {
            onPane(name);
            setSearch("");
            setGroup("All");
          }}
          className={cn(
            compact
              ? cn(PILL, "h-9", pane === name ? PILL_ON : PILL_OFF)
              : cn(
                  "flex shrink-0 items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-bold",
                  FOCUS,
                  pane === name
                    ? "bg-ink text-white"
                    : "text-ink hover:bg-line/40"
                )
          )}
        >
          {name}
          {picked(name) > 0 && (
            <span
              className={cn(
                "rounded-full px-1.5 text-[10px]",
                pane === name ? "bg-white text-ink" : "bg-ink text-white"
              )}
            >
              {picked(name)}
            </span>
          )}
        </button>
      ))}
      {!compact && offers(state, "Extras") && (
        <>
          <span
            aria-hidden="true"
            className="mx-1 w-px shrink-0 self-stretch bg-line [@container_(min-width:700px)]:mx-2 [@container_(min-width:700px)]:my-1 [@container_(min-width:700px)]:h-px [@container_(min-width:700px)]:w-auto"
          />
          {availableFlags(facets)
            .filter((flag) => MENU_FLAGS.includes(flag.id))
            .map((flag) => {
              const on = isFlagOn(flag, filters);
              const flagFacet = findFacet(facets, flag.traitType);
              const can =
                !flagFacet ||
                anyPossible(filters, flag.traitType, flag.values(flagFacet));
              return (
                <button
                  key={flag.id}
                  type="button"
                  role="switch"
                  aria-checked={on}
                  title={
                    can
                      ? `${flag.hint} · ${formatInteger(flagCount(flag, facets))}`
                      : `Not with ${narrowedBy(filters, flag.traitType)}`
                  }
                  onClick={() => setFilters(toggleFlag(flag, filters, facets))}
                  className={cn(
                    "flex shrink-0 items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm font-bold hover:bg-line/40",
                    can ? "text-ink" : on ? "text-amber-800" : "text-ink/45",
                    FOCUS
                  )}
                >
                  {flag.label}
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
              );
            })}
        </>
      )}
    </nav>
  );
  const body = (
    <div
      key={compact ? pane : undefined}
      className={
        compact
          ? "min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4"
          : "min-w-0 p-4"
      }
    >
      {pane === "Shortcuts" && (
        <ShortcutsPane state={state} compact={compact} />
      )}
      {pane === "Rarity" && (
        <div className="space-y-4">
          <LevelPicker state={state} />
          <div className="border-t border-line pt-4">
            <RarityRange state={state} />
          </div>
        </div>
      )}
      {pane === "Extras" && (
        <div className="space-y-5">
          <div className="-mx-2">
            <FlagSwitches state={state} hide={menuFlags} />
          </div>
          {EXTRA_TRAITS.map((trait) => (
            <TraitChips key={trait.traitType} state={state} {...trait} />
          ))}
          <MetadataChoice state={state} />
        </div>
      )}
      {pane === "Chain" && <ChainPane state={state} />}
      {pane === "Price" && <PriceFilters state={state} draft />}
      {facet && !FLAG_TRAITS.includes(pane) && (
        <>
          {compact ? (
            <div className="mb-3 space-y-2">
              {searchField("block")}
              <div className="flex gap-2">
                {sortBy === "version" && (
                  <Select
                    aria-label="Category"
                    value={shownGroup}
                    onValueChange={setGroup}
                    className="h-9 min-w-0 flex-1 px-3 text-xs"
                  >
                    {["All", ...versionGroups.map((item) => item.name)].map(
                      (name) => {
                        const count =
                          versionGroups
                            .find((item) => item.name === name)
                            ?.items.filter((item) =>
                              selected.includes(item.value)
                            ).length ?? 0;
                        return (
                          <SelectItem key={name} value={name}>
                            {name === "All"
                              ? "All types"
                              : count
                                ? `${name} (${count})`
                                : name}
                          </SelectItem>
                        );
                      }
                    )}
                  </Select>
                )}
                <Select
                  aria-label="Order"
                  value={sortBy}
                  onValueChange={(next) => setOrder(next as Order)}
                  className="h-9 min-w-0 flex-1 px-3 text-xs"
                >
                  {orders.map((item) => (
                    <SelectItem key={item} value={item}>
                      {ORDER_NAMES[item]}
                    </SelectItem>
                  ))}
                </Select>
              </div>
            </div>
          ) : (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              {searchField("min-w-[12rem] flex-1")}
              <div
                role="group"
                aria-label="Order"
                className="flex rounded-full bg-line/50 p-0.5"
              >
                {orders.map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={sortBy === item}
                    onClick={() => setOrder(item)}
                    className={cn(
                      "h-8 rounded-full px-3 text-xs font-bold",
                      FOCUS,
                      sortBy === item
                        ? "bg-white text-ink shadow-sm"
                        : "text-muted"
                    )}
                  >
                    {ORDER_LABELS[item]}
                  </button>
                ))}
              </div>
              {selected.length > 0 && !compact && (
                <button
                  type="button"
                  onClick={() => setFilters(setTraitValues(filters, pane, []))}
                  className={cn(
                    "text-xs font-bold text-muted underline",
                    FOCUS
                  )}
                >
                  Clear {pane}
                </button>
              )}
            </div>
          )}
          {limit !== undefined && (
            <p className="mb-2 text-xs text-muted">
              Choose up to {limit} values per trait.
            </p>
          )}
          {sortBy === "version" ? (
            <TypeGroups
              compact={compact}
              counts={counts}
              limit={limit}
              tab={compact ? shownGroup : undefined}
              groups={versionGroups}
              selected={selected}
              onSelect={(next) =>
                setFilters(setTraitValues(filters, pane, next))
              }
              renderItem={valueItem}
              listClassName={listClassName}
            />
          ) : (
            <ul
              className={cn(
                "grid grid-cols-1 gap-1.5 overflow-y-auto [@container_(min-width:560px)]:grid-cols-2 [@container_(min-width:900px)]:grid-cols-3",
                listClassName
              )}
            >
              {open.map(valueItem)}
            </ul>
          )}
          {values.length === 0 && (
            <p className="px-1 py-3 text-sm text-muted">
              Nothing matches “{search}”.
            </p>
          )}
          <RuledOut count={out.length} by={narrowedBy(filters, pane)}>
            <ul className="grid grid-cols-1 gap-1.5 opacity-60 [@container_(min-width:560px)]:grid-cols-2 [@container_(min-width:900px)]:grid-cols-3">
              {out.map(valueItem)}
            </ul>
          </RuledOut>
        </>
      )}
    </div>
  );
  if (compact && pane === MENU)
    return (
      <SheetMenu
        rows={panes.map((name) => ({
          name,
          summary: summary(name),
          picked: picked(name)
        }))}
        onOpen={(name) => {
          onPane(name);
          setSearch("");
          setGroup("All");
        }}
      />
    );
  if (compact)
    return (
      <SheetScreen
        title={pane}
        onBack={() => onPane(MENU)}
        onClear={
          picked(pane) > 0 ? () => setFilters(clearPane(pane)) : undefined
        }
      >
        {body}
      </SheetScreen>
    );
  return (
    <div
      className={cn(
        "overflow-hidden rounded-card border border-line bg-white [@container_(min-width:700px)]:grid [@container_(min-width:700px)]:grid-cols-[190px_minmax(0,1fr)]",
        className
      )}
    >
      {navigation}
      {body}
    </div>
  );
}

/**
 * The explorer's first screen: one tap for the groups collectors ask for
 * most. Shortcuts add to each other and to every other choice.
 */
function ShortcutsPane({
  state,
  compact
}: {
  state: FilterState;
  compact: boolean;
}) {
  const { filters, setFilters, facets } = state;
  const glitters = (findFacet(facets, "Glitter")?.values ?? [])
    .filter((item) => item.value !== "None")
    .sort((a, b) => b.count - a.count);
  const typePossible = possibleIn(filters, "Type");
  const glitterPossible = possibleIn(filters, "Glitter");
  /** Whether a shortcut could still add matches to the other choices. */
  const shortcutPossible = (shortcut: (typeof SHORTCUTS)[number]) => {
    if (shortcut.kind === "types") return shortcut.types.some(typePossible);
    if (shortcut.kind === "base") return chainPossible(filters, "base");
    const flag = FLAGS.find((item) => item.id === shortcut.flag);
    const flagFacet = flag && findFacet(facets, flag.traitType);
    return (
      !flag ||
      !flagFacet ||
      anyPossible(filters, flag.traitType, flag.values(flagFacet))
    );
  };
  return (
    <div>
      <ShortcutGroup title="Collections" compact={compact}>
        {SHORTCUTS.filter(
          // Base alone is a choice only among several chains with Base.
          (shortcut) =>
            shortcut.kind !== "base" ||
            (scopeChains(state).includes("base") &&
              scopeChains(state).length > 1)
        ).map((shortcut) => (
          <ShortcutTile
            key={shortcut.id}
            compact={compact}
            label={shortcut.label}
            hint={shortcutHint(shortcut)}
            count={shortcutCount(shortcut, facets)}
            on={shortcutOn(shortcut, filters)}
            possible={shortcutPossible(shortcut)}
            onClick={() =>
              setFilters(toggleShortcut(shortcut, filters, facets))
            }
            icon={
              shortcut.kind === "base" ? (
                <ChainLogo chainId="base" className="h-4 w-4 shrink-0" />
              ) : undefined
            }
          />
        ))}
      </ShortcutGroup>
      {glitters.length > 0 && (
        <ShortcutGroup title="Glitter" compact={compact}>
          {glitters.map((item) => (
            <ShortcutTile
              key={item.value}
              compact={compact}
              label={item.value}
              hint={GLITTER_HINTS[item.value] ?? "A kind of glitter"}
              count={item.count}
              on={selectedValues(filters, "Glitter").includes(item.value)}
              possible={glitterPossible(item.value)}
              onClick={() =>
                setFilters(toggleTraitValue(filters, "Glitter", item.value))
              }
              icon={
                <Sparkles
                  aria-hidden="true"
                  size={16}
                  className="shrink-0 text-badge"
                />
              }
            />
          ))}
        </ShortcutGroup>
      )}
    </div>
  );
}

/** Who can have each kind of glitter, from the research. */
const GLITTER_HINTS: Record<string, string> = {
  Glitter: "Plain glitter",
  "Rainbow Glitter": "Fusion Types",
  "Gold Glitter": "Crystal Types",
  "Crystal Glitter": "Crystal Types",
  "Sapphire Field": "Exo Types",
  "Matrix Shield": "Exo Types"
};

function ShortcutGroup({
  title,
  compact,
  children
}: {
  title: string;
  compact: boolean;
  children: ReactNode;
}) {
  return (
    <section className="mt-4 first-of-type:mt-0">
      <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">
        {title}
      </h3>
      <div
        role="group"
        aria-label={title}
        className={
          compact
            ? "grid grid-cols-2 gap-2"
            : "grid grid-cols-1 gap-2 [@container_(min-width:560px)]:grid-cols-2 [@container_(min-width:900px)]:grid-cols-3"
        }
      >
        {children}
      </div>
    </section>
  );
}

function ShortcutTile({
  label,
  hint: about,
  count,
  on: picked,
  possible,
  onClick,
  icon,
  compact
}: {
  label: string;
  hint: string;
  count: number | undefined;
  on: boolean;
  /** False when the other choices rule it out: it is drawn faded. */
  possible: boolean;
  onClick: () => void;
  icon?: ReactNode;
  compact: boolean;
}) {
  // A picked shortcut that clashes is drawn amber, not dark.
  const on = picked && possible;
  const hint = possible ? about : "Not with your other filters";
  const muted = on ? "text-white/75" : "text-muted";
  const look = !possible && (picked ? CLASH : "border-dashed opacity-55");
  if (compact)
    return (
      <button
        type="button"
        aria-pressed={on}
        onClick={onClick}
        className={cn(
          "flex min-h-[4.5rem] flex-col justify-between gap-1.5 rounded-2xl border p-3 text-left",
          FOCUS,
          on
            ? "border-ink bg-ink text-white"
            : "border-line bg-white active:bg-lavender/20",
          look
        )}
      >
        <span className="flex items-start gap-2">
          {icon}
          <span className="line-clamp-2 text-sm font-bold leading-tight">
            {label}
          </span>
        </span>
        <span className={cn("flex items-baseline gap-1.5 text-[11px]", muted)}>
          <span className="truncate">{hint}</span>
          {count !== undefined && (
            <span className="ml-auto shrink-0 font-bold tabular-nums">
              {formatInteger(count)}
            </span>
          )}
        </span>
      </button>
    );
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left",
        FOCUS,
        on
          ? "border-ink bg-ink text-white"
          : "border-line hover:border-ink/30 hover:bg-lavender/20",
        look
      )}
    >
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold">{label}</span>
        <span className={cn("block truncate text-xs", muted)}>{hint}</span>
      </span>
      {count !== undefined && (
        <span className={cn("shrink-0 text-xs tabular-nums", muted)}>
          {formatInteger(count)}
        </span>
      )}
    </button>
  );
}

/**
 * Every chain filter in one place: where a Yunipal lives now, where it was
 * first minted and where its booster was opened, each value with its icon.
 */
function ChainPane({ state }: { state: FilterState }) {
  return (
    <div className="space-y-5">
      {scopeChains(state).length > 1 && (
        <section>
          <h3 className="text-sm font-bold text-ink">Lives on now</h3>
          <p className="mb-2 text-xs text-muted">
            The chain that holds the Yunipal today
          </p>
          <ChainToggles state={state} compact />
        </section>
      )}
      {CHAIN_TRAITS.filter((trait) => offers(state, trait.traitType)).map(
        (trait) => (
          <TraitChips
            key={trait.traitType}
            state={state}
            {...trait}
            icon={(value) => {
              const chain = chainOfValue(value);
              return chain ? (
                <ChainLogo chainId={chain} className="h-3.5 w-3.5" />
              ) : null;
            }}
          />
        )
      )}
    </div>
  );
}

/** A short trait's values as chips with counts, under a title and hint. */
function TraitChips({
  state,
  traitType,
  title,
  hint,
  icon
}: {
  state: FilterState;
  traitType: string;
  title: string;
  hint: string;
  icon?: (value: string) => ReactNode;
}) {
  const { filters, setFilters, facets } = state;
  const facet = findFacet(facets, traitType);
  if (!facet) return null;
  const selected = selectedValues(filters, traitType);
  const total = facetTotal(facet);
  const values = facet.values
    .filter((item) => item.value !== "None")
    .sort((a, b) => b.count - a.count);
  const possible = possibleIn(filters, traitType);
  return (
    <section>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-ink">{title}</h3>
        {selected.length > 0 && (
          <button
            type="button"
            onClick={() => setFilters(setTraitValues(filters, traitType, []))}
            className={cn("text-xs font-bold text-muted underline", FOCUS)}
          >
            Any
          </button>
        )}
      </div>
      <p className="mb-2 text-xs text-muted">{hint}</p>
      <div role="group" aria-label={title} className="flex flex-wrap gap-1.5">
        {values.map((item) => {
          const on = selected.includes(item.value);
          const can = possible(item.value);
          return (
            <button
              key={item.value}
              type="button"
              aria-pressed={on}
              title={
                can
                  ? `${formatInteger(item.count)} · ${share(item.count, total)}`
                  : `Not with ${narrowedBy(filters, traitType)}`
              }
              onClick={() =>
                setFilters(toggleTraitValue(filters, traitType, item.value))
              }
              className={cn(
                PILL,
                "h-8 px-3",
                on ? (can ? PILL_ON : CLASH) : PILL_OFF,
                !can && !on && "border-dashed text-ink/45"
              )}
            >
              {icon?.(item.value)}
              {item.value}
              <span className={on && can ? "text-white/70" : "text-muted"}>
                {formatInteger(item.count)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
