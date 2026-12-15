/**
 * Every Type sorted into its version, in the research's order. Lists of Types
 * show these groups in their default order; any other order drops them.
 */
export type TypeVersion = { name: string; types: readonly string[] };

export const TYPE_VERSIONS: TypeVersion[] = [
  {
    name: "OG",
    types: [
      "Unidonkey",
      "Unisheep",
      "Unifairy",
      "Unichick",
      "Unicursed",
      "Uniair",
      "Uniturtle",
      "Unikles",
      "Unibranch",
      "Uniaqua",
      "Unidragon"
    ]
  },
  {
    name: "Extended",
    types: [
      "Unishiba",
      "Uniphoenix",
      "Unigiraffe",
      "Unioctopus",
      "Unibull",
      "Unitiger",
      "Unipanda",
      "Unizilla"
    ]
  },
  {
    name: "Babies",
    types: [
      "Baby Unichick",
      "Baby Unifairy",
      "Baby Unikles",
      "Baby Unibranch",
      "Baby Uniaqua",
      "Baby Unidragon"
    ]
  },
  {
    name: "Exomons",
    types: [
      "Exodonkey",
      "Exochick",
      "Exosheep",
      "Exofairy",
      "Exocursed",
      "Exokles",
      "Exoair",
      "Exoturtle",
      "Exobranch",
      "Exoaqua",
      "Exodragon"
    ]
  },
  {
    name: "Crystals",
    types: [
      "Crystal Unidonkey",
      "Crystal Unisheep",
      "Crystal Unichick",
      "Crystal Unifairy",
      "Crystal Unicursed",
      "Crystal Uniturtle",
      "Crystal Uniair",
      "Crystal Unikles",
      "Crystal Unibranch",
      "Crystal Uniaqua",
      "Crystal Unidragon"
    ]
  },
  {
    name: "Fusion",
    types: [
      "Rainbow Unidonkey",
      "Rainbow Unisheep",
      "Rainbow Unicursed",
      "Rainbow Unichick",
      "Rainbow Unifairy",
      "Rainbow Uniturtle",
      "Rainbow Uniair",
      "Rainbow Unibranch",
      "Rainbow Unikles",
      "Rainbow Uniaqua",
      "Rainbow Unidragon"
    ]
  },
  {
    name: "Ghost",
    types: [
      "Ghost Unisheep",
      "Ghost Unidonkey",
      "Ghost Unifairy",
      "Ghost Unichick",
      "Ghost Unicursed",
      "Ghost Unikles",
      "Ghost Uniturtle",
      "Ghost Uniair",
      "Ghost Unibranch",
      "Ghost Uniaqua",
      "Ghost Unidragon"
    ]
  },
  {
    name: "Portal ingredients",
    types: [
      "Hoof of a Green Unidonkey",
      "Star of a Blue Baby Unifairy",
      "Flame of a Purple Fire Binance Babydragon",
      "Feather of a Blue Uniphoenix"
    ]
  },
  {
    name: "Binance baby",
    types: [
      "Binance Baby Unidragon",
      "Baby Unicursed",
      "Baby Uniair",
      "Baby Unidonkey",
      "Baby Uniturtle",
      "Baby Unisheep"
    ]
  },
  {
    name: "Special and Partnership",
    types: [
      "Monero Unicursed",
      "Glitched Unidonkey",
      "Cardano Unibranch",
      "MultiVAC Unipanda",
      "tofu Unizilla",
      "Polite Raptors Unidonkey",
      "Moonrock x Morningstar Babydragon",
      "Polkastarter Babydragon",
      "Bitcoin Unidragon",
      "Satoshi Babydragon",
      "Old Master Unicursed",
      "Elrond Unidragon",
      "Ethereum Unikles",
      "XDEFI Unioctopus",
      "Engines of Fury Unitiger",
      "Realm Uniphoenix",
      "Popcorn Uniair",
      "Neo Unigiraffe",
      "Brokoli Uniturtle",
      "Codyfight Uniair",
      "Binance Smart Chain Unidragon",
      "Polkadex Unikles",
      "Dogecoin Unishiba",
      "Skill Guilds Unikles",
      "PancakeSwap Uniair",
      "YOP Unichick",
      "Reef Uniaqua",
      "MEME Unipangolin",
      "Moonie Doggie Uniair",
      "Sushi Unisheep",
      "Chainlink Uniturtle",
      "Polygon Unifairy",
      "Moonie Ettie Uniair",
      "Moonie Bitty Uniair",
      "Tixl Unibranch",
      "Polkadot Unidonkey"
    ]
  },
  {
    name: "Other",
    types: [
      "Colchian Unidragon",
      "Rainbow Portal",
      "Ghost Portal",
      "Mysterious Egg",
      "The Dancefloor",
      "Christmas Unibranch",
      "Ukrainian Unidonkey",
      "Moonrock x Morningstar Egg",
      "Polkastarter Egg",
      "Genesis Island Land Ticket",
      "Winter Wonderland NFB",
      "Ukrainian Unidragon"
    ]
  }
];

/** Where a Type the list does not know yet goes. */
const NOT_GROUPED = "Not grouped yet";

const POSITION = new Map(
  TYPE_VERSIONS.flatMap((version, group) =>
    version.types.map((type, index) => [type, { group, index }] as const)
  )
);

export type VersionGroup<T> = { name: string; items: T[] };

/**
 * Sorts items into their versions, each in the research's order. Versions
 * with no items drop out; unknown Types come last.
 */
export function groupByVersion<T>(
  items: readonly T[],
  typeOf: (item: T) => string
): VersionGroup<T>[] {
  const groups: VersionGroup<T>[] = TYPE_VERSIONS.map((version) => ({
    name: version.name,
    items: []
  }));
  const unknown: T[] = [];
  for (const item of items) {
    const at = POSITION.get(typeOf(item));
    if (at) groups[at.group].items.push(item);
    else unknown.push(item);
  }
  for (const group of groups) {
    group.items.sort(
      (a, b) =>
        (POSITION.get(typeOf(a))?.index ?? 0) -
        (POSITION.get(typeOf(b))?.index ?? 0)
    );
  }
  if (unknown.length) groups.push({ name: NOT_GROUPED, items: unknown });
  return groups.filter((group) => group.items.length > 0);
}
