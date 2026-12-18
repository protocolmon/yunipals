import { RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";

import { YunipalsLoader } from "@/components/YunipalsLoader";
import { ChainLogo } from "@/components/ui/ChainLogo";
import { useOwnerLeaderboard } from "@/hooks/useOwnerLeaderboard";
import { formatDecimal, formatInteger, formatUpdatedAt } from "@/lib/format";
import { cn } from "@/lib/utils";

export function BaseScoreSummary({ owner }: { owner: string }) {
  const score = useOwnerLeaderboard(owner, "base");
  const profile = score.data;

  return (
    <section
      aria-label="Base Score summary"
      className="mb-4 rounded-2xl border border-basechain/20 bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <ChainLogo
            chainId="base"
            className="h-8 w-8 shrink-0 text-basechain"
          />
          <div>
            <h2 className="text-sm font-extrabold text-ink">Base Score</h2>
            <p className="mt-1 text-xs text-muted">
              {profile?.scoreVersion === "base-score-v3.1"
                ? "Each distinct Base OG variant counts once. Completed sets boost rarity by 5% within the set. Rainbow Fusions add up to 10,000 bonus points per wallet."
                : profile?.scoreVersion === "base-score-v3"
                  ? "Each distinct Base OG variant counts once. Completed sets and your rarest Rainbow Fusion add bonuses."
                  : "Active OG monsters on Base only. TCG cards and islands are excluded."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to="/leaderboard?category=base"
            className="rounded-full bg-ink px-4 py-2 text-sm font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-basechain focus-visible:ring-offset-2"
          >
            Base leaderboard
          </Link>
          <button
            type="button"
            aria-label="Refresh Base Score"
            title="Refresh Base Score"
            disabled={score.isFetching}
            onClick={() => void score.refetch()}
            className="grid h-9 w-9 place-items-center rounded-full border border-line text-ink hover:bg-line/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-basechain disabled:opacity-50"
          >
            <RefreshCw
              aria-hidden="true"
              size={16}
              className={cn(score.isFetching && "motion-safe:animate-spin")}
            />
          </button>
        </div>
      </div>
      {score.isLoading ? (
        <YunipalsLoader label="Loading Base Score…" className="mt-4" />
      ) : score.isError ? (
        <p role="status" className="mt-3 text-sm text-muted">
          Base Score is temporarily unavailable. Try refreshing.
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <p className="text-2xl font-black tabular-nums text-ink">
            {profile ? formatDecimal(profile.collectorScore, 0) : "0"}
          </p>
          <p className="text-sm font-bold text-basechain">
            {profile
              ? `Base Rank #${formatInteger(profile.collectorScoreRank)}`
              : "Unranked"}
          </p>
          {profile && (
            <p className="text-xs text-muted">
              {formatUpdatedAt(profile.updatedAt)}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
