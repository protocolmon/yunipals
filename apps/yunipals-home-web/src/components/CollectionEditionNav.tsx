import { Crown, RectangleVertical, Sparkles, TreePalm } from "lucide-react";

import { SegmentedTabs } from "@/components/ui/segmented-tabs";
import {
  collectionEditions,
  type CollectionEdition
} from "@/lib/collectionEdition";
import { islandsCollectionHref } from "@/lib/islandsIndexer";

/* The same names and icons as the site menu's collection pages. */
const tabs = {
  og: { label: "OG", Icon: Sparkles },
  airdrop: { label: "OG Base", Icon: Crown },
  tcg: { label: "TCG", Icon: RectangleVertical }
};

export function CollectionEditionNav({
  edition,
  href,
  className,
  islandsHref = islandsCollectionHref
}: {
  edition?: CollectionEdition | "islands";
  href: (edition: CollectionEdition) => string;
  className?: string;
  islandsHref?: string | null;
}) {
  return (
    <SegmentedTabs
      label="Yunipals collections"
      value={edition ?? null}
      className={className}
      tabs={[
        ...collectionEditions.map((value) => ({
          key: value,
          ...tabs[value],
          to: href(value)
        })),
        ...(islandsHref
          ? [
              {
                key: "islands",
                label: "Islands",
                Icon: TreePalm,
                to: islandsHref
              }
            ]
          : [])
      ]}
    />
  );
}
