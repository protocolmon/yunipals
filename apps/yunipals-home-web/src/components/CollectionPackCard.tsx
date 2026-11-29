import { Link } from "react-router-dom";
import type { BoosterMonster } from "@protopals/yunipals-market-core/boosters";

import {
  CollectionCardContent,
  collectionCardClassName
} from "@/components/CollectionCardContent";
import { CollectionDailyClaimBadge } from "@/components/CollectionDailyPulls";
import { packGridTraits } from "@/lib/boosterCollectionGrid";
import { BoosterArtwork } from "@/pages/boosters/BoosterCollection";

export function CollectionPackCard({
  monster,
  eager = false
}: {
  monster: BoosterMonster;
  eager?: boolean;
}) {
  const traits = packGridTraits(monster);
  return (
    <article
      className={collectionCardClassName}
      data-collection-contract={monster.collection}
    >
      <Link
        to={`/monsters/${monster.collection}/${monster.tokenId}`}
        className="block rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-badge"
        aria-label={`View ${traits.Type} #${monster.tokenId}`}
      >
        <CollectionCardContent
          name={traits.Type}
          subtitle={`#${monster.tokenId}${monster.isOriginal ? " · Original" : monster.sequence != null ? ` · Sequence ${monster.sequence}` : ""}`}
          color={traits.Color}
          badges={[
            { label: traits.Color },
            { label: traits.Horn },
            ...(traits.Glitter === "Yes"
              ? [{ label: "Glitter", accent: true }]
              : [])
          ]}
          artwork={
            <BoosterArtwork
              uri={monster.metadataUri}
              card={monster}
              label={`${traits.Type} #${monster.tokenId}`}
              display="thumbnail"
              eager={eager}
            />
          }
        />
      </Link>
      <CollectionDailyClaimBadge monster={monster} />
    </article>
  );
}
