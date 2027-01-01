import {
  BadgeCheck,
  BookOpen,
  Compass,
  Crown,
  Gift,
  Lightbulb,
  Orbit,
  RectangleVertical,
  Sparkles,
  Swords,
  TreePalm,
  Trophy,
  type LucideIcon
} from "lucide-react";

import { environment } from "@/environment";
import { collectionViewPaths } from "@/lib/collectionAddress";

/*
 * The site's pages as the menu and the home page show them. Packs, Grading
 * and Exomon appear only where their features are switched on.
 */

export type SitePage = {
  key: string;
  label: string;
  to: string;
  blurb: string;
  Icon: LucideIcon;
  /** A picture of the page from public/images. */
  art: string;
};

export const packsEnabled =
  environment.boostersEnabled || environment.boosterLaunchId === "base-ypal-v1";

const og: SitePage = {
  key: "og",
  label: "OG",
  to: collectionViewPaths.og,
  blurb: "The original Yunipals on Ethereum, Polygon and BNB Chain",
  Icon: Sparkles,
  art: "/images/yunipals-ethereum-banner.webp"
};
const ogBase: SitePage = {
  key: "og-base",
  label: "OG Base",
  to: collectionViewPaths.airdrop,
  blurb: "The Base airdrop edition of the originals",
  Icon: Crown,
  art: "/images/yunipals-base-banner.webp"
};
const tcg: SitePage = {
  key: "tcg",
  label: "TCG",
  to: collectionViewPaths.tcg,
  blurb: "Trading cards opened from packs",
  Icon: RectangleVertical,
  art: "/images/portals/rainbow-portal-card-v3.webp"
};
const islands: SitePage = {
  key: "islands",
  label: "Islands",
  to: collectionViewPaths.islands,
  blurb: "The floating islands Yunipals call home",
  Icon: TreePalm,
  art: "/images/yunipals-islands-square.webp"
};
const exomon: SitePage = {
  key: "exomon",
  label: "Exomon",
  to: collectionViewPaths.exomon,
  blurb: "The Exomon collection on Solana",
  Icon: Orbit,
  art: "/images/og-source/exomon.webp"
};
const arena: SitePage = {
  key: "arena",
  label: "Arena",
  to: "/arena",
  blurb: "Join a battle and read the four-page comic",
  Icon: Swords,
  art: "/images/arena/anime-background.webp"
};
const comics: SitePage = {
  key: "comics",
  label: "Comics",
  to: "/arena/comics",
  blurb: "Arena battles, drawn as comics",
  Icon: BookOpen,
  art: "/images/arena/anime-chick.webp"
};
const adventures: SitePage = {
  key: "adventures",
  label: "Adventures",
  to: "/adventures",
  blurb: "Serums, fusion and new paths",
  Icon: Compass,
  art: "/images/monster-actions/adventures-v1.webp"
};
const packs: SitePage = {
  key: "packs",
  label: "Packs",
  to: "/boosters",
  blurb: "Open a pack for a new Yunipal",
  Icon: Gift,
  // The booster pack on sale today; Nightforge is an upcoming airdrop.
  art: "/images/boosters/yunipals-pack-v1.webp"
};
const grading: SitePage = {
  key: "grading",
  label: "Grading",
  to: "/grading",
  blurb: "Grade your cards in a portal",
  Icon: BadgeCheck,
  art: "/images/monster-actions/grading-v1.webp"
};

export const leaderboardPage: SitePage = {
  key: "leaderboard",
  label: "Leaderboard",
  to: "/leaderboard",
  blurb: "The top collectors, ranked by score",
  Icon: Trophy,
  art: "/images/adventure-crew/yunidragon-blue.webp"
};

export const proposalsPage: SitePage = {
  key: "proposals",
  label: "Proposals",
  to: "/proposals",
  blurb: "Ideas the community is shaping",
  Icon: Lightbulb,
  art: "/images/yunipals-ethereum-banner.webp"
};

export const collectionPages: SitePage[] = [
  og,
  ogBase,
  tcg,
  islands,
  ...(environment.exomonEnabled ? [exomon] : [])
];

/** Packs stand on their own in the menus, before Collection, when on sale. */
export const packsPage: SitePage | null = packsEnabled ? packs : null;

export const playPages: SitePage[] = [
  arena,
  comics,
  adventures,
  ...(environment.portalsEnabled ? [grading] : [])
];

export const sitePages = {
  og,
  ogBase,
  tcg,
  islands,
  exomon,
  arena,
  comics,
  adventures,
  packs,
  grading
};

/** Which part of the site an address belongs to, for the menu's highlight. */
export function siteSection(
  pathname: string
): "home" | "packs" | "collection" | "play" | "leaderboard" | null {
  if (pathname === "/") return "home";
  // Wrapping PMON into YPAL is how packs are paid for.
  if (
    ["/boosters", "/wrap"].some(
      (root) => pathname === root || pathname.startsWith(`${root}/`)
    )
  )
    return "packs";
  // A Yunipal's page and a collector's page are part of the collection.
  if (
    ["/collection", "/collector", "/monsters"].some(
      (root) => pathname === root || pathname.startsWith(`${root}/`)
    )
  )
    return "collection";
  if (pathname === "/leaderboard") return "leaderboard";
  if (
    ["/arena", "/adventures", "/grading"].some(
      (root) => pathname === root || pathname.startsWith(`${root}/`)
    )
  )
    return "play";
  return null;
}
