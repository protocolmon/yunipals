import { collectionChainDetails, type DisplayChainId } from "@/data/chains";
import {
  clearCollectionFilters,
  clearMarketFilters,
  cloneCollectionFilters,
  hasMarketFilters,
  parseCollectionFilters,
  selectCollectionChains,
  type CollectionChain,
  type CollectionFilters
} from "@/lib/collectionBrowserFilters";
import { collectionEditionChains } from "@/lib/collectionEdition";
import { formatInteger } from "@/lib/format";
import { catalogCurrencies } from "@/lib/marketplace/catalogCurrency";
import {
  isIndexedChain,
  type CategoricalTraitFacet
} from "@/lib/yunipalsIndexer";

/**
 * The original Yunipals' chains, plus Base: every Type can live on Base, so
 * the proposal filters it with the rest.
 */
export const CHAINS: CollectionChain[] = [
  ...collectionEditionChains("og"),
  "base"
];

/** Filters as the main page starts: every original chain, rarest first. */
export function startFilters(): CollectionFilters {
  return parseCollectionFilters(new URLSearchParams());
}

export function resetFilters(filters: CollectionFilters) {
  return clearCollectionFilters(filters);
}

/** What a concept needs to read and change the filters. */
export type FilterState = {
  filters: CollectionFilters;
  setFilters: (filters: CollectionFilters) => void;
  /** Trait facets for the current chains, or undefined while loading. */
  facets: CategoricalTraitFacet[] | undefined;
  /**
   * The chains the collection lives on, each one to pick; none picked means
   * all of them. The proposal's original chains plus Base by default.
   */
  chains?: readonly CollectionChain[];
  /** How many have metadata, when the page offers a metadata choice. */
  metadata?: { available: number; missing: number };
  /** What the page's cards can be filtered by; everything when left out. */
  offer?: FilterOffer;
  /** Sale and price filters, where the marketplace prices these cards. */
  market?: boolean;
};

/**
 * What a page's cards can be filtered by. The collection offers every
 * filter; a wallet's holdings offer only what its server filters, and the
 * collection's counts would not be the wallet's.
 */
export type FilterOffer = {
  /** The explorer panes on offer: Type, Color, Rarity, Chain… */
  panes: readonly string[];
  /** Raw rarity points, beside the capped ones. */
  rawRarity: boolean;
  /** Maximum selected values per trait for this API. */
  traitLimit?: number;
  /** Whether values and Show carry how many match. */
  counts: boolean;
};

/** Whether a pane, and the bar's button for it, is on offer. */
export function offers(state: Pick<FilterState, "offer">, pane: string) {
  return !state.offer || state.offer.panes.includes(pane);
}

/** Whether the page shows how many have each value. */
export function showsCounts(state: Pick<FilterState, "offer">) {
  return state.offer?.counts ?? true;
}

/** The chains a filter state picks from. */
export function scopeChains(state: Pick<FilterState, "chains">) {
  return state.chains ?? CHAINS;
}

/* Traits -------------------------------------------------------------- */

/** The three traits every collector filters by first. */
export const MAIN_TRAITS = ["Type", "Color", "Horn"] as const;

/** Everything else worth filtering by, in order of interest. */
export const MORE_TRAITS = [
  "Background",
  "Sound",
  "Variant",
  "Origin Chain",
  "Opening Network"
] as const;

export function findFacet(
  facets: CategoricalTraitFacet[] | undefined,
  traitType: string
) {
  return facets?.find((facet) => facet.traitType === traitType);
}

export function selectedValues(filters: CollectionFilters, traitType: string) {
  return filters.traits[traitType] ?? [];
}

export function setTraitValues(
  filters: CollectionFilters,
  traitType: string,
  values: readonly string[]
) {
  const next = cloneCollectionFilters(filters);
  if (values.length) next.traits[traitType] = [...new Set(values)];
  else delete next.traits[traitType];
  return next;
}

export function toggleTraitValue(
  filters: CollectionFilters,
  traitType: string,
  value: string
) {
  const current = selectedValues(filters, traitType);
  return setTraitValues(
    filters,
    traitType,
    current.includes(value)
      ? current.filter((item) => item !== value)
      : [...current, value]
  );
}

/** How many Yunipals the facet counts in total, for shares and percentages. */
export function facetTotal(facet: CategoricalTraitFacet) {
  return facet.values.reduce((sum, value) => sum + value.count, 0);
}

/** "0.41%", "12%": one in how many, said as a percentage. */
export function share(count: number, total: number) {
  if (!total) return "";
  const percent = (count / total) * 100;
  if (percent >= 10) return `${Math.round(percent)}%`;
  if (percent >= 1) return `${percent.toFixed(1)}%`;
  if (percent >= 0.01) return `${percent.toFixed(2)}%`;
  return "<0.01%";
}

/* Flags: yes/no traits shown as switches, not as lists --------------- */

export type Flag = {
  id: string;
  label: string;
  hint: string;
  traitType: string;
  /** The facet values that mean "yes". */
  values: (facet: CategoricalTraitFacet) => string[];
};

const yes = () => ["Yes"];
const anyButNone = (facet: CategoricalTraitFacet) =>
  facet.values.map((item) => item.value).filter((value) => value !== "None");

export const FLAGS: Flag[] = [
  {
    id: "special",
    label: "Special",
    hint: "Marked Special in the metadata",
    traitType: "Special",
    values: yes
  },
  {
    id: "first-edition",
    label: "First edition",
    hint: "From the first opening",
    traitType: "First Edition",
    values: yes
  },
  {
    id: "glitter",
    label: "Glitter",
    hint: "Any glitter effect",
    traitType: "Glitter",
    values: anyButNone
  },
  {
    id: "celestial",
    label: "Celestial",
    hint: "Celestial or Golden Celestial",
    traitType: "Celestial",
    values: anyButNone
  },
  {
    id: "airdrop",
    label: "Airdrop",
    hint: "Airdropped on Base",
    traitType: "Airdrop",
    values: yes
  }
];

/** Flags whose trait exists in the current facets. */
export function availableFlags(facets: CategoricalTraitFacet[] | undefined) {
  return FLAGS.filter((flag) => findFacet(facets, flag.traitType));
}

export function flagCount(
  flag: Flag,
  facets: CategoricalTraitFacet[] | undefined
) {
  const facet = findFacet(facets, flag.traitType);
  if (!facet) return 0;
  const values = flag.values(facet);
  return facet.values
    .filter((item) => values.includes(item.value))
    .reduce((sum, item) => sum + item.count, 0);
}

export function isFlagOn(flag: Flag, filters: CollectionFilters) {
  return selectedValues(filters, flag.traitType).length > 0;
}

export function toggleFlag(
  flag: Flag,
  filters: CollectionFilters,
  facets: CategoricalTraitFacet[] | undefined
) {
  const facet = findFacet(facets, flag.traitType);
  if (!facet) return filters;
  return setTraitValues(
    filters,
    flag.traitType,
    isFlagOn(flag, filters) ? [] : flag.values(facet)
  );
}

/** Traits shown as flags, which the trait lists leave out. */
export const FLAG_TRAITS = FLAGS.map((flag) => flag.traitType);

/* Rarity levels, as the collection card draws them --------------------- */

// Both APIs use inclusive maxima. Keep every fractional score below
// the next tier at the collector API's full 30-place decimal precision.
function below(threshold: number) {
  return `${threshold - 1}.${"9".repeat(30)}`;
}

export const RARITY_LEVELS = [
  { level: 8, label: "1M+", min: 1_000_000, max: null },
  { level: 7, label: "250K – 1M", min: 250_000, max: below(1_000_000) },
  { level: 6, label: "100K – 250K", min: 100_000, max: below(250_000) },
  { level: 5, label: "30K – 100K", min: 30_000, max: below(100_000) },
  { level: 4, label: "5K – 30K", min: 5_000, max: below(30_000) },
  { level: 3, label: "1K – 5K", min: 1_000, max: below(5_000) },
  { level: 2, label: "200 – 1K", min: 200, max: below(1_000) },
  { level: 1, label: "Under 200", min: 0, max: below(200) }
] as const;

export type RarityLevel = (typeof RARITY_LEVELS)[number];

/** The level a filter selects exactly, if it matches one. */
export function selectedLevel(filters: CollectionFilters) {
  if (filters.rarityMode === "raw") return undefined;
  return RARITY_LEVELS.find(
    (level) =>
      filters.rarityMin === (level.min ? String(level.min) : "") &&
      filters.rarityMax === (level.max ?? "")
  );
}

/** The lowest level a minimum-only filter starts at, if it matches one. */
function minimumLevel(filters: CollectionFilters) {
  if (filters.rarityMax || filters.rarityMode === "raw") return undefined;
  return RARITY_LEVELS.find(
    (level) => level.min && filters.rarityMin === String(level.min)
  );
}

export function rarityLabel(filters: CollectionFilters) {
  if (!filters.rarityMin && !filters.rarityMax) return null;
  const exact = selectedLevel(filters);
  if (exact) return `Level ${exact.level} · ${exact.label}`;
  const minimum = minimumLevel(filters);
  if (minimum) return `Level ${minimum.level} and up`;
  const min = filters.rarityMin
    ? formatInteger(Number(filters.rarityMin))
    : "0";
  // Raw points are the uncapped metadata score, not the leaderboard's.
  const raw = filters.rarityMode === "raw" ? "Raw " : "";
  return filters.rarityMax
    ? `${raw}${min} – ${formatInteger(Number(filters.rarityMax))} RP`
    : `${raw}${min}+ RP`;
}

/* Chains --------------------------------------------------------------- */

/**
 * Traits that name a chain. The explorer shows them with the chain filter,
 * under one "Chain" entry, rather than as traits of their own.
 */
export const CHAIN_TRAITS = [
  {
    traitType: "Origin Chain",
    title: "First minted on",
    hint: "The chain the Yunipal was born on"
  },
  {
    traitType: "Opening Network",
    title: "Booster opened on",
    hint: "The network its booster was opened on"
  }
] as const;

/** The chain a trait value names, for its icon: "BNB Chain" is bnb. */
export function chainOfValue(value: string): DisplayChainId | undefined {
  const name = value.toLowerCase();
  if (/bnb|binance/.test(name)) return "bnb";
  if (name.includes("ethereum")) return "ethereum";
  if (name.includes("polygon")) return "polygon";
  if (name.includes("solana")) return "solana";
  if (name.includes("base")) return "base";
  return undefined;
}

export function chainLabel(chain: CollectionChain) {
  return collectionChainDetails[chain].label;
}

/** The bar and its draft represent the full edition with no chain chips. */
export function barFiltersForScope(
  filters: CollectionFilters,
  chains: readonly CollectionChain[]
): CollectionFilters {
  return filters.chains.length === chains.length &&
    chains.every((chain) => filters.chains.includes(chain))
    ? { ...filters, chains: [] }
    : filters;
}

export function toggleChain(
  filters: CollectionFilters,
  chain: CollectionChain,
  all: readonly CollectionChain[] = CHAINS
) {
  const current = filters.chains.length ? filters.chains : [];
  const next = current.includes(chain)
    ? current.filter((item) => item !== chain)
    : [...current, chain];
  return selectCollectionChains(
    filters,
    next.length === all.length ? [] : all.filter((item) => next.includes(item))
  );
}

export function chainSelected(
  filters: CollectionFilters,
  chain: CollectionChain
) {
  return filters.chains.includes(chain);
}

/* Active filters, as removable chips ------------------------------------ */

export type ActiveFilter = {
  key: string;
  label: string;
  /** What the remove button says, when it says more than the label. */
  removeLabel?: string;
  remove: (filters: CollectionFilters) => CollectionFilters;
};

export function activeFilters(
  filters: CollectionFilters,
  /** The collection's chains, to name a lone chain's currency. */
  chains?: readonly CollectionChain[]
): ActiveFilter[] {
  const chips: ActiveFilter[] = [];
  // Chains a sale filter narrowed to come back with its chip, not one each.
  for (const chain of filters.marketReturnChains ? [] : filters.chains)
    chips.push({
      key: `chain:${chain}`,
      label: chainLabel(chain),
      removeLabel: `Remove ${chainLabel(chain)} chain filter`,
      // Removing one of the chains picked never picks them all.
      remove: (current) =>
        selectCollectionChains(
          current,
          current.chains.filter((item) => item !== chain),
          current.excludedChains
        )
    });
  // Older links leave chains out rather than pick them.
  for (const chain of filters.excludedChains ?? [])
    chips.push({
      key: `exclude:${chain}`,
      label: `Not ${chainLabel(chain)}`,
      removeLabel: `Remove ${chainLabel(chain)} exclusion`,
      remove: (current) =>
        selectCollectionChains(
          current,
          current.chains,
          (current.excludedChains ?? []).filter((item) => item !== chain)
        )
    });
  for (const flag of FLAGS) {
    const picked = selectedValues(filters, flag.traitType);
    // A few kinds of glitter picked one by one get a chip each; the switch,
    // which picks every kind, gets one.
    if (flag.id === "glitter" && picked.length > 0 && picked.length < 4) {
      for (const value of picked)
        chips.push({
          key: `trait:${flag.traitType}:${value}`,
          label: value,
          removeLabel: `Remove ${flag.traitType}: ${value} filter`,
          remove: (current) => toggleTraitValue(current, flag.traitType, value)
        });
      continue;
    }
    if (isFlagOn(flag, filters))
      chips.push({
        key: `flag:${flag.id}`,
        label: flag.label,
        remove: (current) => setTraitValues(current, flag.traitType, [])
      });
  }
  for (const [traitType, values] of Object.entries(filters.traits)) {
    if (FLAG_TRAITS.includes(traitType)) continue;
    for (const value of values)
      chips.push({
        key: `trait:${traitType}:${value}`,
        label: traitType === "Type" ? value : `${traitType}: ${value}`,
        removeLabel: `Remove ${traitType}: ${value} filter`,
        remove: (current) => toggleTraitValue(current, traitType, value)
      });
  }
  const rarity = rarityLabel(filters);
  if (rarity)
    chips.push({
      key: "rarity",
      label: rarity,
      removeLabel: "Remove rarity range filter",
      remove: (current) => ({ ...current, rarityMin: "", rarityMax: "" })
    });
  if (filters.metadata !== "all")
    chips.push({
      key: "metadata",
      label:
        filters.metadata === "missing"
          ? "Metadata missing"
          : "Metadata available",
      removeLabel: "Remove metadata filter",
      remove: (current) => ({ ...current, metadata: "all" })
    });
  if (hasMarketFilters(filters))
    chips.push({
      key: "market",
      label: marketLabel(filters, chains),
      removeLabel: "Remove sale and price filters",
      remove: clearMarketFilters
    });
  return chips;
}

/** "For sale · 0.1–2 ETH": the sale and price filters in a few words. */
export function marketLabel(
  filters: CollectionFilters,
  chains: readonly CollectionChain[] = []
) {
  const sale =
    filters.sale === "unlisted"
      ? "Not listed"
      : filters.sale === "listed"
        ? "For sale"
        : "Sale filters";
  // A currency is only named when the cards come from one chain.
  const shown = filters.chains.length ? filters.chains : chains;
  const chain = shown.length === 1 ? shown[0] : undefined;
  const currency =
    chain && isIndexedChain(chain)
      ? catalogCurrencies(chain).find((item) => item.key === filters.currency)
          ?.symbol
      : undefined;
  // With no chain chip beside it, the chip says where the price is.
  const where =
    currency && chain && filters.marketReturnChains
      ? ` on ${chainLabel(chain)}`
      : "";
  // A range open at one end says so: "From 0.1 ETH", "Up to 0.07 WETH".
  const { priceMin: min, priceMax: max } = filters;
  const range =
    min && max
      ? `${min}–${max}`
      : min
        ? `From ${min}`
        : max
          ? `Up to ${max}`
          : "";
  if (range)
    return `${sale} · ${range}${currency ? ` ${currency}` : ""}${where}`;
  return currency ? `${sale} · ${currency}${where}` : sale;
}

/* Colour swatches -------------------------------------------------------- */

const SWATCHES: [keyword: string, css: string][] = [
  [
    "rainbow",
    "conic-gradient(#f43f5e,#f59e0b,#84cc16,#06b6d4,#8b5cf6,#f43f5e)"
  ],
  ["gold", "linear-gradient(135deg,#fde68a,#d4a017,#fef3c7)"],
  ["silver", "linear-gradient(135deg,#f1f5f9,#94a3b8,#e2e8f0)"],
  ["diamond", "linear-gradient(135deg,#e0f2fe,#a5f3fc,#f0f9ff)"],
  ["black", "#1f2937"],
  ["shadow", "#334155"],
  ["white", "#f8fafc"],
  ["pink", "#f472b6"],
  ["orange", "#fb923c"],
  ["brown", "#92400e"],
  ["grey", "#9ca3af"],
  ["gray", "#9ca3af"],
  ["green", "#22c55e"],
  ["blue", "#3b82f6"],
  ["red", "#ef4444"],
  ["yellow", "#facc15"],
  ["purple", "#a855f7"],
  ["violet", "#8b5cf6"],
  ["turquoise", "#14b8a6"],
  ["cyan", "#06b6d4"]
];

/** A CSS background that stands for a Color value. */
export function swatch(color: string) {
  const name = color.toLowerCase();
  const match = SWATCHES.find(([keyword]) => name.includes(keyword));
  if (match) return match[1];
  // Unnamed shades get a stable hue of their own.
  let hash = 0;
  for (const letter of name) hash = (hash * 31 + letter.charCodeAt(0)) % 360;
  return `hsl(${hash} 70% 60%)`;
}
