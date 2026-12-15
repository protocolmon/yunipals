import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import {
  BODY,
  CARD,
  CardFacts,
  CardId,
  ChainMark,
  GlitterMark,
  META,
  NAME,
  FACTS,
  ScaledCard,
  WORD
} from "@/components/CollectionCardParts";
import { TokenArtwork } from "@/components/TokenArtwork";
import { Parachute } from "@/components/ui/Parachute";
import type { CollectionToken } from "@/lib/collectionBrowser";
import { formatDecimal, shortAddress } from "@/lib/format";
import { cardFacts, cardName, cardRarityLevel } from "@/lib/tokenCard";
import { cn } from "@/lib/utils";
import { getDisplayedRarity, getTokenAttribute } from "@/lib/yunipalsIndexer";

type TokenCardProps = {
  token: CollectionToken;
  eager?: boolean;
  action?: ReactNode;
  market?: ReactNode;
};

/**
 * A status note (Purchased, Updating, Price unavailable) takes the price
 * tag's place and shape, top right, in the frosted glass of the chain mark.
 */
const STATUS_NOTE =
  "[&>p]:flex [&>p]:h-7 [&>p]:items-center [&>p]:gap-1.5 [&>p]:rounded-l-full [&>p]:bg-white/25 [&>p]:pl-2.5 [&>p]:pr-3 [&>p]:text-[10px] [&>p]:font-extrabold [&>p]:uppercase [&>p]:tracking-widest [&>p]:text-white [&>p]:backdrop-blur-md [&>p]:[text-shadow:0_1px_2px_rgba(13,21,38,.35)]";

/**
 * Special, as a small plate on the artwork's bottom left.
 */
function SpecialPlate() {
  return (
    <span
      className={cn(
        "absolute bottom-2.5 left-2.5 rounded-full bg-white/90 px-2 py-1 text-grape shadow-sm backdrop-blur-md",
        WORD
      )}
    >
      Special
    </span>
  );
}

/**
 * Rarity points with a thin line underneath that grows with the level: one
 * eighth for under 200 points, the full width from 1,000,000.
 */
function Rarity({ points }: { points: string }) {
  const level = cardRarityLevel(points);
  if (level === null) return null;
  return (
    <span
      title={`Rarity level ${level} of 8`}
      className="relative inline-block h-5"
    >
      {formatDecimal(points, Number(points) < 100 ? 1 : 0)}
      <abbr
        title="Rarity points"
        className="ml-1 text-[10px] font-bold text-muted no-underline"
      >
        RP
      </abbr>
      <span
        aria-hidden="true"
        className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-ink/10"
      >
        <span
          className="block h-full rounded-full bg-ink"
          style={{ width: `${(level / 8) * 100}%` }}
        />
      </span>
      <span className="sr-only">, level {level} of 8</span>
    </span>
  );
}

export function TokenCard({ token, eager, action, market }: TokenCardProps) {
  const name = token.name || "Unknown Yunipal";
  const facts = cardFacts(token);
  const rarity = getDisplayedRarity(token);
  const special = getTokenAttribute(token, "Special") === "Yes";
  const airdrop = getTokenAttribute(token, "Airdrop") === "Yes";
  const glitter = getTokenAttribute(token, "Glitter");
  const hasGlitter =
    typeof glitter === "string" &&
    glitter.trim() !== "" &&
    glitter.toLowerCase() !== "none";
  return (
    <ScaledCard>
      <article
        className={cn(
          CARD,
          "group shadow-card transition-shadow duration-300 hover:shadow-cardHover"
        )}
      >
        <div className="relative aspect-square shrink-0 overflow-hidden bg-lavender/25">
          <TokenArtwork
            src={token.image}
            alt={name}
            eager={eager}
            className="transition duration-500 motion-safe:group-hover:scale-105"
          />
          <ChainMark chainId={token.chain} />
          {hasGlitter && <GlitterMark label={glitter} />}
          {special && <SpecialPlate />}
          {market && (
            <div
              className={cn(
                "absolute right-0 top-3 z-10 max-w-[calc(100%-46px)] text-white",
                STATUS_NOTE
              )}
            >
              {market}
            </div>
          )}
        </div>
        {action && (
          <div
            className={cn("absolute right-3 z-20", market ? "top-12" : "top-3")}
          >
            {action}
          </div>
        )}
        <div className={BODY}>
          <h3
            className={cn(
              NAME,
              "flex items-center gap-1",
              token.name ? "text-ink" : "text-muted"
            )}
          >
            <Link
              to={`/collection/${token.chain}/${token.tokenId}`}
              title={name}
              aria-label={`View ${token.name || `Yunipal ${token.tokenId}`}`}
              className="min-w-0 truncate after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-badge"
            >
              {cardName(name)}
            </Link>
            {airdrop && (
              <span title="Airdrop" className="shrink-0 text-muted">
                <Parachute className="h-3.5 w-3.5" />
                <span className="sr-only">Airdrop</span>
              </span>
            )}
          </h3>
          <div className={META}>
            <p className="h-[22px] shrink-0 text-sm font-extrabold tabular-nums leading-5 text-ink">
              {rarity !== null && <Rarity points={rarity} />}
            </p>
            <div className="flex h-5 min-w-0 items-center">
              <CardId
                key={token.tokenId}
                value={token.tokenId}
                {...(token.chain === "solana" && {
                  display: `Mint ${shortAddress(token.tokenId)}`,
                  what: "mint address"
                })}
              />
            </div>
          </div>
          <CardFacts facts={facts} />
        </div>
      </article>
    </ScaledCard>
  );
}

const PULSE = "animate-pulse rounded bg-line motion-reduce:animate-none";

/**
 * The placeholder shown while a page of cards loads. It is built from the same
 * blocks as the card, so nothing moves when the cards arrive.
 */
export function TokenCardSkeleton() {
  return (
    <ScaledCard>
      <div aria-hidden="true" className={CARD}>
        <div className="aspect-square shrink-0 animate-pulse bg-line/65 motion-reduce:animate-none" />
        <div className={BODY}>
          <div className={cn(PULSE, "h-4 w-24")} />
          <div className={cn(PULSE, "mt-2 h-3 w-20 opacity-70")} />
          <div className={FACTS}>
            <div className={cn(PULSE, "h-3 w-3/4 opacity-60")} />
            <div className={cn(PULSE, "h-3 w-1/2 opacity-60")} />
          </div>
        </div>
      </div>
    </ScaledCard>
  );
}
