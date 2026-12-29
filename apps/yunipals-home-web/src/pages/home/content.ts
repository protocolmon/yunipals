import {
  collectionPages,
  leaderboardPage,
  packsEnabled,
  sitePages,
  type SitePage
} from "@/components/navigation/sitePages";
import { environment } from "@/environment";

/*
 * What the home page says about each step and the pages inside it. Every
 * sentence describes something the site does today.
 */

export type PageStory = {
  tagline: string;
  about: string;
  /** The chains it lives on, where that helps a collector decide. */
  chains?: string[];
  does: string[];
  cta: string;
};

export type HomeStep = {
  key: string;
  title: string;
  text: string;
  pages: SitePage[];
};

export const stories: Record<string, PageStory> = {
  og: {
    tagline: "Where it all began: the original Yunipals.",
    about:
      "The original Yunipals live on Ethereum, Polygon and BNB Chain. Search by token ID, wallet or name, then narrow the collection by trait, chain or price. Switch on For sale to see only the Yunipals you can buy right now, and open any one to see its card and traits up close.",
    chains: ["Ethereum", "Polygon", "BNB Chain"],
    does: [
      "Filter by trait, chain and price",
      "See which ones are for sale",
      "Open any Yunipal's card"
    ],
    cta: "Browse OG"
  },
  "og-base": {
    tagline: "The Base airdrop edition of the originals.",
    about:
      "The originals have an edition of their own on Base, from the Base airdrop. Browse it with the same filters as the originals, check which Yunipals are listed for sale on Base, and open any of them to see its card.",
    chains: ["Base"],
    does: ["Browse the Base edition", "Filter and see what's for sale"],
    cta: "Browse OG Base"
  },
  tcg: {
    tagline: "Trading cards opened from packs.",
    about:
      "Yunipals trading cards come out of packs, each with its own art and rarity. Browse the whole set, filter by type, and open any card to see it large. When you find a card worth keeping, send it through a portal to get its grade.",
    does: ["Browse every card", "Send a card to be graded"],
    cta: "Browse TCG"
  },
  islands: {
    tagline: "The floating islands Yunipals call home.",
    about:
      "The floating islands are where Yunipals live, and each island is a collectible of its own. Browse every island, original and airdropped. Islands matter in the Arena too: every battle is fought on one, drawn at random.",
    does: ["Browse every island", "Look up an island or a wallet"],
    cta: "Browse Islands"
  },
  exomon: {
    tagline: "The Exomon collection on Solana.",
    about:
      "Exomon is a collection of its own on Solana. Browse every Exomon, narrow them down by trait, and open any one to see it up close.",
    chains: ["Solana"],
    does: ["Browse Exomon", "Filter by trait"],
    cta: "Browse Exomon"
  },
  arena: {
    tagline: "Battles your Yunipal can join.",
    about:
      "Enter one of your Yunipals into an open battle. When the queue is full, every fighter locks in a strategy, an island is drawn at random and the referee decides the fight. You watch the result as a short film, and winners claim their rewards.",
    does: [
      "Join an open battle",
      "Lock in your strategy",
      "Watch the result as a film"
    ],
    cta: "Join a battle"
  },
  comics: {
    tagline: "Arena finals, drawn as comics.",
    about:
      "The Arena's finals are drawn as comics. Read the latest story, catch up on every comic so far, and look out for Yunipals you know among the fighters.",
    does: ["Read the latest comic", "Catch up on every comic"],
    cta: "Read the comics"
  },
  adventures: {
    tagline: "Serums, fusion and new paths for your Yunipals.",
    about:
      "Adventures take your Yunipals beyond the collection. Use serums, fuse Yunipals together and follow new paths, each with its own cards to find.",
    does: ["Use a serum", "Fuse two Yunipals", "Find a new path"],
    cta: "Go on an adventure"
  },
  leaderboard: {
    tagline: "The top collectors, ranked by score.",
    about:
      "Every collector is ranked by score. See who's on top, find your own rank by wallet, and open any collector to look through their collection.",
    does: ["See the top collectors", "Find your own rank"],
    cta: "See the leaderboard"
  },
  packs: {
    tagline: "Open a pack and meet a new Yunipal.",
    about:
      "Each Yunipals booster pack holds one original Yunipal NFT on Base, with its type, color, horn and glitter chosen at random. Your original unlocks its own collection of 264 variants, and earns daily mints to collect them.",
    chains: ["Base"],
    does: [
      "Open a booster pack",
      "Get an original Yunipal",
      "Claim its daily mints"
    ],
    cta: "See the packs"
  },
  grading: {
    tagline: "Find out how good your cards really are.",
    about:
      "Any TCG card you own can be graded. A portal looks the card over and records its grade on the chain, where anyone can check it. A high grade makes a card stand out in your collection.",
    does: [
      "Grade any TCG card you own",
      "See all your graded cards in one place",
      "Gift a graded card to another collector"
    ],
    cta: "Grade a card"
  }
};

export const homeSteps: HomeStep[] = [
  // Opening a pack comes first wherever packs are on sale.
  ...(packsEnabled
    ? [
        {
          key: "packs",
          title: "Open packs",
          text: "Every pack holds an original Yunipal with a collection of its own to grow.",
          pages: [sitePages.packs]
        }
      ]
    : []),
  {
    key: "collect",
    title: "Collect",
    text: `The original Yunipals on Ethereum, Polygon and BNB Chain, plus their Base edition${
      environment.exomonEnabled
        ? ", the TCG cards and Exomon on Solana"
        : " and the TCG cards"
    }.`,
    // Islands are shown under Explore, so each page appears once.
    pages: collectionPages.filter((page) => page.key !== "islands")
  },
  // The Arena, Adventures and the leaderboard each get a section of their
  // own rather than sharing one switch.
  {
    key: "battle",
    title: "Battle",
    text: "Enter your Yunipal in the Arena and watch the fight as a film.",
    pages: [sitePages.arena]
  },
  {
    key: "adventures",
    title: "Go on adventures",
    text: "Take your Yunipals beyond the collection with serums, fusion and new paths.",
    pages: [sitePages.adventures]
  },
  {
    key: "compete",
    title: "Compete",
    text: "Every collector is ranked by score. See who's on top and where you stand.",
    pages: [leaderboardPage]
  },
  ...(environment.portalsEnabled
    ? [
        {
          key: "grade",
          title: "Grade",
          text: "Send a card through a portal and get its grade on the chain.",
          pages: [sitePages.grading]
        }
      ]
    : []),
  {
    key: "explore",
    title: "Explore",
    text: "Visit the islands Yunipals call home, and follow their stories in the comics.",
    pages: [sitePages.islands, sitePages.comics]
  }
];
