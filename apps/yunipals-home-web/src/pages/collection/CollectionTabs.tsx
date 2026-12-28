import { CollectionEditionNav } from "@/components/CollectionEditionNav";
import { TabsDivider } from "@/components/ui/segmented-tabs";
import { editionAddress } from "@/lib/collectionEdition";

export function CollectionTabs() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-5 sm:pt-6">
      <CollectionEditionNav
        edition="islands"
        href={(edition) => `${editionAddress(edition)}#collection`}
      />
      <TabsDivider className="mb-0 sm:mb-0" />
    </div>
  );
}
