/**
 * The filter dependencies map, as the research states it. The filter applies
 * the stated rules through rules.ts, together with the Type x property
 * matrix in typeMatrix.ts; a `differs` note only says what exists today.
 */

export const MAP_CHECKED = "14 December 2026";

/** yes: every one has it; some: only part; no: none; unchecked: a question. */
export type Availability = "yes" | "some" | "no" | "unchecked";

/**
 * What one choice means for the others: the rules a filter could follow.
 * `stated` marks a rule given by the research; `differs` says where today's
 * data does not follow it yet.
 */
export type Dependency = {
  when: string;
  then: string;
  stated?: boolean;
  differs?: string;
};

export const DEPENDENCIES: Dependency[] = [
  {
    when: "A Fusion Type is chosen",
    then: "Background offers Mountain Range, Grassland, Matic Bay, Haunted Hills and Winter Wonderland. Every one of the 11 Fusion Types can have all five.",
    stated: true,
    differs:
      "Every Fusion Yunipal was read: Winter Wonderland is not yet on Rainbow Unibranch, Unikles, Uniaqua or Unidragon, and Haunted Hills not yet on those four or Rainbow Uniturtle."
  },
  {
    when: "A Ghost Type is chosen",
    then: "Horn offers Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang and Diamond Spear, and Background offers Phantom Summit, Spirit Bay and Ghostland. Every one of the 11 Ghost Types can have all of them.",
    stated: true,
    differs:
      "Every Ghost Yunipal was read (1,998). Not yet seen: Silver Claw on Ghost Unibranch; Shadow Branch on Ghost Unikles; Wicked Spear and Diamond Spear on Ghost Uniaqua; Ghost Unidragon has no Shadow Branch, Ivory Fang, Wicked Spear, Diamond Spear or Ghostland."
  },
  {
    when: "A Fusion Type is chosen",
    then: "Horn offers Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang and Diamond Spear. Every one of the 11 Fusion Types can have all ten.",
    stated: true,
    differs:
      "Every Fusion Yunipal was read: Rainbow Unidragon has no Diamond Spear yet, and Rainbow Uniaqua only 2. The other 9 have all ten."
  },
  {
    when: "Unipanda is chosen",
    then: "Background offers Winter Wonderland Santa, as for the other 7 Extended Types.",
    stated: true,
    differs:
      "Counted: no Unipanda has it yet. Its 51 Yunipals are all on the other 7 Extended Types."
  },
  {
    when: "An OG Type is chosen",
    then: "Horn offers Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear, Normal, Silver Curved, Wide, Twisted Wood, Spearhead, Diamond and Ivory Curl. Every one of the 11 OG Types can have all 17.",
    stated: true,
    differs:
      "Counted: Uniturtle and Unidragon have no Ivory Curl yet. The other 9 OG Types have all 17 today."
  },
  {
    when: "Base is chosen",
    then: "Every Type stays in Type: all 127 can live on Base.",
    stated: true,
    differs:
      "8 Types have none on Base today: The Dancefloor, Moonrock x Morningstar Egg, Polkastarter Egg, Genesis Island Land Ticket, Polygon Unifairy, Tixl Unibranch, Polkadot Unidonkey and Ukrainian Unidragon."
  },
  {
    when: "A Special and Partnership Type is chosen, other than the three Babydragons",
    then: "Horn offers Golden Horn, Spiral Horn, Candy Cane, Silver Edge, Silver Claw, Dragon Claw, Shadow Branch, Ivory Fang, Wicked Spear and Diamond Spear. Every one of these 33 Types can have all ten.",
    stated: true,
    differs:
      "Only 5 of the 33 have all ten today. 4 Bitcoin Unidragons on Ethereum also have older Horns: Normal, Twisted Wood, Wide and Silver Curved. Satoshi, Polkastarter and Moonrock x Morningstar Babydragon have only Baby Horn."
  },
  {
    when: "Flame of a Purple Fire Binance Babydragon is chosen",
    then: "Chain, First minted on and Booster opened on can be Ethereum as well as BNB Chain and Base. Background offers Phantom Summit and Ghostland.",
    stated: true,
    differs:
      "Only 6 exist today: 5 on BNB Chain and 1 on Base, all on Phantom Summit."
  },
  {
    when: "A Ghost Type is chosen",
    then: "Glitter offers only plain Glitter, not Gold Glitter, Crystal Glitter, Sapphire Field or Matrix Shield. Every one of the 11 Ghost Types can have it.",
    stated: true,
    differs:
      "29 Ghost Yunipals have Glitter today, on 7 Types. Ghost Uniturtle, Ghost Unibranch, Ghost Uniaqua and Ghost Unidragon have none yet."
  },
  {
    when: "Ghost Unidragon is chosen",
    then: "Chain, First minted on and Booster opened on can be Ethereum as well as Polygon, BNB Chain and Base.",
    stated: true,
    differs:
      "Ghost Unidragon lives only on Polygon (2), BNB Chain (5) and Base (6) today."
  },
  {
    when: "A Crystal Type is chosen",
    then: "Horn offers Silver Edge, Spiral Horn, Golden Horn, Candy Cane, Shadow Branch, Silver Claw, Ivory Fang, Dragon Claw, Diamond Spear and Wicked Spear. Color offers Green, Blue, Red, Yellow, Purple, Rose Gold, White Gold, Black and Pure Gold. Every Crystal Type can have all of them.",
    stated: true,
    differs:
      "Diamond Spear is on only 4 Crystal Types today, Black only on Crystal Unichick, and Pure Gold only on Crystal Unidonkey (4)."
  },
  {
    when: "Crystal Unidragon is chosen",
    then: "Chain, First minted on and Booster opened on can be Ethereum as well as BNB Chain and Base.",
    stated: true,
    differs:
      "Crystal Unidragon lives only on BNB Chain (17) and Base (15) today."
  },
  {
    when: "An Exo Type is chosen",
    then: "Color, Background and Horn offer only the Exo values: 7 Colors, 6 Backgrounds and 10 Horns. Every Exo Type has all of them, and no other Type has any."
  },
  {
    when: "A Babies species is chosen",
    then: "First minted on offers Ethereum, BNB Chain and Polygon, and Booster opened on offers Ethereum, Binance Smart Chain and Polygon.",
    stated: true
  },
  {
    when: "One of the 19 main species is chosen (Unidonkey to Unizilla)",
    then: "Color offers only Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold and Pure Gold. Every one of the 19 species can have all nine.",
    stated: true
  },
  {
    when: "Black, Rose Gold, White Gold or Pure Gold is chosen",
    then: "Besides the main species, only baby species (Black) and Crystal Types can match."
  },
  {
    when: "Glitter is chosen",
    then: "XDEFI Unioctopus, Realm Uniphoenix, Popcorn Uniair, Brokoli Uniturtle, Codyfight Uniair, Binance Smart Chain Unidragon, Dogecoin Unishiba, Skill Guilds Unikles, Reef Uniaqua, the three Moonie Uniairs, Polkastarter Babydragon and Moonrock x Morningstar Babydragon stay in Type: they can have Glitter.",
    stated: true,
    differs: "None of these 14 Types has Glitter yet."
  },
  {
    when: "An Exo Type is chosen",
    then: "Glitter offers Glitter, Sapphire Field and Matrix Shield: every Exo Type can have all three.",
    stated: true
  },
  {
    when: "Sapphire Field or Matrix Shield is chosen",
    then: "Only the 11 Exo Types can match."
  },
  {
    when: "A Crystal Type is chosen",
    then: "Glitter offers Glitter, Gold Glitter and Crystal Glitter: every Crystal Type can have all three.",
    stated: true,
    differs:
      "Gold Glitter is on 4 Yunipals in all, every one Crystal (Uniaqua 2, Unicursed 1, Uniturtle 1). Crystal Unidragon and Crystal Unikles have no glitter yet."
  },
  {
    when: "A baby species is chosen",
    then: "Horn offers only Baby Horn. Background offers only Green Gardens, except Binance Mountain Range for Binance Baby Unidragon."
  },
  {
    when: "A Binance Baby species is chosen",
    then: "Only Base can match: every Binance Baby lives on Base."
  },
  {
    when: "A Type with a signature look is chosen",
    then: "Color and Background offer only its own value: one each, listed under Signature looks.",
    stated: true
  },
  {
    when: "One of the Colors, Horns or Backgrounds below is chosen",
    then: "Only the Types it belongs to can match; choosing other Types rules it out.",
    stated: true
  },
  {
    when: "A signature Color or Background is chosen",
    then: "Only its Type can match, or the few Types that share it.",
    stated: true
  },
  {
    when: "Rank is chosen",
    then: "Only the 11 Exo Types can match: no other Type has a Rank.",
    stated: true
  },
  {
    when: "Celestial is on",
    then: "Only the 11 Exo Types can match.",
    stated: true
  },
  {
    when: "Sound (music) is chosen",
    then: "Only The Dancefloor and MEME Unipangolin can match.",
    stated: true
  },
  {
    when: "First edition is on",
    then: "Only OG Yunipals can match.",
    stated: true
  },
  {
    when: "Airdrop is on",
    then: "Only the 36 Special and Partnership Types, the 4 Portal ingredients, Christmas Unibranch, Ghost Portal and Ukrainian Unidragon can match.",
    stated: true,
    differs:
      "Counted: in Other, Airdrop is on Christmas Unibranch (all 119), Ghost Portal (21) and Ukrainian Unidragon (its only one), and no other Other Type. Portal ingredients: 578 (Hoof of a Green Unidonkey 443, Star of a Blue Baby Unifairy 79, Feather of a Blue Uniphoenix 52, Flame of a Purple Fire Binance Babydragon 4). Outside these Types it is still on Baby Unibranch (8) and Unibranch (5). Monero Unicursed, Cardano Unibranch, Binance Smart Chain Unidragon, Dogecoin Unishiba, Skill Guilds Unikles and MEME Unipangolin have none yet."
  },
  {
    when: "An Exo Type is chosen",
    then: "Chain offers only Solana and Base: Exo Types live nowhere else.",
    stated: true,
    differs: "20 Exomons live on Polygon today, all minted on Solana."
  },
  {
    when: "Ethereum, Polygon or BNB Chain is the only chain chosen",
    then: "No Exo Type can match."
  },
  {
    when: "Polygon is the only chain chosen",
    then: "No Crystal Type can match."
  },
  {
    when: "Any chain is chosen",
    then: "First minted on and Booster opened on add nothing: outside Base, every Yunipal lives where it was minted. Exomons on Base were minted on Solana."
  }
];

/**
 * Types with a Color and Background of their own, from the research list and
 * checked against the indexer. `listed` notes where the list said otherwise.
 */
export type SignatureLook = {
  type: string;
  color: string;
  background: string;
  listed?: string;
};

export const SIGNATURE_LOOKS: SignatureLook[] = [
  {
    type: "Ukrainian Unidonkey",
    color: "Yellow & Blue",
    background: "Kyiv",
    listed: "Not in the list; shares its look with Ukrainian Unidragon"
  },
  {
    type: "Ukrainian Unidragon",
    color: "Yellow & Blue",
    background: "Kyiv",
    listed: "Background missing in the list"
  },
  {
    type: "Rainbow Portal",
    color: "Rainbow Prism",
    background: "Grassland"
  },
  {
    type: "Colchian Unidragon",
    color: "Gleaming Gold",
    background: "Chamber of Treasures"
  },
  {
    type: "Polkadot Unidonkey",
    color: "Gleaming Pink",
    background: "Relay Chain"
  },
  {
    type: "Tixl Unibranch",
    color: "Supersonic Blue",
    background: "The Autobahn Network"
  },
  {
    type: "Moonie Bitty Uniair",
    color: "Maximalist Blue",
    background: "Moon Rocket"
  },
  {
    type: "Moonie Ettie Uniair",
    color: "Low Cap Green",
    background: "Moon Rocket",
    listed: "Color listed as Moonie Ettie Uniair"
  },
  {
    type: "Moonie Doggie Uniair",
    color: "Moonboy Yellow",
    background: "Moon Rocket"
  },
  {
    type: "Chainlink Uniturtle",
    color: "Pacific White",
    background: "Oracle Ocean"
  },
  {
    type: "Sushi Unisheep",
    color: "Neon Nights",
    background: "Shoyu Restaurant"
  },
  {
    type: "Polygon Unifairy",
    color: "Cybertronic Purple",
    background: "The Polyverse"
  },
  { type: "Reef Uniaqua", color: "Byzantium", background: "Coral Reef" },
  {
    type: "Genesis Island Land Ticket",
    color: "Paper White",
    background: "Grassland Archipelago"
  },
  {
    type: "Skill Guilds Unikles",
    color: "Darkest Blue",
    background: "Skill City"
  },
  {
    type: "YOP Unichick",
    color: "Galactic Violet",
    background: "DeFi Launch Pad",
    listed:
      "Background listed as Rocket Pre Launch and Rocket Launched: those are its Variants"
  },
  {
    type: "PancakeSwap Uniair",
    color: "Pancake Yellow",
    background: "The Pancake Bakery"
  },
  {
    type: "Dogecoin Unishiba",
    color: "Cosmic Caramel",
    background: "Doge Universe"
  },
  {
    type: "Binance Smart Chain Unidragon",
    color: "Volcanic Grey",
    background: "Twilight Mountain Range"
  },
  {
    type: "Codyfight Uniair",
    color: "Neon Green",
    background: "Codyfight Arena"
  },
  { type: "Neo Unigiraffe", color: "N3 Green", background: "Neoverse" },
  {
    type: "Polkadex Unikles",
    color: "Lightning Black",
    background: "Polkadex Parachain"
  },
  {
    type: "Engines of Fury Unitiger",
    color: "P2E Orange",
    background: "$FURY Arena"
  },
  {
    type: "Popcorn Uniair",
    color: "Buttery Yellow",
    background: "Popcorn Network"
  },
  { type: "Brokoli Uniturtle", color: "Basil Green", background: "Green Reef" },
  {
    type: "Realm Uniphoenix",
    color: "Luminous Carbon",
    background: "Another Realm"
  },
  {
    type: "XDEFI Unioctopus",
    color: "Oceanic",
    background: "Multichain Ocean"
  },
  {
    type: "Ethereum Unikles",
    color: "Majestic Violet",
    background: "Decentralized Empire"
  },
  {
    type: "Old Master Unicursed",
    color: "Memeingful Black",
    background: "Old Master Meme Gallery"
  },
  {
    type: "Elrond Unidragon",
    color: "Midnight Blue",
    background: "Metropolis"
  },
  {
    type: "Polite Raptors Unidonkey",
    color: "Zebra",
    background: "Hunting Grounds",
    listed: "Background listed as Hunting Groun"
  },
  {
    type: "Christmas Unibranch",
    color: "Chocolate Brown",
    background: "Winter Wonderland"
  },
  {
    type: "tofu Unizilla",
    color: "Beasty Green",
    background: "SCV Finance City"
  },
  {
    type: "MultiVAC Unipanda",
    color: "Sharding Blue",
    background: "Mainframe"
  },
  {
    type: "Cardano Unibranch",
    color: "Ada Blue",
    background: "Ouroboros Network",
    listed: "Color listed as Cardano Unibranch"
  },
  {
    type: "Bitcoin Unidragon",
    color: "Gold",
    background: "Moonlight Bitcoin Land"
  },
  {
    type: "Glitched Unidonkey",
    color: "Binary Shadow",
    background: "Deep Sky Network"
  },
  {
    type: "Monero Unicursed",
    color: "Secret Orange",
    background: "Hidden Lands"
  }
];

/** Colors and Backgrounds that more than one Type has. */
export type SharedLook = {
  property: "Color" | "Background";
  value: string;
  total: number;
  types: string;
  open?: string;
};

export const SHARED_LOOKS: SharedLook[] = [
  {
    property: "Background",
    value: "Moon Rocket",
    total: 36,
    types: "Moonie Bitty Uniair, Moonie Ettie Uniair and Moonie Doggie Uniair"
  },
  {
    property: "Color",
    value: "Yellow & Blue",
    total: 80,
    types: "Ukrainian Unidonkey (79) and Ukrainian Unidragon (1)"
  },
  {
    property: "Background",
    value: "Kyiv",
    total: 80,
    types: "Ukrainian Unidonkey (79) and Ukrainian Unidragon (1)"
  },
  {
    property: "Color",
    value: "Volcanic Grey",
    total: 403,
    types:
      "Binance Smart Chain Unidragon (40) and Binance Baby Unidragon (363, Base only)"
  },
  {
    property: "Color",
    value: "Gold",
    total: 179,
    types: "Bitcoin Unidragon (92) and Satoshi Babydragon (87)"
  },
  {
    property: "Background",
    value: "Winter Wonderland",
    total: 16_545,
    types:
      "Christmas Unibranch and the rarer species: Unishiba, Uniphoenix, Unigiraffe, Unioctopus, Unibull, Unitiger, Unipanda and Unizilla",
    open: "Being counted Type by Type."
  },
  {
    property: "Background",
    value: "Grassland",
    total: 194_674,
    types:
      "Rainbow Portal, Mysterious Egg, the Rainbow Types and the main and rarer species",
    open: "Being counted Type by Type."
  }
];

/**
 * Colors, Horns and Backgrounds that only certain Types have, from the
 * research and checked against the indexer. `exact`: the Types' Yunipals add
 * up to the value's whole count, so every one of them has it.
 */
export type ValueRule = {
  property: "Color" | "Horn" | "Background";
  values: string[];
  types: string;
  total: number;
  exact: boolean;
  note?: string;
  open?: string;
  stated?: boolean;
  differs?: string;
};

export const VALUE_RULES: ValueRule[] = [
  {
    property: "Color",
    values: [
      "Circuit Green",
      "Steely Blue",
      "Corrosive Red",
      "Radiant Yellow",
      "Cyber Purple",
      "Predator Black",
      "Solid Gold"
    ],
    types: "Exomons: every one of the 11 Exo Types has all seven",
    total: 11_835,
    exact: true,
    note: "Every Exo Yunipal was read."
  },
  {
    property: "Horn",
    values: [
      "Sterling Edge",
      "Radial Horn",
      "Titan Horn",
      "Cyclone Cane",
      "Iron Claw",
      "Delta Claw",
      "Shadow Helix",
      "Bionic Fang",
      "Exospear",
      "Mercury Spear"
    ],
    types: "Exomons: every one of the 11 Exo Types has all ten",
    total: 11_835,
    exact: true,
    note: "Every Exo Yunipal was read."
  },
  {
    property: "Color",
    values: ["Rainbow Prism"],
    types: "Rainbow Portal",
    total: 78,
    exact: true,
    note: "Always on Grassland."
  },
  {
    property: "Horn",
    values: ["Baby Horn"],
    types:
      "The 6 OG baby species, the 6 Binance Baby species, and Moonrock x Morningstar Babydragon, Polkastarter Babydragon and Satoshi Babydragon",
    total: 58_481,
    exact: true,
    stated: true,
    note: "Every one of them has it. Star of a Blue Baby Unifairy and Flame of a Purple Fire Binance Babydragon have no Horn."
  },
  {
    property: "Background",
    values: ["Dancefloor"],
    types: "The Dancefloor and MEME Unipangolin",
    total: 331,
    exact: true
  },
  {
    property: "Background",
    values: ["Moon"],
    types: "Satoshi Babydragon",
    total: 87,
    exact: true
  },
  {
    property: "Background",
    values: ["Kyiv"],
    types: "Ukrainian Unidonkey and Ukrainian Unidragon",
    total: 80,
    exact: true
  },
  {
    property: "Background",
    values: ["DeFi Launch Pad", "Defi Launch Pad"],
    types: "YOP Unichick",
    total: 27,
    exact: true,
    note: "The same Background is spelled two ways: 25 and 2."
  },
  {
    property: "Background",
    values: ["Green Gardens"],
    types:
      "The 6 OG baby species and 5 Binance Baby species: all but Binance Baby Unidragon",
    total: 57_824,
    exact: true
  },
  {
    property: "Background",
    values: ["Binance Mountain Range"],
    types: "Binance Baby Unidragon",
    total: 363,
    exact: true
  },
  {
    property: "Background",
    values: ["Crystal Cavern"],
    types: "The 11 Crystal Types",
    total: 4_630,
    exact: true
  },
  {
    property: "Background",
    values: ["Ghostland"],
    types:
      "Ghost Types, Hoof of a Green Unidonkey, Feather of a Blue Uniphoenix, Star of a Blue Baby Unifairy and Flame of a Purple Fire Binance Babydragon",
    total: 204,
    exact: false,
    note: "Only some of them: these Types have 3,437 Yunipals.",
    open: "Being counted Type by Type to confirm no other Type has it."
  },
  {
    property: "Background",
    values: [
      "Exopolis",
      "Assembly Lab",
      "Genesis Factory",
      "Nocturnal Genesis Factory",
      "R&D Headquarters",
      "Virtual Testing Realm"
    ],
    types: "Exomons: every one of the 11 Exo Types has all six",
    total: 11_835,
    exact: true,
    note: "Virtual Testing Realm was not in the research list, but is Exomon only too. Together the six cover every Exomon."
  }
];

/** Which Types are baby species, from the research. */
export type SpeciesGroup = {
  title: string;
  types: string[];
  total: number;
  note?: string;
};

export const BABY_SPECIES: SpeciesGroup[] = [
  {
    title: "OG baby species",
    types: [
      "Baby Unichick",
      "Baby Unifairy",
      "Baby Unikles",
      "Baby Unibranch",
      "Baby Uniaqua",
      "Baby Unidragon"
    ],
    total: 56_261,
    note: "Baby Horn on Green Gardens, every one. On Ethereum, Polygon, BNB Chain and Base."
  },
  {
    title: "Binance Baby species",
    types: [
      "Binance Baby Unidragon",
      "Baby Unicursed",
      "Baby Uniair",
      "Baby Unidonkey",
      "Baby Uniturtle",
      "Baby Unisheep"
    ],
    total: 1_926,
    note: "Baby Horn, every one. Base only. Binance Baby Unidragon is on Binance Mountain Range, the other five on Green Gardens."
  },
  {
    title: "Not baby species",
    types: [
      "Satoshi Babydragon",
      "Polkastarter Babydragon",
      "Moonrock x Morningstar Babydragon",
      "Star of a Blue Baby Unifairy",
      "Flame of a Purple Fire Binance Babydragon"
    ],
    total: 516,
    note: "Baby in the name only. The three Babydragons have Baby Horn too; the other two have no Horn."
  }
];
