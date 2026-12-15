import type {
  CollectionChain,
  CollectionFilters
} from "@/lib/collectionBrowserFilters";
import {
  activeFilters,
  FLAGS,
  selectedValues,
  type ActiveFilter
} from "./model";
import { TYPE_ROWS } from "./typeMatrix";
import { TYPE_VERSIONS } from "./versions";

/*
 * The filter dependencies, as the filter applies them. Every Type allows the
 * values the Type × property matrix lists for it, plus every value the stated
 * rules in dependencies.ts say it can have. So a value is offered when some
 * Type that fits the other choices can have it, and a Type is offered when it
 * can have every other choice. Nothing is hidden: what is ruled out folds
 * away, and a choice that rules out another is marked on its chip.
 */

/** Traits the rules know; any other trait constrains nothing. */
const RULED = [
  "Color",
  "Horn",
  "Background",
  "Glitter",
  "Origin Chain",
  "Opening Network",
  "Sound",
  "Variant",
  "Celestial",
  "First Edition",
  "Airdrop"
] as const;
type Ruled = (typeof RULED)[number];

/** Matrix columns that are yes/no: a yes allows the value "Yes". */
const YES_NO: readonly Ruled[] = ["First Edition", "Airdrop"];

const MATRIX_CHAINS: Record<string, CollectionChain> = {
  ethereum: "ethereum",
  polygon: "polygon",
  bnb: "bnb",
  solana: "solana",
  base: "base"
};

const TEN_HORNS = [
  "Golden Horn",
  "Silver Edge",
  "Spiral Horn",
  "Candy Cane",
  "Dragon Claw",
  "Silver Claw",
  "Shadow Branch",
  "Wicked Spear",
  "Ivory Fang",
  "Diamond Spear"
];
const MAIN_COLORS = [
  "Green",
  "Blue",
  "Red",
  "Yellow",
  "Purple",
  "Black",
  "Rose Gold",
  "White Gold",
  "Pure Gold"
];
const ON_ETHEREUM_TOO = {
  chains: ["ethereum"] as CollectionChain[],
  "Origin Chain": ["Ethereum"],
  "Opening Network": ["Ethereum"]
};

const version = (name: string) =>
  TYPE_VERSIONS.find((item) => item.name === name)?.types ?? [];

/** The stated rules: what each group of Types can have beyond the matrix. */
const STATED: {
  types: readonly string[];
  values: Partial<Record<Ruled, string[]>> & { chains?: CollectionChain[] };
}[] = [
  {
    types: version("OG"),
    values: {
      Horn: [
        ...TEN_HORNS,
        "Normal",
        "Silver Curved",
        "Wide",
        "Twisted Wood",
        "Spearhead",
        "Diamond",
        "Ivory Curl"
      ],
      Color: MAIN_COLORS
    }
  },
  { types: version("Extended"), values: { Color: MAIN_COLORS } },
  { types: ["Unipanda"], values: { Background: ["Winter Wonderland Santa"] } },
  {
    types: version("Fusion"),
    values: {
      Horn: TEN_HORNS,
      Background: [
        "Mountain Range",
        "Grassland",
        "Matic Bay",
        "Haunted Hills",
        "Winter Wonderland"
      ]
    }
  },
  {
    types: version("Ghost"),
    values: {
      Horn: TEN_HORNS,
      Background: ["Phantom Summit", "Spirit Bay", "Ghostland"],
      Glitter: ["Glitter"]
    }
  },
  {
    types: version("Crystals"),
    values: {
      Horn: TEN_HORNS,
      Color: MAIN_COLORS,
      Glitter: ["Glitter", "Gold Glitter", "Crystal Glitter"]
    }
  },
  {
    types: version("Exomons"),
    values: { Glitter: ["Glitter", "Sapphire Field", "Matrix Shield"] }
  },
  {
    types: version("Babies"),
    values: {
      "Origin Chain": ["Ethereum", "BNB Chain", "Polygon"],
      "Opening Network": ["Ethereum", "Binance Smart Chain", "Polygon"]
    }
  },
  {
    types: version("Special and Partnership").filter(
      (type) =>
        ![
          "Satoshi Babydragon",
          "Polkastarter Babydragon",
          "Moonrock x Morningstar Babydragon"
        ].includes(type)
    ),
    values: { Horn: TEN_HORNS }
  },
  {
    types: [
      "XDEFI Unioctopus",
      "Realm Uniphoenix",
      "Popcorn Uniair",
      "Brokoli Uniturtle",
      "Codyfight Uniair",
      "Binance Smart Chain Unidragon",
      "Dogecoin Unishiba",
      "Skill Guilds Unikles",
      "Reef Uniaqua",
      "Moonie Doggie Uniair",
      "Moonie Ettie Uniair",
      "Moonie Bitty Uniair",
      "Polkastarter Babydragon",
      "Moonrock x Morningstar Babydragon"
    ],
    values: { Glitter: ["Glitter"] }
  },
  {
    types: [
      ...version("Special and Partnership"),
      ...version("Portal ingredients"),
      "Christmas Unibranch",
      "Ghost Portal",
      "Ukrainian Unidragon"
    ],
    values: { Airdrop: ["Yes"] }
  },
  {
    types: ["Flame of a Purple Fire Binance Babydragon"],
    values: {
      ...ON_ETHEREUM_TOO,
      chains: ["ethereum", "bnb", "base"],
      Background: ["Phantom Summit", "Ghostland"]
    }
  },
  { types: ["Ghost Unidragon", "Crystal Unidragon"], values: ON_ETHEREUM_TOO }
];

type TypeRules = Record<Ruled, Set<string>> & { chains: Set<CollectionChain> };

function emptyRules(): TypeRules {
  return Object.assign(
    Object.fromEntries(RULED.map((trait) => [trait, new Set<string>()])),
    { chains: new Set<CollectionChain>() }
  ) as TypeRules;
}

/** Every Type and what it can have. */
const TYPES = new Map<string, TypeRules>();
for (const row of TYPE_ROWS) {
  const rules = emptyRules();
  for (const [column, [is, note]] of Object.entries(row.cells)) {
    if (is === "no") continue;
    const chain = MATRIX_CHAINS[column];
    if (chain) rules.chains.add(chain);
    else if ((RULED as readonly string[]).includes(column)) {
      const trait = column as Ruled;
      if (YES_NO.includes(trait)) rules[trait].add("Yes");
      else
        for (const value of note?.split(", ") ?? [])
          if (value) rules[trait].add(value);
    }
  }
  TYPES.set(row.type, rules);
}
for (const rule of STATED)
  for (const type of rule.types) {
    const rules = TYPES.get(type);
    if (!rules) continue;
    for (const [key, values] of Object.entries(rule.values)) {
      const target = rules[key as keyof TypeRules] as Set<string>;
      for (const value of values) target.add(value);
    }
  }

/** Values some Type can have; a value no Type lists is never ruled out. */
const KNOWN = Object.fromEntries(
  RULED.map((trait) => [
    trait,
    new Set([...TYPES.values()].flatMap((rules) => [...rules[trait]]))
  ])
) as Record<Ruled, Set<string>>;

const isRuled = (trait: string): trait is Ruled =>
  (RULED as readonly string[]).includes(trait);

/** "chain" stands for the Lives-on chains, which are not a trait. */
export const CHAIN = "chain";

/**
 * The Types that fit every choice except `except`'s. Each picked trait keeps
 * the Types that can have one of its values: values within a trait are
 * alternatives, traits all apply.
 */
function fittingTypes(filters: CollectionFilters, except?: string) {
  const chosen = except === "Type" ? [] : selectedValues(filters, "Type");
  // A Type the rules do not know could have anything: it narrows nothing.
  let types =
    chosen.length && chosen.every((type) => TYPES.has(type))
      ? chosen
      : [...TYPES.keys()];
  for (const [trait, values] of Object.entries(filters.traits)) {
    if (trait === except || !isRuled(trait)) continue;
    const known = values.filter((value) => KNOWN[trait].has(value));
    if (!known.length) continue;
    types = types.filter((type) =>
      known.some((value) => TYPES.get(type)![trait].has(value))
    );
  }
  if (except !== CHAIN && filters.chains.length)
    types = types.filter((type) =>
      filters.chains.some((chain) => TYPES.get(type)!.chains.has(chain))
    );
  return types;
}

/**
 * A test for one trait's values: whether each can still match, given every
 * other choice. The fitting Types are worked out once, for a whole list.
 */
export function possibleIn(
  filters: CollectionFilters,
  trait: string
): (value: string) => boolean {
  if (trait === "Type") {
    const fit = new Set(fittingTypes(filters, "Type"));
    return (value) => !TYPES.has(value) || fit.has(value);
  }
  if (!isRuled(trait)) return () => true;
  const allowed = new Set(
    fittingTypes(filters, trait).flatMap((type) => [...TYPES.get(type)![trait]])
  );
  return (value) => !KNOWN[trait].has(value) || allowed.has(value);
}

/** Whether a value can still match, given every other choice. */
export function valuePossible(
  filters: CollectionFilters,
  trait: string,
  value: string
) {
  return possibleIn(filters, trait)(value);
}

export function chainPossible(
  filters: CollectionFilters,
  chain: CollectionChain
) {
  return fittingTypes(filters, CHAIN).some((type) =>
    TYPES.get(type)!.chains.has(chain)
  );
}

/** Whether any of a flag's values can still match. */
export function anyPossible(
  filters: CollectionFilters,
  trait: string,
  values: readonly string[]
) {
  return values.some(possibleIn(filters, trait));
}

/**
 * The other choices a list is narrowed by, said briefly: "Ghost Unidragon",
 * "Ghost Unidragon and Horn: Normal", "your other filters".
 */
export function narrowedBy(filters: CollectionFilters, trait: string) {
  // Only choices the rules know can narrow a list: never rarity or sale.
  const others = activeFilters(filters).filter(
    (chip) =>
      chipChoice(chip.key) !== null &&
      !chip.key.startsWith(`trait:${trait}:`) &&
      !(trait === CHAIN && chip.key.startsWith("chain:")) &&
      !(trait === "Glitter" && chip.key === "flag:glitter")
  );
  if (others.length === 0) return "your other filters";
  if (others.length === 1) return others[0].label;
  if (others.length === 2) return `${others[0].label} and ${others[1].label}`;
  return "your other filters";
}

/** The trait (or chain) a chip stands for, and its values. */
function chipChoice(key: string): { trait: string; values: string[] } | null {
  if (key.startsWith("chain:"))
    return { trait: CHAIN, values: [key.slice("chain:".length)] };
  if (key.startsWith("trait:")) {
    const [, trait, ...rest] = key.split(":");
    return { trait, values: [rest.join(":")] };
  }
  if (key.startsWith("flag:")) {
    const flag = FLAGS.find((item) => `flag:${item.id}` === key);
    return flag ? { trait: flag.traitType, values: [] } : null;
  }
  return null;
}

function choicePossible(
  filters: CollectionFilters,
  trait: string,
  values: readonly string[]
) {
  if (trait === CHAIN)
    return values.some((chain) =>
      chainPossible(filters, chain as CollectionChain)
    );
  return anyPossible(filters, trait, values);
}

/** The filters with only one chip's choice left of its kind. */
function only(
  filters: CollectionFilters,
  trait: string,
  values: readonly string[]
): CollectionFilters {
  if (trait === CHAIN)
    return { ...filters, chains: values as CollectionChain[] };
  return { ...filters, traits: { ...filters.traits, [trait]: [...values] } };
}

/** A chip whose choice cannot match with the others, and what it clashes with. */
export type Clash = { chip: ActiveFilter; with: ActiveFilter | null };

/**
 * Chips whose choice cannot match with the others. Each names the one other
 * chip it clashes with, when a single one is to blame.
 */
export function clashes(filters: CollectionFilters): Clash[] {
  const chips = activeFilters(filters);
  const choiceOf = (chip: ActiveFilter) => {
    const choice = chipChoice(chip.key);
    if (!choice) return null;
    return {
      trait: choice.trait,
      values: choice.values.length
        ? choice.values
        : selectedValues(filters, choice.trait)
    };
  };
  const found: Clash[] = [];
  for (const chip of chips) {
    const choice = choiceOf(chip);
    if (!choice || choicePossible(filters, choice.trait, choice.values))
      continue;
    const blame = chips.find((other) => {
      const with_ = other.key === chip.key ? null : choiceOf(other);
      if (!with_ || with_.trait === choice.trait) return false;
      const pair = only(
        only({ ...filters, traits: {}, chains: [] }, with_.trait, with_.values),
        choice.trait,
        choice.values
      );
      return !choicePossible(pair, choice.trait, choice.values);
    });
    found.push({ chip, with: blame ?? null });
  }
  return found;
}

/**
 * The clashes said once each: "Horn: Normal can't go with Ghost Unidragon".
 * A pair that blames each other is one sentence.
 */
export function clashSentences(found: readonly Clash[]) {
  const said = new Set<string>();
  const sentences: string[] = [];
  for (const clash of found) {
    const pair = [clash.chip.key, clash.with?.key ?? ""].sort().join("|");
    if (said.has(pair)) continue;
    said.add(pair);
    sentences.push(
      `${clash.chip.label} can’t go with ${clash.with?.label ?? "your other filters"}`
    );
  }
  return sentences;
}
