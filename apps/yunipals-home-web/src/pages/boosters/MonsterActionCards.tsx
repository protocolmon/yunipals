import { useState } from "react";
import { ArrowRight, ImageOff } from "lucide-react";
import { Link } from "react-router-dom";

import { CardArtworkLoader } from "@/components/CardArtworkLoader";
import { cn } from "@/lib/utils";

type MonsterActionCardsProps = {
  tokenId: string;
  canAdventure: boolean;
  canGrade: boolean;
  hasHistory: boolean;
  loading?: boolean;
};

function ActionIllustration({
  image,
  alt,
  title
}: {
  image: string;
  alt: string;
  title: string;
}) {
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading"
  );
  return (
    <div className="relative aspect-[3/2] overflow-hidden bg-lavender/20">
      {status === "loading" && (
        <div className="absolute inset-0">
          <CardArtworkLoader
            label={title}
            message="Loading illustration…"
            className="h-full aspect-auto rounded-none"
          />
        </div>
      )}
      {status === "error" ? (
        <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-muted">
          <ImageOff size={28} aria-hidden="true" />
          <span>Illustration unavailable</span>
        </div>
      ) : (
        <img
          src={`/images/monster-actions/${image}-v1.webp`}
          alt={alt}
          width={768}
          height={512}
          loading="lazy"
          decoding="async"
          onLoad={() => setStatus("ready")}
          onError={() => setStatus("error")}
          className={cn(
            "relative h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105",
            status !== "ready" && "opacity-0"
          )}
        />
      )}
    </div>
  );
}

export function MonsterActionCards({
  tokenId,
  canAdventure,
  canGrade,
  hasHistory,
  loading = false
}: MonsterActionCardsProps) {
  const cards = [
    {
      visible: canAdventure,
      title: "Adventures, serums & fusion",
      description:
        "Discover adventures and new possibilities for your Yunipal.",
      action: "Explore adventures",
      href: `/adventures/cards/${tokenId}`,
      image: "adventures",
      alt: "A grinning Yunidragon reaches for magic rising from glowing serums."
    },
    {
      visible: canGrade,
      title: "Step into a portal",
      description: "Explore portals to give this card a new look and a grade.",
      action: "Explore grading",
      href: `/grading?card=${tokenId}`,
      image: "grading",
      alt: "A delighted purple Yunifairy flies toward the rainbow portal."
    },
    {
      visible: hasHistory,
      title: "Artwork & grading history",
      description: "Look back through this card’s artwork and grading journey.",
      action: "View card history",
      href: `/grading/cards/${tokenId}`,
      image: "history",
      alt: "A scrapbook captures blue and red Yuniturtles laughing and waving."
    }
  ].filter((card) => card.visible);

  if (cards.length === 0 && !loading) return null;

  return (
    <section
      aria-labelledby="monster-explore-heading"
      className="mt-12 border-t border-line pt-8"
    >
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="monster-explore-heading" className="font-display text-xl">
          Explore this Yunipal
        </h2>
        <p className="text-xs text-muted">Illustrated previews</p>
      </div>
      <div
        className={cn(
          "grid gap-5",
          !loading && cards.length === 1 ? "max-w-sm" : "sm:grid-cols-2",
          !loading && cards.length === 3 && "lg:grid-cols-3"
        )}
      >
        {loading ? (
          <>
            <p role="status" className="sr-only">
              Loading options for this Yunipal…
            </p>
            {[0, 1].map((index) => (
              <div
                key={index}
                aria-hidden="true"
                className="overflow-hidden rounded-card border border-line bg-surface shadow-card"
              >
                <div className="aspect-[3/2] bg-lavender/30 motion-safe:animate-pulse" />
                <div className="space-y-3 p-5 motion-safe:animate-pulse">
                  <div className="h-6 w-3/4 rounded bg-line" />
                  <div className="h-4 w-full rounded bg-line/60" />
                  <div className="h-4 w-2/3 rounded bg-line/60" />
                  <div className="h-5 w-1/3 rounded bg-lavender/40" />
                </div>
              </div>
            ))}
          </>
        ) : (
          cards.map((card) => (
            <Link
              key={card.image}
              to={card.href}
              className="group flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface shadow-card transition-shadow hover:shadow-cardHover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-grape motion-reduce:transition-none"
            >
              <ActionIllustration
                image={card.image}
                alt={card.alt}
                title={card.title}
              />
              <div className="flex flex-1 flex-col p-5">
                <h3 className="text-lg font-bold leading-snug text-ink">
                  {card.title}
                </h3>
                <p className="mb-5 mt-2 text-sm leading-relaxed text-muted">
                  {card.description}
                </p>
                <span className="mt-auto flex items-center justify-between gap-3 text-sm font-bold text-grape">
                  {card.action}
                  <ArrowRight size={18} aria-hidden="true" />
                </span>
              </div>
            </Link>
          ))
        )}
      </div>
    </section>
  );
}
