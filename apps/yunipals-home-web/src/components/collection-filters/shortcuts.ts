import {
  selectCollectionChains,
  type CollectionFilters
} from "@/lib/collectionBrowserFilters";
import type { CategoricalTraitFacet } from "@/lib/yunipalsIndexer";
import {
  findFacet,
  flagCount,
  FLAGS,
  isFlagOn,
  selectedValues,
  setTraitValues,
  toggleFlag
} from "./model";
import { TYPE_VERSIONS } from "./versions";

/** One tap on the explorer's first screen that sets a common filter. */
export type Shortcut = { id: string; label: string } & (
  | { kind: "base"; hint: string }
  | { kind: "flag"; hint: string; flag: string }
  | { kind: "types"; types: readonly string[] }
);

const versionTypes = (name: string) =>
  TYPE_VERSIONS.find((version) => version.name === name)?.types ?? [];

const category = (id: string, label: string, version = label): Shortcut => ({
  id,
  label,
  kind: "types",
  types: versionTypes(version)
});

export const SHORTCUTS: Shortcut[] = [
  {
    id: "base",
    label: "Only on Base chain",
    kind: "base",
    hint: "Lives on Base now"
  },
  category("og", "OG"),
  {
    id: "first-edition",
    label: "First edition",
    kind: "flag",
    hint: "From the first opening",
    flag: "first-edition"
  },
  category("extended", "Extended"),
  category("babies", "Babies"),
  category("binance-babies", "Binance Babies", "Binance baby"),
  category("exomons", "Exomons"),
  category("crystals", "Crystals"),
  category("fusion", "Fusion"),
  category("ghost", "Ghost"),
  category("special", "Special and Partnership"),
  {
    id: "portals",
    label: "Portals",
    kind: "types",
    types: ["Rainbow Portal", "Ghost Portal"]
  },
  {
    id: "eggs",
    label: "Eggs",
    kind: "types",
    types: ["Mysterious Egg", "Moonrock x Morningstar Egg", "Polkastarter Egg"]
  }
];

const flagOf = (shortcut: Shortcut) =>
  shortcut.kind === "flag"
    ? FLAGS.find((flag) => flag.id === shortcut.flag)
    : undefined;

export function shortcutHint(shortcut: Shortcut) {
  return shortcut.kind === "types"
    ? `${shortcut.types.length} Types`
    : shortcut.hint;
}

/** On when the filters hold everything the shortcut would set. */
export function shortcutOn(shortcut: Shortcut, filters: CollectionFilters) {
  if (shortcut.kind === "base")
    return filters.chains.length === 1 && filters.chains[0] === "base";
  if (shortcut.kind === "flag") {
    const flag = flagOf(shortcut);
    return flag ? isFlagOn(flag, filters) : false;
  }
  const picked = selectedValues(filters, "Type");
  return (
    shortcut.types.length > 0 &&
    shortcut.types.every((type) => picked.includes(type))
  );
}

/** Sets or clears what the shortcut covers, leaving other choices alone. */
export function toggleShortcut(
  shortcut: Shortcut,
  filters: CollectionFilters,
  facets: CategoricalTraitFacet[] | undefined
): CollectionFilters {
  const on = shortcutOn(shortcut, filters);
  if (shortcut.kind === "base")
    return selectCollectionChains(filters, on ? [] : ["base"]);
  if (shortcut.kind === "flag") {
    const flag = flagOf(shortcut);
    return flag ? toggleFlag(flag, filters, facets) : filters;
  }
  const picked = selectedValues(filters, "Type");
  return setTraitValues(
    filters,
    "Type",
    on
      ? picked.filter((type) => !shortcut.types.includes(type))
      : [...picked, ...shortcut.types]
  );
}

/** How many Yunipals the shortcut covers on the chosen chains, if known. */
export function shortcutCount(
  shortcut: Shortcut,
  facets: CategoricalTraitFacet[] | undefined
) {
  if (!facets) return undefined;
  if (shortcut.kind === "base") return undefined;
  if (shortcut.kind === "flag") {
    const flag = flagOf(shortcut);
    return flag ? flagCount(flag, facets) : undefined;
  }
  const facet = findFacet(facets, "Type");
  return (facet?.values ?? [])
    .filter((item) => shortcut.types.includes(item.value))
    .reduce((sum, item) => sum + item.count, 0);
}
