import {
  cardFinishes,
  finishOdds
} from "@protopals/yunipals-market-core/serums";
import { ExpandableCardArtwork } from "@/components/ExpandableCardArtwork";

export function AdventureFinishGallery() {
  return (
    <section className="mt-12">
      <h2 className="font-display text-2xl font-bold">
        Three collectible finishes
      </h2>
      <p className="mt-2 max-w-2xl text-muted">
        Your first serum reveals a finish that stays through later serums and
        grading. Every new fusion rolls its own finish, independent of serum
        rarity and Presence.
      </p>
      <div className="mt-5 grid grid-cols-3 gap-3 sm:gap-6">
        {finishOdds.map(({ finish, percent }) => (
          <figure key={finish}>
            <ExpandableCardArtwork
              image={`/images/evolution/finishes/${cardFinishes[finish].toLowerCase()}-cutout.webp`}
              label={`${cardFinishes[finish]} finish concept`}
              className="w-full"
            />
            <figcaption className="mt-2 text-center text-sm">
              {cardFinishes[finish]} · {percent}%
            </figcaption>
          </figure>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted">
        Approved finish concepts · not live NFTs. Golden uses the standard
        border width.
      </p>
    </section>
  );
}
