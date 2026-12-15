import { Link } from "react-router-dom";
import type { BoosterMonster } from "@protopals/yunipals-market-core/boosters";

import {
  BODY,
  CARD,
  CardFacts,
  CardId,
  ChainMark,
  GlitterMark,
  META,
  NAME,
  ScaledCard,
  WORD
} from "@/components/CollectionCardParts";
import { CollectionDailyClaimBadge } from "@/components/CollectionDailyPulls";
import { packGridTraits } from "@/lib/boosterCollectionGrid";
import { cn } from "@/lib/utils";
import { BoosterArtwork } from "@/pages/boosters/BoosterCollection";

/** A soft wash of the card's colour behind its artwork. */
const ARTWORK_BACKGROUNDS: Record<string, string> = {
  Yellow: "from-amber-100 to-amber-50",
  Green: "from-mint to-emerald-50",
  Blue: "from-sky to-sky/20",
  Red: "from-rose-100 to-rose-50",
  Purple: "from-fuchsia-100 to-violet-50",
  Black: "from-slate-200 to-slate-100"
};

/** "Original" or "Sequence 3": the card's place in its mint family. */
function sequenceText(monster: BoosterMonster) {
  if (monster.isOriginal) return "Original";
  return monster.sequence != null ? `Sequence ${monster.sequence}` : null;
}

/**
 * A TCG card in the collection, in the same design as the OG card: the
 * artwork with the chain and glitter marks, then the name, the card's place
 * in its family beside the id, and its traits as label over value.
 */
export function CollectionPackCard({
  monster,
  eager = false
}: {
  monster: BoosterMonster;
  eager?: boolean;
}) {
  const traits = packGridTraits(monster);
  const label = `${traits.Type} #${monster.tokenId}`;
  const sequence = sequenceText(monster);
  return (
    <ScaledCard>
      <article
        className={cn(
          CARD,
          "group shadow-card transition-shadow duration-300 hover:shadow-cardHover"
        )}
        data-collection-contract={monster.collection}
      >
        <div
          className={cn(
            "relative aspect-square shrink-0 overflow-hidden bg-gradient-to-br",
            ARTWORK_BACKGROUNDS[traits.Color] ??
              "from-lavender/40 to-lavender/10"
          )}
        >
          <div className="mx-auto h-full w-2/3 transition duration-500 motion-safe:group-hover:scale-105">
            <BoosterArtwork
              uri={monster.metadataUri}
              card={monster}
              label={label}
              display="thumbnail"
              eager={eager}
            />
          </div>
          <ChainMark chainId="base" light />
          {traits.Glitter === "Yes" && <GlitterMark label="Glitter" light />}
        </div>
        <CollectionDailyClaimBadge monster={monster} />
        <div className={BODY}>
          <h3 className={cn(NAME, "text-ink")}>
            <Link
              to={`/monsters/${monster.collection}/${monster.tokenId}`}
              title={traits.Type}
              aria-label={`View ${label}`}
              className="block truncate after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-badge"
            >
              {traits.Type}
            </Link>
          </h3>
          <div className={META}>
            <p
              className={cn(
                "flex h-[22px] shrink-0 items-center",
                WORD,
                monster.isOriginal ? "text-grape" : "text-ink/70"
              )}
            >
              {sequence}
            </p>
            <div className="flex h-5 min-w-0 items-center">
              <CardId key={monster.tokenId} value={monster.tokenId} />
            </div>
          </div>
          <CardFacts
            facts={[
              ["Color", traits.Color],
              ["Horn", traits.Horn]
            ]}
          />
        </div>
      </article>
    </ScaledCard>
  );
}
