import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { z } from "zod";
import { portalImage, type PortalCard } from "@/lib/portals";

const reportSchema = z.object({
  requestId: z.string(),
  competitionTheme: z
    .object({
      batchId: z.string().regex(/^[1-9][0-9]{0,76}$/),
      title: z.string()
    })
    .nullish()
});

export function PortalGradingNotes({
  publication,
  reportURI
}: {
  publication: PortalCard["publication"][number];
  reportURI: string;
}) {
  const [open, setOpen] = useState(false);
  const challenge = useQuery({
    queryKey: [
      "portals",
      "grading-challenge",
      publication.requestId,
      reportURI
    ],
    enabled: open,
    queryFn: async ({ signal }) => {
      const uri = portalImage(reportURI);
      if (!uri) throw new Error("Grading report unavailable.");
      const response = await fetch(uri, { signal, credentials: "omit" });
      if (!response.ok) throw new Error("Grading report unavailable.");
      const report = reportSchema.parse(await response.json());
      if (report.requestId !== publication.requestId)
        throw new Error("Grading report does not match this spell.");
      return report.competitionTheme ?? null;
    },
    staleTime: Infinity,
    retry: 1
  });
  return (
    <details
      className="mt-6 border-t border-line pt-5 text-sm"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer rounded font-semibold text-grape focus-visible:ring-2 focus-visible:ring-grape">
        Spell and grading notes
      </summary>
      {challenge.isLoading && (
        <p role="status" className="mt-3 text-muted">
          Loading grading challenge…
        </p>
      )}
      {challenge.isError && (
        <div className="mt-3 flex items-center gap-2 text-muted">
          <p>Grading challenge temporarily unavailable.</p>
          <button
            type="button"
            onClick={() => void challenge.refetch()}
            disabled={challenge.isFetching}
            aria-label="Retry grading challenge"
            title="Retry grading challenge"
            className="rounded-full p-2 text-grape focus-visible:ring-2 focus-visible:ring-grape disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
      {challenge.data && (
        <Link
          to={`/grading?before=${BigInt(challenge.data.batchId) + 1n}#competition-standings`}
          className="mt-3 inline-flex rounded font-semibold text-grape underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-grape"
        >
          View grading challenge #{challenge.data.batchId} ·{" "}
          {challenge.data.title}
        </Link>
      )}
      <p className="mt-3 whitespace-pre-wrap break-words">
        {publication.spell}
      </p>
      {publication.result.gradingReason && (
        <p className="mt-3 text-muted">{publication.result.gradingReason}</p>
      )}
      {publication.result.originality?.reason && (
        <p className="mt-3 text-muted">
          {publication.result.originality.reason}
        </p>
      )}
      {publication.result.originality?.sources?.map((source) => (
        <blockquote
          key={source.requestId}
          className="mt-3 border-l-2 border-lavender pl-3"
        >
          <p className="font-semibold">Earlier spell #{source.requestId}</p>
          <p className="mt-1 whitespace-pre-wrap break-words">
            {source.excerpt}
          </p>
          <p className="mt-1 text-muted">{source.reason}</p>
        </blockquote>
      ))}
    </details>
  );
}
