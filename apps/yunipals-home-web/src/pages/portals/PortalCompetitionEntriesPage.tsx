import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import { ArrowLeft, RefreshCw, Sparkles } from "lucide-react";
import { isAddress } from "viem";
import { z } from "zod";

import { CardLightbox } from "@/components/CardLightbox";
import { YunipalsLoader } from "@/components/YunipalsLoader";
import { portalImage, portalPrice, portalRequest } from "@/lib/portals";
import { shortAddress } from "@/lib/format";
import { PortalHistoryArtwork } from "./PortalHistoryArtwork";

const uint = z.string().regex(/^(0|[1-9][0-9]{0,77})$/);
const schema = z.object({
  competition: z.object({ batchSize: uint }).nullable(),
  batch: z.object({
    id: uint,
    funded: z.number(),
    completed: z.number(),
    settled: z.boolean(),
    pool: uint,
    theme: z.object({ title: z.string(), brief: z.string() }),
    entries: z.array(
      z.object({
        entryId: uint,
        requestId: uint,
        submitter: z.string().refine(isAddress),
        score: z.number().nullable(),
        rank: z.number().nullable(),
        artwork: z
          .object({
            tokenId: uint,
            name: z.string(),
            image: z.string().url(),
            thumbnail: z.string().url()
          })
          .nullable()
      })
    )
  })
});

export function PortalCompetitionEntriesPage() {
  const { id = "" } = useParams();
  const validId = /^[1-9][0-9]{0,77}$/.test(id) && BigInt(id) < 2n ** 256n;
  const { address } = useAccount();
  const [expanded, setExpanded] = useState<{
    name: string;
    image: string;
  } | null>(null);
  const query = useQuery({
    queryKey: ["portals", "competition-entries", id],
    queryFn: async ({ signal }) =>
      schema.parse(
        await portalRequest(`/competitions/${id}/entries`, { signal })
      ),
    enabled: validId,
    refetchInterval: 8000,
    retry: 1
  });
  const batch = query.data?.batch;
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Link
        to={
          validId
            ? `/grading?before=${BigInt(id) + 1n}#competition-standings`
            : "/grading#competition-standings"
        }
        className="inline-flex items-center gap-2 rounded text-sm font-bold text-grape focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-grape"
      >
        <ArrowLeft size={16} aria-hidden="true" /> Back to standings
      </Link>
      <header className="relative isolate mt-5 overflow-hidden rounded-card bg-ink px-6 py-8 text-white sm:p-8">
        <img
          src="/images/portals/rainbow-portal.webp"
          width={1024}
          height={1536}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 -z-10 h-full w-1/2 object-cover opacity-25 [mask-image:linear-gradient(to_right,transparent,black)]"
        />
        <p className="text-xs font-bold uppercase tracking-widest text-sky">
          {validId ? `Competition #${id}` : "Competition"}
        </p>
        <h1 className="mt-3 font-display text-3xl">All entries</h1>
        {batch && (
          <>
            <h2 className="mt-3 font-display text-xl">{batch.theme.title}</h2>
            <p className="mt-2 max-w-2xl text-sm text-white/80">
              {batch.theme.brief}
            </p>
            <p className="mt-5 text-sm">
              <strong>
                {batch.funded} / {query.data?.competition?.batchSize ?? "—"}
              </strong>{" "}
              entries · {batch.completed} graded · {portalPrice(batch.pool)}{" "}
              USDC funded
            </p>
          </>
        )}
      </header>
      {!validId ? (
        <p role="alert" className="mt-6">
          Invalid competition number.
        </p>
      ) : (
        <>
          {query.isPending && (
            <YunipalsLoader
              label="Loading competition entries"
              className="mt-6 rounded-card bg-lavender/20 p-6"
            />
          )}
          {query.isError && (
            <div
              role="alert"
              className="mt-6 flex items-center gap-3 rounded-2xl border border-line bg-white p-5"
            >
              <p>
                {batch
                  ? "Updates are temporarily unavailable. Showing the last loaded entries."
                  : "Competition entries are unavailable. The competition may not exist yet, or its entries may still be updating."}
              </p>
              <button
                type="button"
                title="Retry loading entries"
                aria-label="Retry loading entries"
                disabled={query.isFetching}
                onClick={() => void query.refetch()}
                className="shrink-0 rounded-full border border-line p-2 text-grape hover:bg-lavender/20 focus-visible:outline-grape disabled:opacity-50"
              >
                <RefreshCw size={18} aria-hidden="true" />
              </button>
            </div>
          )}
          {batch && (
            <>
              <p className="mt-6 text-sm text-muted">
                {batch.settled
                  ? "Final standings."
                  : "Live standings can change as grades arrive."}{" "}
                Highest grades first; earlier entries win ties. Ungraded entries
                appear at the end.
              </p>
              {batch.entries.length === 0 ? (
                <div className="mt-6 rounded-card border border-line bg-white p-6">
                  <Sparkles className="text-grape" aria-hidden="true" />
                  <h2 className="mt-3 font-display text-xl">
                    The first spell is still to come
                  </h2>
                  <p className="mt-2 text-sm text-muted">
                    Entries will appear here once they join this competition.
                  </p>
                </div>
              ) : (
                <ol
                  aria-label={`All entries in competition ${id}`}
                  className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                >
                  {batch.entries.map((entry) => {
                    const artwork = entry.artwork;
                    return (
                      <li
                        key={entry.entryId}
                        className="rounded-card border border-line bg-white p-5 shadow-sm"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span className="rounded-full bg-lavender/25 px-3 py-1 text-sm font-bold text-grape">
                            {entry.rank === null
                              ? "Awaiting grade"
                              : `#${entry.rank}`}
                          </span>
                          {entry.score !== null && (
                            <p>
                              <strong className="font-display text-2xl text-grape">
                                {(entry.score / 4).toFixed(1)}
                              </strong>
                              <span className="ml-1 text-xs text-muted">
                                / 100
                              </span>
                            </p>
                          )}
                        </div>
                        <div className="mt-5 flex items-center gap-4">
                          {artwork ? (
                            <button
                              type="button"
                              onClick={() =>
                                setExpanded({
                                  name: artwork.name,
                                  image: portalImage(artwork.image)
                                })
                              }
                              aria-label={`View ${artwork.name} larger`}
                              aria-haspopup="dialog"
                              className="w-24 shrink-0 cursor-zoom-in rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-grape"
                            >
                              <PortalHistoryArtwork
                                image={portalImage(artwork.image)}
                                thumbnail={artwork.thumbnail}
                                label={artwork.name}
                                priority={false}
                              />
                            </button>
                          ) : (
                            <div className="flex aspect-[9/17] w-24 shrink-0 flex-col items-center justify-center gap-3 rounded-xl bg-lavender/20 p-2 text-center text-xs text-muted">
                              <Sparkles
                                className="text-grape"
                                aria-hidden="true"
                              />
                              {entry.score === null
                                ? "Grading in progress"
                                : "Artwork is being prepared"}
                            </div>
                          )}
                          <div className="min-w-0">
                            <h2 className="break-words font-display text-lg">
                              {artwork?.name ?? `Entry #${entry.entryId}`}
                            </h2>
                            <p className="mt-2 text-xs text-muted">
                              Entry #{entry.entryId}
                            </p>
                            <p
                              className="mt-2 text-xs text-muted"
                              title={entry.submitter}
                              aria-label={`Submitted by ${entry.submitter}`}
                            >
                              {shortAddress(entry.submitter)}
                              {address?.toLowerCase() ===
                                entry.submitter.toLowerCase() && (
                                <span className="ml-2 font-bold text-grape">
                                  You
                                </span>
                              )}
                            </p>
                            {artwork && (
                              <Link
                                to={`/grading/cards/${artwork.tokenId}`}
                                className="mt-3 inline-block rounded text-xs font-bold text-grape underline underline-offset-2 focus-visible:outline-grape"
                              >
                                View card history →
                              </Link>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </>
          )}
        </>
      )}
      {expanded && (
        <CardLightbox
          artwork={expanded}
          label={expanded.name}
          onClose={() => setExpanded(null)}
        />
      )}
    </main>
  );
}
