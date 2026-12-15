import type { DisplayChainId } from "@/data/chains";

import type { Availability } from "./dependencies";

/*
 * Every Type against every property, read from the Yunipals indexer on
 * 14 December 2026. Generated: edit the research, not this file by hand.
 *
 * Chain counts and the Extras are exact counts. Look, Origin and Numbers
 * come from samples of up to 100 Yunipals of each Type on each chain,
 * so a value missing from the sample is a question, not a no.
 */

export const MATRIX_SAMPLE = 100;

export type MatrixColumn = {
  id: string;
  label: string;
  group: string;
  hint?: string;
  chain?: DisplayChainId;
};

/** Whether the Type has the property, and a short note such as a count. */
export type MatrixCell = [is: Availability, note?: string];

export type TypeRow = {
  type: string;
  total: number;
  cells: Record<string, MatrixCell>;
};

export const MATRIX_COLUMNS: MatrixColumn[] = [
  { id: "ethereum", label: "Ethereum", group: "Lives on", chain: "ethereum" },
  { id: "polygon", label: "Polygon", group: "Lives on", chain: "polygon" },
  { id: "bnb", label: "BNB Chain", group: "Lives on", chain: "bnb" },
  { id: "solana", label: "Solana", group: "Lives on", chain: "solana" },
  { id: "base", label: "Base", group: "Lives on", chain: "base" },
  { id: "Color", label: "Color", group: "Look" },
  { id: "Horn", label: "Horn", group: "Look" },
  { id: "Background", label: "Background", group: "Look" },
  { id: "Glitter", label: "Glitter", group: "Extras" },
  { id: "First Edition", label: "First edition", group: "Extras" },
  { id: "Airdrop", label: "Airdrop", group: "Extras" },
  { id: "Celestial", label: "Celestial", group: "Extras" },
  { id: "Sound", label: "Sound (music)", group: "Extras" },
  { id: "Variant", label: "Variant", group: "Extras" },
  { id: "Origin Chain", label: "First minted on", group: "Origin" },
  { id: "Opening Network", label: "Booster opened on", group: "Origin" },
  { id: "Rank", label: "Rank", group: "Numbers" }
];

export const TYPE_ROWS: TypeRow[] = [
  {
    type: "Baby Uniair",
    total: 330,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Green, Blue, Red, Yellow, Purple, Black"],
      Horn: ["yes", "Baby Horn"],
      Background: ["yes", "Green Gardens"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain"],
      "Opening Network": ["yes", "Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Baby Uniaqua",
    total: 3107,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Green, Blue, Red, Yellow, Purple"],
      Horn: ["yes", "Baby Horn"],
      Background: ["yes", "Green Gardens"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, BNB Chain, Polygon"],
      "Opening Network": ["yes", "Ethereum, Binance Smart Chain, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Baby Unibranch",
    total: 6929,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Green, Blue, Red, Yellow, Purple, Black"],
      Horn: ["yes", "Baby Horn"],
      Background: ["yes", "Green Gardens"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, BNB Chain, Polygon"],
      "Opening Network": ["yes", "Ethereum, Binance Smart Chain, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Baby Unichick",
    total: 20282,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Green, Blue, Red, Yellow, Purple, Black"],
      Horn: ["yes", "Baby Horn"],
      Background: ["yes", "Green Gardens"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, BNB Chain, Polygon"],
      "Opening Network": ["yes", "Ethereum, Binance Smart Chain, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Baby Unicursed",
    total: 332,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Green, Blue, Red, Yellow, Purple, Black"],
      Horn: ["yes", "Baby Horn"],
      Background: ["yes", "Green Gardens"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain"],
      "Opening Network": ["yes", "Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Baby Unidonkey",
    total: 301,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Green, Blue, Red, Yellow, Purple, Black"],
      Horn: ["yes", "Baby Horn"],
      Background: ["yes", "Green Gardens"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain"],
      "Opening Network": ["yes", "Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Baby Unidragon",
    total: 1170,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Green, Blue, Red, Yellow, Purple, Black"],
      Horn: ["yes", "Baby Horn"],
      Background: ["yes", "Green Gardens"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, BNB Chain, Polygon"],
      "Opening Network": ["yes", "Ethereum, Binance Smart Chain, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Baby Unifairy",
    total: 16741,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Green, Blue, Red, Yellow, Purple, Black"],
      Horn: ["yes", "Baby Horn"],
      Background: ["yes", "Green Gardens"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, BNB Chain, Polygon"],
      "Opening Network": ["yes", "Ethereum, Binance Smart Chain, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Baby Unikles",
    total: 8032,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Green, Blue, Red, Yellow, Purple, Black"],
      Horn: ["yes", "Baby Horn"],
      Background: ["yes", "Green Gardens"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, BNB Chain, Polygon"],
      "Opening Network": ["yes", "Ethereum, Binance Smart Chain, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Baby Unisheep",
    total: 299,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Green, Blue, Red, Yellow, Purple, Black"],
      Horn: ["yes", "Baby Horn"],
      Background: ["yes", "Green Gardens"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain"],
      "Opening Network": ["yes", "Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Baby Uniturtle",
    total: 301,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Green, Blue, Red, Yellow, Purple, Black"],
      Horn: ["yes", "Baby Horn"],
      Background: ["yes", "Green Gardens"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain"],
      "Opening Network": ["yes", "Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Binance Baby Unidragon",
    total: 363,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Volcanic Grey"],
      Horn: ["yes", "Baby Horn"],
      Background: ["yes", "Binance Mountain Range"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: [
        "yes",
        "Yellow Fire, Red Fire, Green Fire, Blue Fire, Purple Fire, Binance Fire"
      ],
      "Origin Chain": ["yes", "BNB Chain"],
      "Opening Network": ["yes", "Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Binance Smart Chain Unidragon",
    total: 40,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Volcanic Grey"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Twilight Mountain Range"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, BNB Chain"],
      "Opening Network": ["yes", "Ethereum, Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Bitcoin Unidragon",
    total: 92,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Gold"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear, Normal, Silver Curved, Wide, Twisted Wood"
      ],
      Background: ["yes", "Moonlight Bitcoin Land"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum"],
      "Opening Network": ["yes", "Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Brokoli Uniturtle",
    total: 43,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Basil Green"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Green Reef"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Cardano Unibranch",
    total: 162,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Ada Blue"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Ouroboros Network"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Chainlink Uniturtle",
    total: 14,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Pacific White"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Oracle Ocean"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum"],
      "Opening Network": ["yes", "Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Christmas Unibranch",
    total: 119,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Chocolate Brown"],
      Horn: ["yes", "Antlers, Diamond Antlers"],
      Background: ["yes", "Winter Wonderland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain"],
      "Opening Network": ["yes", "Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Codyfight Uniair",
    total: 43,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Neon Green"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Codyfight Arena"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Colchian Unidragon",
    total: 3261,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Gleaming Gold"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Chamber of Treasures"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Crystal Uniair",
    total: 270,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Crystal Cavern"],
      Glitter: ["yes", "Glitter, Gold Glitter, Crystal Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Crystal Uniaqua",
    total: 63,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Crystal Cavern"],
      Glitter: ["yes", "Glitter, Gold Glitter, Crystal Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Crystal Unibranch",
    total: 151,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Crystal Cavern"],
      Glitter: ["yes", "Glitter, Gold Glitter, Crystal Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Crystal Unichick",
    total: 715,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Crystal Cavern"],
      Glitter: ["yes", "Glitter, Gold Glitter, Crystal Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Crystal Unicursed",
    total: 435,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Crystal Cavern"],
      Glitter: ["yes", "Glitter, Gold Glitter, Crystal Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Crystal Unidonkey",
    total: 899,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Crystal Cavern"],
      Glitter: ["yes", "Glitter, Gold Glitter, Crystal Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Crystal Unidragon",
    total: 32,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Crystal Cavern"],
      Glitter: ["yes", "Glitter, Gold Glitter, Crystal Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Crystal Unifairy",
    total: 673,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Crystal Cavern"],
      Glitter: ["yes", "Glitter, Gold Glitter, Crystal Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Crystal Unikles",
    total: 234,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Crystal Cavern"],
      Glitter: ["yes", "Glitter, Gold Glitter, Crystal Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Crystal Unisheep",
    total: 874,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Crystal Cavern"],
      Glitter: ["yes", "Glitter, Gold Glitter, Crystal Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Crystal Uniturtle",
    total: 284,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Crystal Cavern"],
      Glitter: ["yes", "Glitter, Gold Glitter, Crystal Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Dogecoin Unishiba",
    total: 37,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Cosmic Caramel"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Doge Universe"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, BNB Chain"],
      "Opening Network": ["yes", "Ethereum, Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Elrond Unidragon",
    total: 73,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Midnight Blue"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Metropolis"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum"],
      "Opening Network": ["yes", "Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Engines of Fury Unitiger",
    total: 56,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "P2E Orange"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "$FURY Arena"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Ethereum Unikles",
    total: 68,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Majestic Violet"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Decentralized Empire"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, BNB Chain"],
      "Opening Network": ["yes", "Ethereum, Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Exoair",
    total: 1066,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["yes"],
      base: ["yes"],
      Color: [
        "yes",
        "Circuit Green, Steely Blue, Corrosive Red, Radiant Yellow, Cyber Purple, Predator Black, Solid Gold"
      ],
      Horn: [
        "yes",
        "Sterling Edge, Radial Horn, Titan Horn, Cyclone Cane, Iron Claw, Delta Claw, Shadow Helix, Bionic Fang, Exospear, Mercury Spear"
      ],
      Background: [
        "yes",
        "Virtual Testing Realm, Nocturnal Genesis Factory, R&D Headquarters, Exopolis, Assembly Lab, Genesis Factory"
      ],
      Glitter: ["yes", "Glitter, Sapphire Field, Matrix Shield"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["yes", "Celestial, Golden Celestial"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Solana Mainnet"],
      "Opening Network": ["yes", "Solana"],
      Rank: ["yes", "12–9,580"]
    }
  },
  {
    type: "Exoaqua",
    total: 920,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["yes"],
      base: ["yes"],
      Color: [
        "yes",
        "Circuit Green, Steely Blue, Corrosive Red, Radiant Yellow, Cyber Purple, Predator Black, Solid Gold"
      ],
      Horn: [
        "yes",
        "Sterling Edge, Radial Horn, Titan Horn, Cyclone Cane, Iron Claw, Delta Claw, Shadow Helix, Bionic Fang, Exospear, Mercury Spear"
      ],
      Background: [
        "yes",
        "Virtual Testing Realm, Nocturnal Genesis Factory, R&D Headquarters, Exopolis, Assembly Lab, Genesis Factory"
      ],
      Glitter: ["yes", "Glitter, Sapphire Field, Matrix Shield"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["yes", "Celestial, Golden Celestial"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Solana Mainnet"],
      "Opening Network": ["yes", "Solana"],
      Rank: ["yes", "2–9,022"]
    }
  },
  {
    type: "Exobranch",
    total: 976,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["yes"],
      base: ["yes"],
      Color: [
        "yes",
        "Circuit Green, Steely Blue, Corrosive Red, Radiant Yellow, Cyber Purple, Predator Black, Solid Gold"
      ],
      Horn: [
        "yes",
        "Sterling Edge, Radial Horn, Titan Horn, Cyclone Cane, Iron Claw, Delta Claw, Shadow Helix, Bionic Fang, Exospear, Mercury Spear"
      ],
      Background: [
        "yes",
        "Virtual Testing Realm, Nocturnal Genesis Factory, R&D Headquarters, Exopolis, Assembly Lab, Genesis Factory"
      ],
      Glitter: ["yes", "Glitter, Sapphire Field, Matrix Shield"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["yes", "Celestial, Golden Celestial"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Solana Mainnet"],
      "Opening Network": ["yes", "Solana"],
      Rank: ["yes", "10–9,337"]
    }
  },
  {
    type: "Exochick",
    total: 1264,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["yes"],
      base: ["yes"],
      Color: [
        "yes",
        "Circuit Green, Steely Blue, Corrosive Red, Radiant Yellow, Cyber Purple, Predator Black, Solid Gold"
      ],
      Horn: [
        "yes",
        "Sterling Edge, Radial Horn, Titan Horn, Cyclone Cane, Iron Claw, Delta Claw, Shadow Helix, Bionic Fang, Exospear, Mercury Spear"
      ],
      Background: [
        "yes",
        "Virtual Testing Realm, Nocturnal Genesis Factory, R&D Headquarters, Exopolis, Assembly Lab, Genesis Factory"
      ],
      Glitter: ["yes", "Glitter, Sapphire Field, Matrix Shield"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["yes", "Celestial, Golden Celestial"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Solana Mainnet"],
      "Opening Network": ["yes", "Solana"],
      Rank: ["yes", "19–9,966"]
    }
  },
  {
    type: "Exocursed",
    total: 1153,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["yes"],
      base: ["yes"],
      Color: [
        "yes",
        "Circuit Green, Steely Blue, Corrosive Red, Radiant Yellow, Cyber Purple, Predator Black, Solid Gold"
      ],
      Horn: [
        "yes",
        "Sterling Edge, Radial Horn, Titan Horn, Cyclone Cane, Iron Claw, Delta Claw, Shadow Helix, Bionic Fang, Exospear, Mercury Spear"
      ],
      Background: [
        "yes",
        "Virtual Testing Realm, Nocturnal Genesis Factory, R&D Headquarters, Exopolis, Assembly Lab, Genesis Factory"
      ],
      Glitter: ["yes", "Glitter, Sapphire Field, Matrix Shield"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["yes", "Celestial, Golden Celestial"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Solana Mainnet"],
      "Opening Network": ["yes", "Solana"],
      Rank: ["yes", "23–9,852"]
    }
  },
  {
    type: "Exodonkey",
    total: 1311,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["yes"],
      base: ["yes"],
      Color: [
        "yes",
        "Circuit Green, Steely Blue, Corrosive Red, Radiant Yellow, Cyber Purple, Predator Black, Solid Gold"
      ],
      Horn: [
        "yes",
        "Sterling Edge, Radial Horn, Titan Horn, Cyclone Cane, Iron Claw, Delta Claw, Shadow Helix, Bionic Fang, Exospear, Mercury Spear"
      ],
      Background: [
        "yes",
        "Virtual Testing Realm, Nocturnal Genesis Factory, R&D Headquarters, Exopolis, Assembly Lab, Genesis Factory"
      ],
      Glitter: ["yes", "Glitter, Sapphire Field, Matrix Shield"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["yes", "Celestial, Golden Celestial"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Solana Mainnet"],
      "Opening Network": ["yes", "Solana"],
      Rank: ["yes", "6–9,990"]
    }
  },
  {
    type: "Exodragon",
    total: 507,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["yes"],
      base: ["yes"],
      Color: [
        "yes",
        "Circuit Green, Steely Blue, Corrosive Red, Radiant Yellow, Cyber Purple, Predator Black, Solid Gold"
      ],
      Horn: [
        "yes",
        "Sterling Edge, Radial Horn, Titan Horn, Cyclone Cane, Iron Claw, Delta Claw, Shadow Helix, Bionic Fang, Exospear, Mercury Spear"
      ],
      Background: [
        "yes",
        "Virtual Testing Realm, Nocturnal Genesis Factory, R&D Headquarters, Exopolis, Assembly Lab, Genesis Factory"
      ],
      Glitter: ["yes", "Glitter, Sapphire Field, Matrix Shield"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["yes", "Celestial, Golden Celestial"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Solana Mainnet"],
      "Opening Network": ["yes", "Solana"],
      Rank: ["yes", "30–6,619"]
    }
  },
  {
    type: "Exofairy",
    total: 1260,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["yes"],
      base: ["yes"],
      Color: [
        "yes",
        "Circuit Green, Steely Blue, Corrosive Red, Radiant Yellow, Cyber Purple, Predator Black, Solid Gold"
      ],
      Horn: [
        "yes",
        "Sterling Edge, Radial Horn, Titan Horn, Cyclone Cane, Iron Claw, Delta Claw, Shadow Helix, Bionic Fang, Exospear, Mercury Spear"
      ],
      Background: [
        "yes",
        "Virtual Testing Realm, Nocturnal Genesis Factory, R&D Headquarters, Exopolis, Assembly Lab, Genesis Factory"
      ],
      Glitter: ["yes", "Glitter, Sapphire Field, Matrix Shield"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["yes", "Celestial, Golden Celestial"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Solana Mainnet"],
      "Opening Network": ["yes", "Solana"],
      Rank: ["yes", "56–9,973"]
    }
  },
  {
    type: "Exokles",
    total: 1092,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["yes"],
      base: ["yes"],
      Color: [
        "yes",
        "Circuit Green, Steely Blue, Corrosive Red, Radiant Yellow, Cyber Purple, Predator Black, Solid Gold"
      ],
      Horn: [
        "yes",
        "Sterling Edge, Radial Horn, Titan Horn, Cyclone Cane, Iron Claw, Delta Claw, Shadow Helix, Bionic Fang, Exospear, Mercury Spear"
      ],
      Background: [
        "yes",
        "Virtual Testing Realm, Nocturnal Genesis Factory, R&D Headquarters, Exopolis, Assembly Lab, Genesis Factory"
      ],
      Glitter: ["yes", "Glitter, Sapphire Field, Matrix Shield"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["yes", "Celestial, Golden Celestial"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Solana Mainnet"],
      "Opening Network": ["yes", "Solana"],
      Rank: ["yes", "43–9,616"]
    }
  },
  {
    type: "Exosheep",
    total: 1261,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["yes"],
      base: ["yes"],
      Color: [
        "yes",
        "Circuit Green, Steely Blue, Corrosive Red, Radiant Yellow, Cyber Purple, Predator Black, Solid Gold"
      ],
      Horn: [
        "yes",
        "Sterling Edge, Radial Horn, Titan Horn, Cyclone Cane, Iron Claw, Delta Claw, Shadow Helix, Bionic Fang, Exospear, Mercury Spear"
      ],
      Background: [
        "yes",
        "Virtual Testing Realm, Nocturnal Genesis Factory, R&D Headquarters, Exopolis, Assembly Lab, Genesis Factory"
      ],
      Glitter: ["yes", "Glitter, Sapphire Field, Matrix Shield"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["yes", "Celestial, Golden Celestial"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Solana Mainnet"],
      "Opening Network": ["yes", "Solana"],
      Rank: ["yes", "29–9,984"]
    }
  },
  {
    type: "Exoturtle",
    total: 1025,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["yes"],
      base: ["yes"],
      Color: [
        "yes",
        "Circuit Green, Steely Blue, Corrosive Red, Radiant Yellow, Cyber Purple, Predator Black, Solid Gold"
      ],
      Horn: [
        "yes",
        "Sterling Edge, Radial Horn, Titan Horn, Cyclone Cane, Iron Claw, Delta Claw, Shadow Helix, Bionic Fang, Exospear, Mercury Spear"
      ],
      Background: [
        "yes",
        "Virtual Testing Realm, Nocturnal Genesis Factory, R&D Headquarters, Exopolis, Assembly Lab, Genesis Factory"
      ],
      Glitter: ["yes", "Glitter, Sapphire Field, Matrix Shield"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["yes", "Celestial, Golden Celestial"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Solana Mainnet"],
      "Opening Network": ["yes", "Solana"],
      Rank: ["yes", "7–9,410"]
    }
  },
  {
    type: "Feather of a Blue Uniphoenix",
    total: 99,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Ghost"],
      Horn: ["no"],
      Background: ["yes", "Phantom Summit, Ghostland"],
      Glitter: ["no"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Flame of a Purple Fire Binance Babydragon",
    total: 6,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Ghost"],
      Horn: ["no"],
      Background: ["yes", "Phantom Summit, Ghostland"],
      Glitter: ["no"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Genesis Island Land Ticket",
    total: 21,
    cells: {
      ethereum: ["no"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Paper White"],
      Horn: ["no"],
      Background: ["yes", "Grassland Archipelago"],
      Glitter: ["no"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Ghost Portal",
    total: 121,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Ghost"],
      Horn: ["no"],
      Background: ["no"],
      Glitter: ["no"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Ghost Uniair",
    total: 119,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Ghost"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Phantom Summit, Spirit Bay, Ghostland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Ghost Uniaqua",
    total: 35,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Ghost"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Phantom Summit, Spirit Bay, Ghostland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Ghost Unibranch",
    total: 73,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Ghost"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Phantom Summit, Spirit Bay, Ghostland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Ghost Unichick",
    total: 300,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Ghost"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Phantom Summit, Spirit Bay, Ghostland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Ghost Unicursed",
    total: 170,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Ghost"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Phantom Summit, Spirit Bay, Ghostland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Ghost Unidonkey",
    total: 336,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Ghost"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Phantom Summit, Spirit Bay, Ghostland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Ghost Unidragon",
    total: 13,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Ghost"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Phantom Summit, Spirit Bay, Ghostland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Ghost Unifairy",
    total: 330,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Ghost"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Phantom Summit, Spirit Bay, Ghostland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Ghost Unikles",
    total: 137,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Ghost"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Phantom Summit, Spirit Bay, Ghostland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Ghost Unisheep",
    total: 360,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Ghost"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Phantom Summit, Spirit Bay, Ghostland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Ghost Uniturtle",
    total: 125,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Ghost"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Phantom Summit, Spirit Bay, Ghostland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Glitched Unidonkey",
    total: 228,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Binary Shadow"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Deep Sky Network"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Hoof of a Green Unidonkey",
    total: 1137,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Ghost"],
      Horn: ["no"],
      Background: ["yes", "Phantom Summit, Ghostland"],
      Glitter: ["no"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "MEME Unipangolin",
    total: 15,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["no"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Dancefloor"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["yes", "Hip-Hop, Rock, Salsa, Classic"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain"],
      "Opening Network": ["yes", "Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Monero Unicursed",
    total: 306,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Secret Orange"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Hidden Lands"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Moonie Bitty Uniair",
    total: 10,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Maximalist Blue"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Moon Rocket"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum"],
      "Opening Network": ["yes", "Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Moonie Doggie Uniair",
    total: 15,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Moonboy Yellow"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Moon Rocket"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum"],
      "Opening Network": ["yes", "Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Moonie Ettie Uniair",
    total: 11,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Low Cap Green"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Moon Rocket"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum"],
      "Opening Network": ["yes", "Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Moonrock x Morningstar Babydragon",
    total: 104,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["no"],
      Horn: ["yes", "Baby Horn"],
      Background: ["no"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum"],
      "Opening Network": ["yes", "Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Moonrock x Morningstar Egg",
    total: 61,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["no"],
      Horn: ["no"],
      Background: ["no"],
      Glitter: ["no"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum"],
      "Opening Network": ["yes", "Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "MultiVAC Unipanda",
    total: 152,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Sharding Blue"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Mainframe"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Mysterious Egg",
    total: 395,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Green, Blue, Red, Yellow, Purple"],
      Horn: ["no"],
      Background: ["yes", "Mountain Range, Grassland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Neo Unigiraffe",
    total: 52,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "N3 Green"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Neoverse"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Old Master Unicursed",
    total: 78,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Memeingful Black"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Old Master Meme Gallery"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "PancakeSwap Uniair",
    total: 28,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Pancake Yellow"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "The Pancake Bakery"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Polite Raptors Unidonkey",
    total: 106,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Zebra"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Hunting Grounds"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Polkadex Unikles",
    total: 39,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Lightning Black"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Polkadex Parachain"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["yes", "Multi Rotation, Simple Rotation"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Polkadot Unidonkey",
    total: 4,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Gleaming Pink"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Relay Chain"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum"],
      "Opening Network": ["yes", "Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Polkastarter Babydragon",
    total: 103,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["no"],
      Horn: ["yes", "Baby Horn"],
      Background: ["no"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum"],
      "Opening Network": ["yes", "Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Polkastarter Egg",
    total: 56,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["no"],
      Horn: ["no"],
      Background: ["no"],
      Glitter: ["no"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum"],
      "Opening Network": ["yes", "Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Polygon Unifairy",
    total: 13,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Cybertronic Purple"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "The Polyverse"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum"],
      "Opening Network": ["yes", "Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Popcorn Uniair",
    total: 53,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Buttery Yellow"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Popcorn Network"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Rainbow Portal",
    total: 78,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Rainbow Prism"],
      Horn: ["no"],
      Background: ["yes", "Grassland"],
      Glitter: ["no"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain"],
      "Opening Network": ["yes", "Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Rainbow Uniair",
    total: 289,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Light Rainbow, Dark Rainbow"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Matic Bay, Haunted Hills, Winter Wonderland"
      ],
      Glitter: ["yes", "Glitter, Rainbow Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Rainbow Uniaqua",
    total: 235,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Light Rainbow, Dark Rainbow"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Matic Bay, Haunted Hills, Winter Wonderland"
      ],
      Glitter: ["yes", "Glitter, Rainbow Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Rainbow Unibranch",
    total: 288,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Light Rainbow, Dark Rainbow"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Matic Bay, Haunted Hills, Winter Wonderland"
      ],
      Glitter: ["yes", "Glitter, Rainbow Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Rainbow Unichick",
    total: 361,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Light Rainbow, Dark Rainbow"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Matic Bay, Haunted Hills, Winter Wonderland"
      ],
      Glitter: ["yes", "Glitter, Rainbow Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Rainbow Unicursed",
    total: 362,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Light Rainbow, Dark Rainbow"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Matic Bay, Haunted Hills, Winter Wonderland"
      ],
      Glitter: ["yes", "Glitter, Rainbow Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Rainbow Unidonkey",
    total: 448,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Light Rainbow, Dark Rainbow"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Matic Bay, Haunted Hills, Winter Wonderland"
      ],
      Glitter: ["yes", "Glitter, Rainbow Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Rainbow Unidragon",
    total: 206,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Light Rainbow, Dark Rainbow"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Matic Bay, Haunted Hills, Winter Wonderland"
      ],
      Glitter: ["yes", "Rainbow Glitter, Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Rainbow Unifairy",
    total: 356,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Light Rainbow, Dark Rainbow"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Matic Bay, Haunted Hills, Winter Wonderland"
      ],
      Glitter: ["yes", "Glitter, Rainbow Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Rainbow Unikles",
    total: 288,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Light Rainbow, Dark Rainbow"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Matic Bay, Haunted Hills, Winter Wonderland"
      ],
      Glitter: ["yes", "Glitter, Rainbow Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Rainbow Unisheep",
    total: 434,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Light Rainbow, Dark Rainbow"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Matic Bay, Haunted Hills, Winter Wonderland"
      ],
      Glitter: ["yes", "Glitter, Rainbow Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Rainbow Uniturtle",
    total: 300,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Light Rainbow, Dark Rainbow"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Matic Bay, Haunted Hills, Winter Wonderland"
      ],
      Glitter: ["yes", "Glitter, Rainbow Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Realm Uniphoenix",
    total: 56,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Luminous Carbon"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Another Realm"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Reef Uniaqua",
    total: 21,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Byzantium"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Coral Reef"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["yes", "Claimed, Claimable"],
      "Origin Chain": ["yes", "Ethereum, BNB Chain"],
      "Opening Network": ["yes", "Ethereum, Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Satoshi Babydragon",
    total: 87,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Gold"],
      Horn: ["yes", "Baby Horn"],
      Background: ["yes", "Moon"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum"],
      "Opening Network": ["yes", "Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Skill Guilds Unikles",
    total: 34,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Darkest Blue"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Skill City"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Star of a Blue Baby Unifairy",
    total: 216,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Ghost"],
      Horn: ["no"],
      Background: ["yes", "Phantom Summit, Ghostland"],
      Glitter: ["no"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Sushi Unisheep",
    total: 15,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Neon Nights"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Shoyu Restaurant"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum"],
      "Opening Network": ["yes", "Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "The Dancefloor",
    total: 316,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["no"],
      Horn: ["no"],
      Background: ["yes", "Dancefloor"],
      Glitter: ["no"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["yes", "Hip-Hop, Classic, Rock, Salsa, Techno"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, BNB Chain"],
      "Opening Network": ["yes", "Ethereum, Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Tixl Unibranch",
    total: 8,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Supersonic Blue"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "The Autobahn Network"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum"],
      "Opening Network": ["yes", "Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "tofu Unizilla",
    total: 138,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Beasty Green"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "SCV Finance City"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Ukrainian Unidonkey",
    total: 79,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Yellow & Blue"],
      Horn: ["yes", "Golden Horn"],
      Background: ["yes", "Kyiv"],
      Glitter: ["no"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain"],
      "Opening Network": ["yes", "Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Ukrainian Unidragon",
    total: 1,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Yellow & Blue"],
      Horn: ["yes", "Dragon Claw"],
      Background: ["yes", "Kyiv"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain"],
      "Opening Network": ["yes", "Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Uniair",
    total: 67743,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear, Normal, Silver Curved, Wide, Twisted Wood, Spearhead, Diamond, Ivory Curl"
      ],
      Background: ["yes", "Grassland, Matic Bay, Winter Wonderland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, Polygon"],
      "Opening Network": ["yes", "Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Uniaqua",
    total: 22813,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear, Normal, Silver Curved, Wide, Twisted Wood, Spearhead, Diamond, Ivory Curl"
      ],
      Background: ["yes", "Grassland, Matic Bay, Winter Wonderland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, Polygon"],
      "Opening Network": ["yes", "Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Unibranch",
    total: 40891,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear, Normal, Silver Curved, Wide, Twisted Wood, Spearhead, Diamond, Ivory Curl"
      ],
      Background: ["yes", "Grassland, Matic Bay, Winter Wonderland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, Polygon"],
      "Opening Network": ["yes", "Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Unibull",
    total: 1063,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Winter Wonderland, Winter Wonderland Santa"
      ],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Unichick",
    total: 118173,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear, Normal, Silver Curved, Wide, Twisted Wood, Spearhead, Diamond, Ivory Curl"
      ],
      Background: ["yes", "Grassland, Matic Bay, Winter Wonderland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, Polygon"],
      "Opening Network": ["yes", "Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Unicursed",
    total: 95853,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear, Normal, Silver Curved, Wide, Twisted Wood, Spearhead, Diamond, Ivory Curl"
      ],
      Background: ["yes", "Grassland, Matic Bay, Winter Wonderland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, Polygon"],
      "Opening Network": ["yes", "Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Unidonkey",
    total: 150879,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear, Normal, Silver Curved, Wide, Twisted Wood, Spearhead, Diamond, Ivory Curl"
      ],
      Background: ["yes", "Grassland, Matic Bay, Winter Wonderland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, Polygon"],
      "Opening Network": ["yes", "Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Unidragon",
    total: 16692,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear, Normal, Silver Curved, Wide, Twisted Wood, Spearhead, Diamond, Ivory Curl"
      ],
      Background: ["yes", "Grassland, Matic Bay, Winter Wonderland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, Polygon"],
      "Opening Network": ["yes", "Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Unifairy",
    total: 121243,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear, Normal, Silver Curved, Wide, Twisted Wood, Spearhead, Diamond, Ivory Curl"
      ],
      Background: ["yes", "Grassland, Matic Bay, Winter Wonderland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, Polygon"],
      "Opening Network": ["yes", "Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Unigiraffe",
    total: 2052,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Winter Wonderland, Winter Wonderland Santa"
      ],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, BNB Chain, Polygon"],
      "Opening Network": ["yes", "Ethereum, Binance Smart Chain, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Unikles",
    total: 64660,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear, Normal, Silver Curved, Wide, Twisted Wood, Spearhead, Diamond, Ivory Curl"
      ],
      Background: ["yes", "Grassland, Matic Bay, Winter Wonderland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, Polygon"],
      "Opening Network": ["yes", "Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Unioctopus",
    total: 1968,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Winter Wonderland, Winter Wonderland Santa"
      ],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Ethereum, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Unipanda",
    total: 960,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Winter Wonderland, Winter Wonderland Santa"
      ],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Uniphoenix",
    total: 2838,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Winter Wonderland, Winter Wonderland Santa"
      ],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, Polygon, BNB Chain"],
      "Opening Network": ["yes", "Ethereum, Polygon, Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Unisheep",
    total: 147440,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear, Normal, Silver Curved, Wide, Twisted Wood, Spearhead, Diamond, Ivory Curl"
      ],
      Background: ["yes", "Grassland, Matic Bay, Winter Wonderland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, Polygon"],
      "Opening Network": ["yes", "Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Unishiba",
    total: 2877,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Winter Wonderland, Winter Wonderland Santa"
      ],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, Polygon, BNB Chain"],
      "Opening Network": ["yes", "Ethereum, Polygon, Binance Smart Chain"],
      Rank: ["no"]
    }
  },
  {
    type: "Unitiger",
    total: 1032,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Winter Wonderland, Winter Wonderland Santa"
      ],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Uniturtle",
    total: 67548,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear, Normal, Silver Curved, Wide, Twisted Wood, Spearhead, Diamond, Ivory Curl"
      ],
      Background: ["yes", "Grassland, Matic Bay, Winter Wonderland"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["yes"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "Ethereum, Polygon"],
      "Opening Network": ["yes", "Ethereum, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "Unizilla",
    total: 732,
    cells: {
      ethereum: ["yes"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: [
        "yes",
        "Green, Blue, Red, Yellow, Purple, Black, Rose Gold, White Gold, Pure Gold"
      ],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: [
        "yes",
        "Mountain Range, Grassland, Winter Wonderland, Winter Wonderland Santa"
      ],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon, Ethereum"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "Winter Wonderland NFB",
    total: 2,
    cells: {
      ethereum: ["no"],
      polygon: ["no"],
      bnb: ["no"],
      solana: ["no"],
      base: ["yes"],
      Color: ["no"],
      Horn: ["no"],
      Background: ["no"],
      Glitter: ["no"],
      "First Edition": ["no"],
      Airdrop: ["no"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["no"],
      "Opening Network": ["yes", "Binance Smart Chain, Ethereum"],
      Rank: ["no"]
    }
  },
  {
    type: "XDEFI Unioctopus",
    total: 67,
    cells: {
      ethereum: ["no"],
      polygon: ["yes"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Oceanic"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "Multichain Ocean"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["no"],
      "Origin Chain": ["yes", "BNB Chain, Polygon"],
      "Opening Network": ["yes", "Binance Smart Chain, Polygon"],
      Rank: ["no"]
    }
  },
  {
    type: "YOP Unichick",
    total: 27,
    cells: {
      ethereum: ["yes"],
      polygon: ["no"],
      bnb: ["yes"],
      solana: ["no"],
      base: ["yes"],
      Color: ["yes", "Galactic Violet"],
      Horn: [
        "yes",
        "Golden Horn, Silver Edge, Spiral Horn, Candy Cane, Dragon Claw, Silver Claw, Shadow Branch, Wicked Spear, Ivory Fang, Diamond Spear"
      ],
      Background: ["yes", "DeFi Launch Pad, Defi Launch Pad"],
      Glitter: ["yes", "Glitter"],
      "First Edition": ["no"],
      Airdrop: ["yes"],
      Celestial: ["no"],
      Sound: ["no"],
      Variant: ["yes", "Rocket Pre Launch, Rocket Launched"],
      "Origin Chain": ["yes", "Ethereum, BNB Chain"],
      "Opening Network": ["yes", "Ethereum, Binance Smart Chain"],
      Rank: ["no"]
    }
  }
];
