import type { CollectionFilters } from "@/lib/collectionBrowserFilters";
import { tcgCollectionFacets } from "@/lib/boosterCollectionGrid";
import { parseTcgCollectionFilters } from "@/lib/tcgCollectionFilters";
import {
  selectedValues,
  setTraitValues,
  toggleTraitValue,
  type ActiveFilter
} from "./model";

/**
 * Each collection filters with its own profile: its traits, its menu and
 * where its cards come from. The bar, the phone sheet, chips and Show are
 * shared; nothing in one profile has to bend around the other's data.
 */
export type ProfileId = "og" | "tcg";

export type FilterProfile = {
  id: ProfileId;
  label: string;
  /** One line on what the profile filters. */
  description: string;
  noun: { one: string; many: string };
  /** Whether the server counts matches, so values and Show carry numbers. */
  counts: boolean;
  /** The phone sheet's menu, in order. */
  menu: readonly string[];
};

export const OG_PROFILE: FilterProfile = {
  id: "og",
  label: "OG Yunipals",
  description:
    "Original Yunipals on every chain: 127 Types in 11 categories, with shortcuts, rarity and a count for every value.",
  noun: { one: "Yunipal", many: "Yunipals" },
  counts: true,
  menu: [
    "Shortcuts",
    "Type",
    "Color",
    "Horn",
    "Rarity",
    "Extras",
    "Chain",
    "Background"
  ]
};

/* The TCG profile --------------------------------------------------------- */

/** How a TCG trait is picked. */
export type TcgLook = "list" | "swatches" | "glitter";

export type TcgTrait = { traitType: string; look: TcgLook; values: string[] };

const LOOKS: Record<string, TcgLook> = {
  Color: "swatches",
  Glitter: "glitter"
};

/** TCG traits come from the live TCG catalog, in its order. */
export const TCG_TRAITS: TcgTrait[] = tcgCollectionFacets.items.flatMap(
  (facet) =>
    facet.kind === "categorical"
      ? [
          {
            traitType: facet.traitType,
            look: LOOKS[facet.traitType] ?? "list",
            values: facet.values.map((item) => item.value)
          }
        ]
      : []
);

/** Originals only, or a sequence range: the card's place in its family. */
export const SEQUENCE = "Sequence";

export const TCG_PROFILE: FilterProfile = {
  id: "tcg",
  label: "TCG cards",
  description:
    "Cards from booster and daily packs, all on Base: 11 species, 6 colors, 2 horns, glitter and the card's sequence. No rarity, chains or shortcuts.",
  noun: { one: "card", many: "cards" },
  // The cards endpoint filters only the sequence and counts the whole
  // collection, so trait matches are found among the cards loaded.
  counts: false,
  menu: [...TCG_TRAITS.map((trait) => trait.traitType), SEQUENCE]
};

export function tcgStartFilters(): CollectionFilters {
  return parseTcgCollectionFilters(new URLSearchParams());
}

const GLITTER_LABELS: Record<string, string> = {
  Yes: "Glitter",
  No: "No glitter"
};

export function glitterLabel(value: string) {
  return GLITTER_LABELS[value] ?? value;
}

/** "Originals only", "Sequence 2 – 9", "Sequence 3+", or null. */
export function sequenceLabel(filters: CollectionFilters) {
  if (filters.originalOnly) return "Originals only";
  const { sequenceMin: min, sequenceMax: max } = filters;
  if (min && max)
    return min === max ? `Sequence ${min}` : `Sequence ${min} – ${max}`;
  if (min) return `Sequence ${min}+`;
  if (max) return `Sequence up to ${max}`;
  return null;
}

function clearSequence(filters: CollectionFilters): CollectionFilters {
  return { ...filters, originalOnly: false, sequenceMin: "", sequenceMax: "" };
}

export function tcgChips(filters: CollectionFilters): ActiveFilter[] {
  const chips: ActiveFilter[] = [];
  for (const trait of TCG_TRAITS)
    for (const value of selectedValues(filters, trait.traitType))
      chips.push({
        key: `trait:${trait.traitType}:${value}`,
        label:
          trait.look === "glitter"
            ? glitterLabel(value)
            : trait.traitType === "Type"
              ? value
              : `${trait.traitType}: ${value}`,
        remove: (current) => toggleTraitValue(current, trait.traitType, value)
      });
  const sequence = sequenceLabel(filters);
  if (sequence)
    chips.push({ key: "sequence", label: sequence, remove: clearSequence });
  return chips;
}

/** How many choices a menu row holds. */
export function tcgPicked(filters: CollectionFilters, name: string) {
  return name === SEQUENCE
    ? Number(Boolean(sequenceLabel(filters)))
    : selectedValues(filters, name).length;
}

/** What a menu row says is picked, or what it would offer. */
export function tcgSummary(filters: CollectionFilters, name: string) {
  if (name === SEQUENCE) return sequenceLabel(filters) ?? "Any card";
  const picked = selectedValues(filters, name);
  if (name === "Glitter")
    return picked.length === 1 ? glitterLabel(picked[0]) : "With or without";
  return picked.length ? picked.join(", ") : `Any ${name.toLowerCase()}`;
}

export function tcgClear(filters: CollectionFilters, name: string) {
  return name === SEQUENCE
    ? clearSequence(filters)
    : setTraitValues(filters, name, []);
}

/** Whether any trait filter is on; those run on the cards loaded. */
export function tcgTraitFiltered(filters: CollectionFilters) {
  return TCG_TRAITS.some(
    (trait) => selectedValues(filters, trait.traitType).length > 0
  );
}
