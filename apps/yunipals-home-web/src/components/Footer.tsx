import { Link } from "react-router-dom";

import {
  collectionPages,
  leaderboardPage,
  packsPage,
  playPages,
  proposalsPage
} from "@/components/navigation/sitePages";
import { ChainLogo } from "@/components/ui/ChainLogo";
import type { DisplayChainId } from "@/data/chains";
import { environment } from "@/environment";
import { cn } from "@/lib/utils";

type FooterLink = { label: string; to: string };

const FOCUS =
  "rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-badge focus-visible:ring-offset-2";

/* The same pages as the site menu, so features switched off stay hidden. */
const groups: { title: string; links: FooterLink[] }[] = [
  { title: "Collection", links: collectionPages },
  // Packs lead the Play column, as they come first in the menu.
  { title: "Play", links: [...(packsPage ? [packsPage] : []), ...playPages] },
  {
    title: "Community",
    links: [leaderboardPage, proposalsPage]
  },
  {
    title: "Project",
    links: [
      { label: "Brandkit", to: "/brandkit" },
      { label: "Contracts", to: "/contracts" }
    ]
  }
];

const legal: FooterLink[] = [
  { label: "Terms of Use", to: "/terms" },
  { label: "Privacy Notice", to: "/privacy" }
];

const chains: { id: DisplayChainId; label: string; tint: string }[] = [
  { id: "ethereum", label: "Ethereum", tint: "text-ethereum" },
  { id: "base", label: "Base", tint: "text-basechain" },
  { id: "polygon", label: "Polygon", tint: "text-polygon" },
  { id: "bnb", label: "BNB Chain", tint: "text-bnbchain" },
  ...(environment.exomonEnabled
    ? [{ id: "solana" as const, label: "Solana", tint: "text-grape" }]
    : [])
];

/* Yunipals from the Adventures crew; the last three show from 640px. */
const crew = [
  "yunidragon-blue",
  "yunifairy-purple",
  "yunichick-yellow",
  "yuniturtle-blue",
  "yunikles-green",
  "yunicursed-red",
  "yunisheep-yellow",
  "yuniaqua-purple"
];

function Crew() {
  return (
    <ul
      aria-hidden="true"
      className="flex -translate-y-1/2 justify-center -space-x-3 sm:-space-x-2"
    >
      {crew.map((name, index) => (
        <li
          key={name}
          className={cn(
            "overflow-hidden rounded-full border-4 border-white bg-white shadow-sm",
            index > 4 && "hidden sm:block",
            index % 2 === 1 && "translate-y-2"
          )}
        >
          <img
            src={`/images/adventure-crew/${name}.webp`}
            alt=""
            width={400}
            height={400}
            loading="lazy"
            className="h-14 w-14 scale-125 object-cover object-[center_60%] sm:h-16 sm:w-16"
          />
        </li>
      ))}
    </ul>
  );
}

export function Footer({ exomonView = false }: { exomonView?: boolean }) {
  return (
    // The top margin keeps the crew, which stands on the footer's edge,
    // clear of the end of every page.
    <footer className="mt-10 bg-lavender/20">
      <div className="mx-auto max-w-6xl px-4">
        <Crew />
      </div>
      <div className="mx-auto max-w-6xl px-4 pb-8 pt-2 lg:pt-6">
        <div className="grid gap-10 lg:grid-cols-[1.2fr_2fr] lg:gap-16">
          <div className="max-w-xs">
            <Link
              to="/"
              className={cn("inline-flex items-center gap-3", FOCUS)}
            >
              <img
                src="/images/yunipals-logo.webp"
                alt=""
                width={192}
                height={192}
                loading="lazy"
                className="h-10 w-10"
              />
              <span className="display text-xl text-ink">Yunipals</span>
            </Link>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              A growing universe of collectible Yunis.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-4">
            {groups.map((group) => (
              <nav key={group.title} aria-label={`${group.title} pages`}>
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-muted">
                  {group.title}
                </h2>
                <ul className="mt-3 space-y-2">
                  {group.links.map((link) => (
                    <li key={link.to}>
                      <Link
                        to={link.to}
                        className={cn(
                          "text-sm font-semibold text-ink transition hover:text-badge",
                          FOCUS
                        )}
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>
        <div className="mt-12 flex flex-col gap-4 border-t border-ink/10 pt-6 lg:flex-row lg:items-center lg:justify-between">
          {exomonView ? (
            <p className="inline-flex items-center gap-1.5 text-xs font-bold text-muted">
              <ChainLogo chainId="solana" className="h-4 w-4 text-grape" />
              Exomon · Solana Mainnet
            </p>
          ) : (
            <ul
              aria-label="Chains"
              className="flex flex-wrap items-center gap-x-4 gap-y-2"
            >
              {chains.map((chain) => (
                <li
                  key={chain.id}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-muted"
                >
                  <ChainLogo
                    chainId={chain.id}
                    className={cn("h-4 w-4", chain.tint)}
                  />
                  {chain.label}
                </li>
              ))}
            </ul>
          )}
          <ul className="flex flex-wrap gap-x-5 gap-y-2">
            {legal.map((link) => (
              <li key={link.to}>
                <Link
                  to={link.to}
                  className={cn(
                    "text-sm font-semibold text-muted underline-offset-4 hover:text-ink hover:underline",
                    FOCUS
                  )}
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
