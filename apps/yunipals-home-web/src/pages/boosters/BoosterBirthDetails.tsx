import { useQuery } from "@tanstack/react-query";

import { DateToggle } from "@/components/detail/atoms";
import { type Fact, Facts } from "@/components/detail/layout";
import { environment } from "@/environment";
import { boosterQueryKey, fetchMonsterArtwork } from "@/lib/boosters";

export function BoosterBirthDetails({
  collection,
  tokenId,
  facts = []
}: {
  collection: string;
  tokenId: string;
  /** More facts shown after the birth ones, such as where the card lives. */
  facts?: readonly Fact[];
}) {
  const query = useQuery({
    queryKey: [...boosterQueryKey, "birth-metadata", collection, tokenId],
    queryFn: ({ signal }) =>
      fetchMonsterArtwork(
        `${environment.yunipalsIndexerUrl}/v1/boosters/metadata/${collection}/${tokenId}.json`,
        signal
      ),
    staleTime: 10000,
    refetchInterval: 15000,
    retry: 1
  });
  const attributes = query.data?.attributes;
  const day = attributes?.["birth day"];
  const born = attributes?.born;
  const valid =
    day !== undefined &&
    /^(0|[1-9][0-9]*)$/.test(day) &&
    born !== undefined &&
    /^[1-9][0-9]{0,11}$/.test(born);
  if (!valid)
    return (
      <>
        <p role="status" className="mt-2 text-[13px] text-muted">
          {query.isPending
            ? "Loading birth details…"
            : "Birth details are being prepared."}
        </p>
        {facts.length > 0 && <Facts facts={facts} />}
      </>
    );
  return (
    <Facts
      facts={[
        {
          label: "Birth day",
          value: (
            <span title="Days after the original was minted">Day {day}</span>
          )
        },
        {
          label: "Born",
          value: <DateToggle timestamp={Number(born)} withTime />
        },
        ...facts
      ]}
    />
  );
}
