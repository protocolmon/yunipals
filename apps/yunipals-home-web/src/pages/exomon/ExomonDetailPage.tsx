import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Route } from "lucide-react";
import { Link, useParams } from "react-router-dom";

import { Address, DateToggle, HEADING } from "@/components/detail/atoms";
import { Journey, type JourneyStep } from "@/components/detail/Journey";
import {
  ARTWORK_FRAME,
  BackButton,
  COLUMNS,
  DetailHeader,
  DetailLinks,
  DetailLoading,
  DetailMessage,
  DetailPanel,
  DetailTabs,
  Facts,
  Flags,
  FRAME,
  NOTICE,
  PILL,
  RarityPoints,
  SHELL
} from "@/components/detail/layout";
import { TokenArtwork } from "@/components/TokenArtwork";
import { useCollectibleAnalytics } from "@/hooks/useCollectibleAnalytics";
import { usePageMetadata } from "@/hooks/usePageMetadata";
import { formatUpdatedAt, shortAddress } from "@/lib/format";
import {
  fetchExomonToken,
  isSolanaAddress,
  retrySolanaQuery,
  SolanaApiError,
  solanaCacheVersion
} from "@/lib/solanaIndexer";
import { cn } from "@/lib/utils";

const EXOMON_COLLECTION = "/collection/exomon";
const HIDDEN_TRAITS = [
  "rarity points",
  "rarity points capped",
  "rarity capped"
];

type ExomonTab = "story" | "journey";

function traitValue(value: unknown, displayType?: string) {
  if (displayType === "date" && typeof value === "number")
    return <DateToggle timestamp={value} />;
  return value === null || value === undefined ? "Unknown" : String(value);
}

const collector = (address: string) => `/collector/solana/${address}`;

/** An Exomon's own page, in the same design as an OG Yunipal's. */
export function ExomonDetailPage() {
  const { tokenId = "" } = useParams();
  const [tab, setTab] = useState<ExomonTab>("story");
  const valid = isSolanaAddress(tokenId);
  const detail = useQuery({
    enabled: valid,
    queryKey: [solanaCacheVersion, "token", tokenId],
    queryFn: ({ signal }) => fetchExomonToken(tokenId, signal),
    staleTime: 60_000,
    retry: retrySolanaQuery
  });
  useCollectibleAnalytics(
    Boolean(detail.data?.token),
    tokenId,
    "exomon",
    "solana"
  );
  usePageMetadata(
    detail.data?.token.name
      ? `${detail.data.token.name} — Exomon on Solana`
      : "Exomon on Solana — Yunipals"
  );

  const backToCollection = (
    <Link
      to={EXOMON_COLLECTION}
      className={cn(PILL, "border border-ink/15 bg-white text-ink")}
    >
      Back to Exomon
    </Link>
  );
  if (!valid)
    return (
      <DetailMessage
        title="That mint address is not valid"
        body="A Solana mint address is a long string of letters and digits. Check the address and try again."
        actions={backToCollection}
      />
    );
  if (detail.isPending) return <DetailLoading label="Loading Exomon" />;
  if (detail.isError) {
    const status =
      detail.error instanceof SolanaApiError ? detail.error.status : 0;
    return (
      <DetailMessage
        title={
          status === 404
            ? "This Exomon could not be found"
            : "This Exomon could not be loaded"
        }
        body={
          status === 404
            ? "This mint is not in the Exomon collection."
            : status === 503
              ? "Ownership for this Exomon is temporarily unavailable. Please try again after the next index scan."
              : "Exomon details are temporarily unavailable."
        }
        actions={
          <>
            {status !== 404 && (
              <button
                type="button"
                onClick={() => void detail.refetch()}
                className={cn(PILL, "bg-ink text-white")}
              >
                Try again
              </button>
            )}
            {backToCollection}
          </>
        }
      />
    );
  }

  const { token, observedChanges } = detail.data;
  const name = token.name ?? "Exomon";
  const description = token.document?.description?.trim() || null;
  const traits = (token.attributes ?? []).filter(
    (attribute) => !HIDDEN_TRAITS.includes(attribute.trait_type.toLowerCase())
  );
  const capped =
    token.rarityPointsCapped !== null &&
    token.rarityPoints !== null &&
    token.rarityPointsCapped !== token.rarityPoints;

  // Observed changes, oldest first, then where it lives today.
  const steps: JourneyStep[] = [...observedChanges]
    .sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt))
    .map((change, index) => ({
      key: `${change.observedAt}-${index}`,
      when: (
        <DateToggle timestamp={Date.parse(change.observedAt) / 1000} withTime />
      ),
      title: change.burnt ? (
        "Burned"
      ) : change.owner ? (
        <>
          {change.previousBurnt ? "Active again with" : "Moved in with"}{" "}
          <Address value={change.owner} href={collector(change.owner)} />
        </>
      ) : (
        "Owner changed"
      ),
      note: change.previousOwner ? (
        <>
          From{" "}
          <Address
            value={change.previousOwner}
            href={collector(change.previousOwner)}
          />
        </>
      ) : (
        "No previous owner seen"
      )
    }));
  steps.push(
    token.burned
      ? {
          key: "now",
          current: true,
          when: "Today",
          title: "Burned",
          note: "It has no collector now."
        }
      : {
          key: "now",
          current: true,
          when: "Today",
          title: token.owner ? (
            <>
              Lives with{" "}
              <Address value={token.owner} href={collector(token.owner)} />
            </>
          ) : (
            "Owner unavailable"
          ),
          note: formatUpdatedAt(token.ownershipObservedAt)
        }
  );

  return (
    <main className={SHELL}>
      <article className={FRAME}>
        <BackButton fallback={EXOMON_COLLECTION} />
        <div className={cn(COLUMNS, "mt-5")}>
          <div
            className={cn(
              ARTWORK_FRAME,
              "aspect-square",
              token.burned && "opacity-70 grayscale"
            )}
          >
            <TokenArtwork src={token.image} alt={`${name} artwork`} eager />
          </div>

          <div className="min-w-0">
            <DetailHeader
              chain="solana"
              eyebrow="Solana · Exomon"
              name={name}
              muted={!token.name}
              id={{
                display: `Mint ${shortAddress(token.tokenId)}`,
                value: token.tokenId,
                label: `Copy mint address ${token.tokenId}`
              }}
              aside={
                <>
                  <RarityPoints
                    points={token.rarityPointsCapped ?? token.rarityPoints}
                    raw={capped ? token.rarityPoints : null}
                  />
                  <Flags
                    flags={[
                      token.burned && {
                        key: "burned",
                        label: "Burned",
                        tone: "text-red-600"
                      }
                    ]}
                  />
                </>
              }
            />

            <DetailTabs
              idPrefix="exomon"
              label="Exomon page sections"
              tab={tab}
              onChange={setTab}
              tabs={[
                { id: "story", label: "Story", Icon: BookOpen },
                { id: "journey", label: "Journey", Icon: Route }
              ]}
            />

            {tab === "story" && (
              <DetailPanel idPrefix="exomon" id="story">
                {token.burned && (
                  <p
                    role="status"
                    className={cn(
                      NOTICE,
                      "border-red-200 bg-red-50 text-red-900"
                    )}
                  >
                    This Exomon was burned. Its traits are kept as a record.
                  </p>
                )}
                {description && (
                  <p className="mt-4 text-base leading-[1.65] text-ink/90 first-letter:float-left first-letter:pr-2 first-letter:pt-1.5 first-letter:font-display first-letter:text-[46px] first-letter:leading-[.8] first-letter:text-grape">
                    {description}
                  </p>
                )}
                <h2 className={HEADING}>Traits</h2>
                {traits.length ? (
                  <Facts
                    facts={traits.map((attribute) => ({
                      label: attribute.trait_type,
                      value: traitValue(attribute.value, attribute.display_type)
                    }))}
                  />
                ) : (
                  <p className="mt-2 text-[13px] text-muted">
                    Traits are unavailable for this Exomon.
                  </p>
                )}
              </DetailPanel>
            )}

            {tab === "journey" && (
              <DetailPanel idPrefix="exomon" id="journey">
                <h2 className="mt-5 font-display text-xl">
                  The journey so far
                </h2>
                <p className="mt-1 text-[13px] text-muted">
                  Owner changes seen between index scans, not a complete
                  transfer history.
                </p>
                <Journey steps={steps} />
              </DetailPanel>
            )}

            <DetailLinks
              links={[
                {
                  label: "Solscan",
                  href: `https://solscan.io/token/${encodeURIComponent(token.tokenId)}`
                }
              ]}
            />
          </div>
        </div>
      </article>
    </main>
  );
}
