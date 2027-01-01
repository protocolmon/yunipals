/*
 * Every picture this proposal asks for. The landing page and the brief
 * for the image generator are both built from this list, so they never
 * disagree. Frame sizes were measured on the site at 1440, 1280, 1024,
 * 768 and 390 pixels wide.
 */

export type FormatKey =
  "scene" | "hero" | "menu" | "strip" | "wide" | "square" | "small";

export type Format = {
  key: FormatKey;
  name: string;
  shape: string;
  size: string;
  safe: string;
};

export const FORMATS: Record<FormatKey, Format> = {
  scene: {
    key: "scene",
    name: "Home page scene",
    shape: "4:3",
    size: "1600 × 1200",
    safe: "Keep every character inside the central 1200 × 1000 area. The edges hold only sky, ground and scenery, so the picture can show as 4:3 on a computer, 16:10 on a phone and as narrow as 1:1 without losing anyone."
  },
  hero: {
    key: "hero",
    name: "Home page banner",
    shape: "Two files: wide and phone",
    size: "3200 × 1400 and 1080 × 1620",
    safe: "Wide file: the left half is a calm, darker open space for the heading and buttons; characters stand between 52% and 82% of the width and between 15% and 90% of the height. Phone file: the top 60% is calm dark sky for the text; characters fill the bottom 40%."
  },
  menu: {
    key: "menu",
    name: "Menu card",
    shape: "7:6",
    size: "896 × 768",
    safe: "The card is always 224 × 192 on the page and is never cropped. Its caption sits on the bottom 40% under a dark fade, so that part is calm ground or shadow; characters and everything that matters stay in the top 60%. Detail stays large and simple enough to read at this small size."
  },
  strip: {
    key: "strip",
    name: "Page banner strip",
    shape: "7:3",
    size: "2400 × 1030",
    safe: "Keep every character inside the middle horizontal band, 2400 × 550 (from 240 to 790 from the top). On a computer the strip is shown more than four times wider than tall; on a phone the whole picture shows."
  },
  wide: {
    key: "wide",
    name: "Card picture",
    shape: "16:9",
    size: "1600 × 900",
    safe: "The frame is 16:9 at every width, so the whole picture shows. Keep a margin of about 5% clear of important detail for rounded corners."
  },
  square: {
    key: "square",
    name: "Tall-or-wide feature picture",
    shape: "1:1",
    size: "1600 × 1600",
    safe: "Keep the main subject inside the central 1100 × 1100 area. The frame is a little taller than wide on a computer and a little wider than tall on a phone."
  },
  small: {
    key: "small",
    name: "Small cutout",
    shape: "Same as the current files",
    size: "At least twice the displayed size",
    safe: "Transparent background, subject centred with a thin even margin."
  }
};

export type Artwork = {
  /** Short stable name, also used for the file name. */
  key: string;
  title: string;
  page: string;
  /** Where on the page the picture appears. */
  where: string;
  now: { src: string; size: string } | null;
  /** What is wrong with the current picture today. */
  problem: string;
  format: FormatKey;
  /** Path under the site's public folder where the new file is saved. */
  file: string;
  /** What the picture should show. */
  brief: string;
  /** Real Yunipals references to look for before generating. */
  references: string;
  /** Set when the picture should not come from the image generator. */
  source?: string;
};

export const ARTWORK: Artwork[] = [
  {
    key: "hero",
    title: "Home page banner",
    page: "Home",
    where:
      "The first picture on the home page, behind the heading, buttons and collector search",
    now: { src: "/images/yunipals-ethereum-banner.webp", size: "1920 × 823" },
    problem:
      "One wide picture serves every screen. On a computer the heading sits on top of the monsters; on a phone about 30% of the picture is visible and the text covers it. The file is also too small for sharp screens.",
    format: "hero",
    file: "/images/home/hero-wide-v1.webp and /images/home/hero-phone-v1.webp",
    brief:
      "A welcoming moonlit Yunipals world with several varied, expressive Yunipals. Compose it around the text: the area where the heading and buttons sit is calm open sky and meadow with soft, darker tones, so white text reads well without covering a character. The characters gather on the right on the wide file and at the bottom on the phone file. Both files show the same scene and mood.",
    references:
      "The current Ethereum banner and the OG collection characters on yunipals.com."
  },
  {
    key: "og",
    title: "OG",
    page: "Home",
    where: "Collect section, OG tab",
    now: { src: "/images/yunipals-ethereum-banner.webp", size: "1920 × 823" },
    problem:
      "A wide 2.33:1 banner in a nearly square frame: it fills half the height and a blurred glow fills the rest.",
    format: "scene",
    file: "/images/home/og-v1.webp",
    brief:
      "The original Yunipals in the moonlit meadow of the current banner, reframed as a 4:3 scene with more sky above and more meadow below, so no one needs to be cut off.",
    references:
      "The current Ethereum banner and OG collection artwork on yunipals.com."
  },
  {
    key: "og-base",
    title: "OG Base",
    page: "Home",
    where: "Collect section, OG Base tab",
    now: { src: "/images/yunipals-base-banner.webp", size: "1920 × 823" },
    problem: "The same wide banner problem as OG.",
    format: "scene",
    file: "/images/home/og-base-v1.webp",
    brief:
      "The Base edition's Yunipals before the glowing crystal portal of the current Base banner, reframed as a 4:3 scene with room above and below.",
    references:
      "The current Base banner and the OG Base collection on yunipals.com."
  },
  {
    key: "tcg",
    title: "TCG",
    page: "Home",
    where: "Collect section, TCG tab",
    now: {
      src: "/images/portals/rainbow-portal-card-v3.webp",
      size: "1024 × 1536"
    },
    problem:
      "Today the tab shows a single card on a plain gradient, not a picture of the trading cards.",
    format: "scene",
    file: "/images/home/tcg-v1.webp",
    brief:
      "A rich, inviting scene built around the Yunipals TCG pack: a freshly torn pack with Yunipals trading cards fanning out of it, glints of foil, and a Yunipal or two reacting with delight. Cards are illustrated examples, not real cards from the set.",
    references:
      "The Yunipals pack and card art on yunipals.com: the booster pack, the Nightforge pack and the rainbow portal card."
  },
  {
    key: "exomon",
    title: "Exomon",
    page: "Home",
    where: "Collect section, Exomon tab",
    now: { src: "/images/og-source/exomon.webp", size: "640 × 640" },
    problem:
      "A small square picture of a single creature. It looks poor at this size and does not show the collection.",
    format: "scene",
    file: "/images/home/exomon-v1.webp",
    brief:
      "A group of several different Exomon together, drawn in the Exomon collection's own style rather than the Yunipals style, in a setting that suits them.",
    references:
      "Exomon collection artwork on yunipals.com (the Exomon collection page) and the current Exomon picture."
  },
  {
    key: "arena",
    title: "Battle",
    page: "Home",
    where: "Battle section (Arena)",
    now: { src: "/images/arena/anime-background.webp", size: "1137 × 640" },
    problem:
      "A background without the idea of the Arena, too small for the frame, with a glow at the sides.",
    format: "scene",
    file: "/images/home/arena-v1.webp",
    brief:
      "The essence of the Arena: four Yunipal fighters facing off on a floating island, mid-battle, with energy and motion. Every Arena battle is fought on an island, so the island is the stage.",
    references:
      "The floating islands of the Islands collection and the Arena comic art on yunipals.com."
  },
  {
    key: "adventures",
    title: "Go on adventures",
    page: "Home",
    where: "Go on adventures section",
    now: {
      src: "/images/monster-actions/adventures-v1.webp",
      size: "768 × 512"
    },
    problem: "The right idea, but too few pixels: blurry on sharp screens.",
    format: "scene",
    file: "/images/home/adventures-v1.webp",
    brief:
      "A small crew of Yunipals setting out on a daily adventure, the same idea as the current picture, drawn as a 4:3 scene at full size.",
    references:
      "The current adventures picture and the adventure crew portraits on yunipals.com."
  },
  {
    key: "leaderboard",
    title: "Compete",
    page: "Home",
    where: "Compete section (Leaderboard)",
    now: {
      src: "/images/adventure-crew/yunidragon-blue.webp",
      size: "400 × 400"
    },
    problem:
      "A small portrait stretched to 400 pixels: visibly blurry, and it says nothing about a leaderboard.",
    format: "scene",
    file: "/images/home/leaderboard-v1.webp",
    brief:
      "A rich, celebratory leaderboard scene with Yunipals: a winners' podium with first, second and third place, trophies, confetti and an admiring crowd of Yunipals.",
    references:
      "OG collection characters and the crew portraits on yunipals.com."
  },
  {
    key: "islands",
    title: "Islands",
    page: "Home",
    where: "Explore section, Islands",
    now: { src: "/images/yunipals-islands-square.webp", size: "1024 × 1024" },
    problem:
      "A square picture in a wider frame, with a glow at the sides. It shows few islands.",
    format: "scene",
    file: "/images/home/islands-v1.webp",
    brief:
      "A sky full of floating islands, many more than today, including the newer islands now in the collection, each recognisable by its own landscape, with a few Yunipals living on them.",
    references:
      "The Islands collection on yunipals.com, original and airdropped islands, and the current Islands banner."
  },
  {
    key: "menu-collection",
    title: "Collection menu card",
    page: "Menu",
    where:
      'The Featured card in the Collection menu, with the caption "The original Yunipals on Ethereum, Polygon and BNB Chain"',
    now: { src: "/images/yunipals-ethereum-banner.webp", size: "1920 × 823" },
    problem:
      "The wide OG banner in a nearly square card: half of it is cut off, the Yunipals at the sides are cut in two and the caption covers the rest.",
    format: "menu",
    file: "/images/menu/collection-featured-v1.webp",
    brief:
      "A close, friendly group of two or three original Yunipals from the moonlit meadow, framed for a small card: faces in the top part, calm meadow and shadow below for the caption.",
    references:
      "The current Ethereum banner and OG collection characters on yunipals.com."
  },
  {
    key: "menu-play",
    title: "Play menu card",
    page: "Menu",
    where:
      'The Featured card in the Play menu, with the caption "Join a battle and read the four-page comic"',
    now: { src: "/images/arena/anime-background.webp", size: "1137 × 640" },
    problem:
      "An empty Arena background, cropped by a third, with no Yunipals and nothing that says battle.",
    format: "menu",
    file: "/images/menu/play-featured-v1.webp",
    brief:
      "Two Yunipals clashing in a single dramatic, film-like moment on a floating island arena, seen up close, with the island's edge and soft shadow below for the caption.",
    references:
      "The floating islands of the Islands collection and the Arena comic art on yunipals.com."
  },
  {
    key: "arena-strip",
    title: "Join a battle banner",
    page: "Arena",
    where: "Under the heading of the Join a battle page",
    now: { src: "/images/yunipals-base-banner.webp", size: "1920 × 823" },
    problem:
      "The Base banner is reused. On a computer the strip is 4.3:1 and 46% of the picture height is cut off.",
    format: "strip",
    file: "/images/arena/join-battle-strip-v1.webp",
    brief:
      "Four Yunipal fighters lined up on a floating island arena, ready to enter a battle, with the crowd and the sky around them.",
    references: "The same references as the Battle scene."
  },
  {
    key: "wrap",
    title: "Wrap tokens",
    page: "Wrap",
    where:
      'The picture on the wrap page, beside "A little wrap. A new adventure."',
    now: { src: "/images/yunipals-base-banner.webp", size: "1920 × 823" },
    problem:
      "The Base banner is reused and a quarter of it is cut off in the 16:9 frame.",
    format: "wide",
    file: "/images/wrap/wrap-v1.webp",
    brief:
      "A playful picture of turning PMON into YPAL, the token for opening packs: a coin being wrapped like a gift and turning into a pack, with Yunipals watching eagerly.",
    references: "The Yunipals booster pack and the gift pack on yunipals.com."
  },
  {
    key: "grading",
    title: "Grading",
    page: "Grading",
    where: 'The main picture beside "Your next grade starts here."',
    now: { src: "/images/portals/rainbow-portal.webp", size: "1024 × 1536" },
    problem:
      "A tall 2:3 picture in a frame that is almost square on a computer and on a phone: 23% to 40% of it is cut off.",
    format: "square",
    file: "/images/portals/grading-v1.webp",
    brief:
      "The rainbow portal, recognisable from the current picture, with a Yunipals card passing through and coming out graded.",
    references:
      "The current rainbow portal and the rainbow portal card on yunipals.com."
  },
  {
    key: "serums",
    title: "Serum bottles",
    page: "Adventures",
    where: 'The twelve serum bottles in "A little bottle of possibility"',
    now: { src: "/images/evolution/serums/cutouts/1.webp", size: "105 × 115" },
    problem:
      "Each bottle is about half the size it is shown at, so all twelve are soft on sharp screens.",
    format: "small",
    file: "/images/evolution/serums/cutouts/<id>.webp, about 240 × 260",
    brief:
      "The same twelve bottles at twice the size, matching the approved catalogue. First try cutting them again from the existing sheet; generate new ones only if that is not sharp enough. The serum IDs and the order on the sheet must stay the same.",
    references:
      "The approved serum catalogue and its notes in the serums image folder."
  },
  {
    key: "logo",
    title: "Logo",
    page: "Brand kit",
    where: "The logo shown and offered for download on the brand kit page",
    now: { src: "/images/yunipals-logo.webp", size: "192 × 192" },
    problem:
      "The only logo file is 192 pixels, shown at 202 pixels and offered for download at that size.",
    format: "small",
    file: "/images/brandkit/yunipals-logo.svg, plus a 1024 × 1024 PNG",
    brief:
      "The official Yunipals logo, unchanged, as a vector file and a large PNG.",
    references: "The current logo.",
    source:
      "From the designer's original files. A logo must not be redrawn by an image generator."
  }
];
