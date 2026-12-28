import { CollectionEditionNav } from "@/components/CollectionEditionNav";
import { editionAddress } from "@/lib/collectionEdition";

export function CollectionTabs() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-5 sm:pt-6">
      <CollectionEditionNav
        edition="islands"
        href={(edition) => `${editionAddress(edition)}#collection`}
      />
    </div>
  );
}
