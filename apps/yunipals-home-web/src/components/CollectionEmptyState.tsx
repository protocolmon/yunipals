import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

import { collectionAddress } from "@/lib/collectionAddress";
import type { CollectionEdition } from "@/lib/collectionEdition";
import { cn } from "@/lib/utils";

const collectionLabels = {
  og: "OG",
  airdrop: "OG Base",
  tcg: "TCG"
};

/** The quiet button an empty state offers; pages pass it to their action. */
export const emptyStateButtonClass = cn(
  "inline-flex h-10 max-w-full items-center justify-center gap-1.5 rounded-full border border-line bg-white px-4 text-sm font-bold text-ink transition hover:bg-line/40",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-badge focus-visible:ring-offset-2"
);

/**
 * When a collection shows nothing: one small Yunipal, a short message and a
 * quiet way on, centred where the cards would be.
 */
export function CollectionEmptyState({
  edition,
  title,
  description,
  action
}: {
  edition: CollectionEdition | "airdrop";
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-4 py-14 text-center">
      <img
        src="/images/adventure-crew/yunichick-yellow.webp"
        alt=""
        width={88}
        height={88}
        loading="lazy"
        className="h-[5.5rem] w-[5.5rem] rounded-full object-cover shadow-card ring-4 ring-white"
      />
      <h3 className="mt-4 text-balance font-display text-xl text-ink">
        {title}
      </h3>
      <p className="mt-1.5 max-w-md text-balance text-sm text-muted">
        {description}
      </p>
      <div className="mt-5">
        {action ?? (
          <Link
            to={`${collectionAddress(`edition=${edition}`)}#collection`}
            className={emptyStateButtonClass}
          >
            Explore {collectionLabels[edition]}
            <ArrowRight size={16} className="shrink-0" aria-hidden="true" />
          </Link>
        )}
      </div>
    </div>
  );
}
