import type { CSSProperties } from "react";

import colorSheet from "./pictures/colors.webp";
import typeSheet from "./pictures/types.webp";

/**
 * A colour or Type shown by a picture instead of a drawn swatch. Pictures
 * are packed into two sheets, one for colours and one for Types, so the page
 * loads two images rather than dozens; each is a grid of equal square cells
 * and `cell` counts them in reading order. `from` names the Yunipal whose NFT
 * image, as the collection metadata gives it, the picture was cropped from;
 * the supplied textures have none.
 */
export type SwatchPhoto = {
  src: string;
  columns: number;
  rows: number;
  cell: number;
  from?: string;
};

/**
 * The colour sheet (7 × 3 cells of 128 × 128), its cells in this order. Each
 * is a square cut from an image supplied for this proposal, except Paper
 * White, cut from the ticket's NFT image.
 */
const COLOR_CELLS = [
  // Ten-Tile Monster Texture Mosaic (887 × 1774, 2 × 5 tiles in reading
  // order): the middle square of each tile, 6 px inside its edges.
  "Black",
  "Yellow & Blue",
  "Dark Rainbow",
  "Light Rainbow",
  "Ghost",
  "Purple",
  "Yellow",
  "Red",
  "Blue",
  "Green",
  // Five-Tone Metallic Gradient Swatches (887 × 1774, 5 bands): a square of
  // each band centred at x 45%, under its highlight.
  "Circuit Green",
  "Radiant Yellow",
  "Steely Blue",
  "Predator Black",
  "Cyber Purple",
  // Warm Rose-Red Gradient Glow and Warm Golden Glow Gradient (1254 × 1254):
  // the middle 80% of each.
  "Corrosive Red",
  "Solid Gold",
  // Glossy Creature Skin Texture Swatches (1254 × 1254, 3 columns): a square
  // of each column from 200 px down, 8 px inside its edges.
  "White Gold",
  "Rose Gold",
  "Pure Gold",
  // Genesis Island Land Ticket #1001615060 (Ethereum): the ticket's paper
  // with its lines, signature and seal, x 37–69%, y 38–70%.
  "Paper White"
];

const COLOR_FROM: Record<string, string> = {
  "Paper White": "Genesis Island Land Ticket #1001615060"
};

/**
 * Types shown by a crop of a real Yunipal's NFT image: monsters by their
 * head, from horn tip to neck; Portal ingredients by the element itself; the
 * other items (portals, eggs, the ticket, the pack, the dancefloor) whole.
 * The Type sheet (8 × 8 cells of 96 × 96) holds them in this order. A Type's
 * own Color, when no other Type has it, shows the same picture unless the
 * colour sheet has one for it.
 */
const TYPE_PICTURES: { type: string; token: string; color?: string }[] = [
  // Special and Partnership
  // Ethereum #1000853815: x 14–62%, y 22–70%.
  { type: "Monero Unicursed", token: "#1000853815", color: "Secret Orange" },
  // Base #1001501253: x 19–73%, y 12–66%.
  { type: "Glitched Unidonkey", token: "#1001501253", color: "Binary Shadow" },
  // Ethereum #1001548980: x 18–70%, y 11–63%.
  { type: "Cardano Unibranch", token: "#1001548980", color: "Ada Blue" },
  // Ethereum #1001551167: x 33–79%, y 20–66%.
  { type: "MultiVAC Unipanda", token: "#1001551167", color: "Sharding Blue" },
  // Ethereum #1001561806: x 21–66%, y 22–67%.
  { type: "tofu Unizilla", token: "#1001561806", color: "Beasty Green" },
  // Base #1001576332: x 21–69%, y 13–61%.
  { type: "Polite Raptors Unidonkey", token: "#1001576332", color: "Zebra" },
  // Ethereum #3000: x 23–63%, y 36–76%.
  { type: "Moonrock x Morningstar Babydragon", token: "#3000" },
  // Ethereum #2000: x 24–66%, y 29–71%.
  { type: "Polkastarter Babydragon", token: "#2000" },
  // Ethereum #1000000599: x 20–72%, y 13–65%.
  { type: "Bitcoin Unidragon", token: "#1000000599", color: "Gold" },
  // Ethereum #1000000000087: x 24–64%, y 36–76%.
  { type: "Satoshi Babydragon", token: "#1000000000087" },
  // Ethereum #1001577256: x 17–69%, y 23–75%.
  {
    type: "Old Master Unicursed",
    token: "#1001577256",
    color: "Memeingful Black"
  },
  // Ethereum #1000283396: x 18–68%, y 16–66%.
  { type: "Elrond Unidragon", token: "#1000283396", color: "Midnight Blue" },
  // Ethereum #1000592083: x 25–77%, y 9–61%.
  { type: "Ethereum Unikles", token: "#1000592083", color: "Majestic Violet" },
  // BNB #10003474485: x 31–69%, y 31–69%.
  { type: "XDEFI Unioctopus", token: "#10003474485", color: "Oceanic" },
  // Ethereum #1001630837: x 7–57%, y 15–65%.
  {
    type: "Engines of Fury Unitiger",
    token: "#1001630837",
    color: "P2E Orange"
  },
  // Ethereum #1001413774: x 27–77%, y 5–55%.
  { type: "Realm Uniphoenix", token: "#1001413774", color: "Luminous Carbon" },
  // Ethereum #1001579730: x 16–76%, y 2–62%.
  { type: "Popcorn Uniair", token: "#1001579730", color: "Buttery Yellow" },
  // Ethereum #1001630447: x 16–64%, y 2–50%.
  { type: "Neo Unigiraffe", token: "#1001630447", color: "N3 Green" },
  // Ethereum #1001478530: x 14–76%, y 7–69%.
  { type: "Brokoli Uniturtle", token: "#1001478530", color: "Basil Green" },
  // Ethereum #1001589617: x 19–73%, y 8–62%.
  { type: "Codyfight Uniair", token: "#1001589617", color: "Neon Green" },
  // Base #1000919738: x 15–63%, y 14–62%. Binance Baby Unidragon shares
  // Volcanic Grey, but this is the Type it belongs to.
  {
    type: "Binance Smart Chain Unidragon",
    token: "#1000919738",
    color: "Volcanic Grey"
  },
  // Ethereum #1000779374: x 12–62%, y 8–58%.
  { type: "Polkadex Unikles", token: "#1000779374", color: "Lightning Black" },
  // Ethereum #1000992127: x 24–70%, y 18–64%.
  { type: "Dogecoin Unishiba", token: "#1000992127", color: "Cosmic Caramel" },
  // Base #1001693348: x 15–72%, y 2–59%.
  { type: "Skill Guilds Unikles", token: "#1001693348", color: "Darkest Blue" },
  // Ethereum #1000763246: x 20–76%, y 0–56%.
  { type: "PancakeSwap Uniair", token: "#1000763246", color: "Pancake Yellow" },
  // Ethereum #1000901704: x 13.5–68.5%, y 14–69%.
  { type: "YOP Unichick", token: "#1000901704", color: "Galactic Violet" },
  // Ethereum #1001156989: x 18–76%, y 11–69%.
  { type: "Reef Uniaqua", token: "#1001156989", color: "Byzantium" },
  // Base #1000001000637: x 14–60%, y 20–66%.
  { type: "MEME Unipangolin", token: "#1000001000637" },
  // Ethereum #1001244103: x 19–73%, y 3–57%.
  {
    type: "Moonie Doggie Uniair",
    token: "#1001244103",
    color: "Moonboy Yellow"
  },
  // Ethereum #1000734781: x 20–68%, y 15–63%.
  { type: "Sushi Unisheep", token: "#1000734781", color: "Neon Nights" },
  // Ethereum #1000643732: x 26–78%, y 6–58%.
  { type: "Chainlink Uniturtle", token: "#1000643732", color: "Pacific White" },
  // Ethereum #1000588144: x 14–62%, y 15–63%.
  {
    type: "Polygon Unifairy",
    token: "#1000588144",
    color: "Cybertronic Purple"
  },
  // Ethereum #1001241687: x 24–78%, y 4–58%.
  { type: "Moonie Ettie Uniair", token: "#1001241687", color: "Low Cap Green" },
  // Ethereum #1001240463: x 19–75%, y 2–58%.
  {
    type: "Moonie Bitty Uniair",
    token: "#1001240463",
    color: "Maximalist Blue"
  },
  // Ethereum #1000688460: x 16–68%, y 13–65%.
  { type: "Tixl Unibranch", token: "#1000688460", color: "Supersonic Blue" },
  // Ethereum #1000712869: x 14.5–74.5%, y 7–67%.
  { type: "Polkadot Unidonkey", token: "#1000712869", color: "Gleaming Pink" },
  // Ghost
  // Base #1000006000009, the head: x 22–70%, y 15–63%.
  { type: "Ghost Unisheep", token: "#1000006000009" },
  // Base #1000006000003, the head: x 20–70%, y 13–63%.
  { type: "Ghost Unidonkey", token: "#1000006000003" },
  // Base #1000006000008, the head: x 17–69%, y 17–69%.
  { type: "Ghost Unifairy", token: "#1000006000008" },
  // Base #1000006000004, the head: x 20–70%, y 15–65%.
  { type: "Ghost Unichick", token: "#1000006000004" },
  // Base #1000006000019, the head: x 21–69%, y 26–74%.
  { type: "Ghost Unicursed", token: "#1000006000019" },
  // Ethereum #1000006000000, the head: x 22–72%, y 11–61%.
  { type: "Ghost Unikles", token: "#1000006000000" },
  // Base #1000006000045, the head: x 21–73%, y 4–56%.
  { type: "Ghost Uniturtle", token: "#1000006000045" },
  // Base #1000006000074, the head: x 20–73%, y 5–58%.
  { type: "Ghost Uniair", token: "#1000006000074" },
  // Base #1000006000027, the head: x 21–71%, y 13–63%.
  { type: "Ghost Unibranch", token: "#1000006000027" },
  // Ethereum #1000006000067, the head: x 19–71%, y 13–65%.
  { type: "Ghost Uniaqua", token: "#1000006000067" },
  // Base #1000007000061, the head: x 18–66%, y 18–66%.
  { type: "Ghost Unidragon", token: "#1000007000061" },
  // Portal ingredients
  // Base #1001700756, the element: x 33–71%, y 31–69%.
  { type: "Hoof of a Green Unidonkey", token: "#1001700756" },
  // Base #1001700978, the element: x 31–69%, y 30–68%.
  { type: "Star of a Blue Baby Unifairy", token: "#1001700978" },
  // BNB #10005026135, the element: x 26–74%, y 24–72%.
  { type: "Flame of a Purple Fire Binance Babydragon", token: "#10005026135" },
  // Base #1001701363, the element: x 23–77%, y 11–65%.
  { type: "Feather of a Blue Uniphoenix", token: "#1001701363" },
  // Other
  // Ethereum #2000000000000, the head: x 17–67%, y 14–64%.
  {
    type: "Colchian Unidragon",
    token: "#2000000000000",
    color: "Gleaming Gold"
  },
  // Base #10004737082, the whole item: x 7–75%, y 8–76%.
  { type: "Rainbow Portal", token: "#10004737082", color: "Rainbow Prism" },
  // Base #1000001000621, the whole item: x 16–74%, y 22–80%.
  { type: "Ghost Portal", token: "#1000001000621" },
  // Base #1001691372, the whole item: x 26–76%, y 42–92%.
  { type: "Mysterious Egg", token: "#1001691372" },
  // Ethereum #1000789145, the whole item: x 5–97%, y 4–96%.
  { type: "The Dancefloor", token: "#1000789145" },
  // BNB #1000001000062, the head: x 10–62%, y 14–66%.
  {
    type: "Christmas Unibranch",
    token: "#1000001000062",
    color: "Chocolate Brown"
  },
  // Base #2, the head: x 19–71%, y 14–66%.
  { type: "Ukrainian Unidonkey", token: "#2" },
  // Ethereum #5000, the whole item: x 26–76%, y 42–92%.
  { type: "Moonrock x Morningstar Egg", token: "#5000" },
  // Ethereum #4000, the whole item: x 26–76%, y 42–92%.
  { type: "Polkastarter Egg", token: "#4000" },
  // Ethereum #1001615060, the whole item: x 10–88%, y 8–86%.
  { type: "Genesis Island Land Ticket", token: "#1001615060" },
  // Base #3, the whole item: x 12–84%, y 14–86%.
  { type: "Winter Wonderland NFB", token: "#3" },
  // BNB #1000001000192, the head: x 19–69%, y 16–66%.
  { type: "Ukrainian Unidragon", token: "#1000001000192" }
];

export const TYPE_PHOTOS: Record<string, SwatchPhoto> = Object.fromEntries(
  TYPE_PICTURES.map((entry, cell) => [
    entry.type,
    {
      src: typeSheet,
      columns: 8,
      rows: 8,
      cell,
      from: `${entry.type} ${entry.token}`
    }
  ])
);

/** Every Color the trial shows by a picture: its own cell or its Type's. */
export const SWATCH_PHOTOS: Record<string, SwatchPhoto> = {
  ...Object.fromEntries(
    TYPE_PICTURES.filter((entry) => entry.color).map((entry) => [
      entry.color,
      TYPE_PHOTOS[entry.type]
    ])
  ),
  ...Object.fromEntries(
    COLOR_CELLS.map((color, cell) => [
      color,
      { src: colorSheet, columns: 7, rows: 3, cell, from: COLOR_FROM[color] }
    ])
  )
};

/** The photo a trait value is shown by, if the trial has one. */
export function traitPhoto(traitType: string, value: string) {
  if (traitType === "Color") return SWATCH_PHOTOS[value];
  if (traitType === "Type") return TYPE_PHOTOS[value];
  return undefined;
}

/**
 * The background that shows a photo's cell of its sheet on a square element:
 * the sheet scaled so one cell fills the element, moved to that cell.
 */
export function photoCell(photo: SwatchPhoto): CSSProperties {
  const column = photo.cell % photo.columns;
  const row = Math.floor(photo.cell / photo.columns);
  const at = (index: number, count: number) =>
    count > 1 ? `${(index / (count - 1)) * 100}%` : "0%";
  return {
    backgroundImage: `url(${photo.src})`,
    backgroundSize: `${photo.columns * 100}% ${photo.rows * 100}%`,
    backgroundPosition: `${at(column, photo.columns)} ${at(row, photo.rows)}`
  };
}
