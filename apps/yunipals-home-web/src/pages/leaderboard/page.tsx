import {
  useInfiniteQuery,
  useQuery,
  useQueryClient
} from "@tanstack/react-query";
import {
  Crown,
  Loader2,
  RefreshCw,
  Sparkles,
  Star,
  Trophy,
  Users
} from "lucide-react";
import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAccount } from "wagmi";

import { Select, SelectItem } from "@/components/ui/select";
import { QueryError } from "@/components/QueryState";
import {
  formatDecimal,
  formatInteger,
  formatUpdatedAt,
  shortAddress
} from "@/lib/format";
import { environment } from "@/environment";
import { useOwnerLeaderboard } from "@/hooks/useOwnerLeaderboard";
import { usePageMetadata } from "@/hooks/usePageMetadata";
import {
  leaderboardCategory,
  leaderboardHref,
  leaderboardQuery,
  ownerLeaderboardEntry,
  type LeaderboardCategory
} from "@/lib/leaderboard";
import { cn } from "@/lib/utils";
import {
  fetchLeaderboard,
  fetchLeaderboardDefinitions,
  indexedCollectionCacheVersion,
  leaderboardMetrics,
  type LeaderboardEntry,
  type LeaderboardMetric
} from "@/lib/yunipalsIndexer";

const FALLBACK_LABELS: Record<LeaderboardMetric, string> = {
  "collector-score": "Collector score",
  "total-rarity": "Total rarity",
  "monster-count": "Monster count",
  "unique-types": "Unique types",
  "special-count": "Special count",
  "glitter-count": "Glitter count"
};

const METRIC_BLURBS: Record<LeaderboardMetric, string> = {
  "collector-score":
    "A balanced score for rarity, collection size, variety, specials, and glitter.",
  "total-rarity": "The combined rarity points of every active Yunipal held.",
  "monster-count":
    "Every active Yunipal held, including NFTs whose metadata is still unavailable.",
  "unique-types":
    "The number of different Yunipal types represented in a wallet.",
  "special-count": "Active Yunipals whose Special metadata trait is Yes.",
  "glitter-count": "Active Yunipals carrying a glitter trait."
};

function isLeaderboardMetric(value: string | null): value is LeaderboardMetric {
  return leaderboardMetrics.some((metric) => metric === value);
}

function scoreFor(metric: LeaderboardMetric, entry: LeaderboardEntry) {
  if (metric === "total-rarity") return formatDecimal(entry.score, 1);
  if (metric === "collector-score") return formatDecimal(entry.score, 0);
  return formatInteger(entry.score);
}

function supportingMetrics(
  metric: LeaderboardMetric,
  entry: LeaderboardEntry,
  category: LeaderboardCategory
) {
  if (category === "base" && metric === "collector-score") {
    return `${formatInteger(entry.monsterCount)} Base monsters · ${entry.uniqueTypes} Base types`;
  }
  if (metric === "collector-score") {
    return `${formatInteger(entry.monsterCount)} Yunipals · ${entry.uniqueTypes} types`;
  }
  if (metric === "total-rarity") {
    return `${formatInteger(entry.monsterCount)} Yunipals · ${entry.specialCount} special`;
  }
  if (metric === "monster-count") {
    return `${entry.uniqueTypes} types · ${entry.glitterCount} glitter`;
  }
  if (metric === "unique-types") {
    return `${formatInteger(entry.monsterCount)} Yunipals · ${formatDecimal(entry.totalRarity, 0)} rarity`;
  }
  if (metric === "special-count") {
    return `${entry.glitterCount} glitter · ${entry.uniqueTypes} types`;
  }
  return `${entry.specialCount} special · ${formatInteger(entry.monsterCount)} Yunipals`;
}

function RankBadge({ rank }: { rank: number }) {
  const podium = rank <= 3;
  const colors = [
    "text-amber-700 bg-amber-100",
    "text-slate-600 bg-slate-100",
    "text-orange-700 bg-orange-100"
  ];

  return (
    <span
      className={cn(
        "flex h-9 min-w-9 shrink-0 items-center justify-center gap-1 rounded-full px-2 text-sm font-black",
        podium ? colors[rank - 1] : "bg-line/55 text-muted"
      )}
      aria-label={`Rank ${rank}`}
    >
      {podium && <Trophy aria-hidden="true" size={15} />}
      {formatInteger(rank)}
    </span>
  );
}

function LeaderRow({
  entry,
  metric,
  category,
  isYou = false
}: {
  entry: LeaderboardEntry;
  metric: LeaderboardMetric;
  category: LeaderboardCategory;
  isYou?: boolean;
}) {
  return (
    <Link
      to={
        entry.walletNetwork === "solana"
          ? `/collector/solana/${entry.owner}`
          : `/collector/${entry.owner}?edition=${category === "base" ? "airdrop" : "og"}`
      }
      className={cn(
        "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-line px-4 py-4 transition last:border-0 hover:bg-lavender/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ethereum sm:px-6",
        isYou && "bg-lavender/25"
      )}
    >
      <RankBadge rank={entry.rank} />
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <p
            className="truncate text-sm font-extrabold text-ink"
            title={entry.owner}
          >
            {entry.ensName ?? shortAddress(entry.owner)}
          </p>
          {isYou && (
            <span className="shrink-0 rounded-full bg-grape/10 px-2 py-0.5 text-xs font-bold text-grape">
              You
            </span>
          )}
        </div>
        <p className="mt-1 truncate text-xs font-medium text-muted">
          {entry.ensName && (
            <span title={entry.owner}>{shortAddress(entry.owner)} · </span>
          )}
          {entry.walletNetwork === "solana" && "Solana · "}
          {supportingMetrics(metric, entry, category)}
        </p>
      </div>
      <div className="text-right">
        <p className="text-base font-black text-ink sm:text-lg">
          {scoreFor(metric, entry)}
        </p>
        <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wide text-muted">
          {category === "base" && metric === "collector-score"
            ? "Base Score"
            : FALLBACK_LABELS[metric]}
        </p>
      </div>
    </Link>
  );
}

export function LeaderboardPage() {
  const { address, isConnected } = useAccount();
  const wallet = isConnected ? address?.toLowerCase() : undefined;
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedMetric = searchParams.get("metric");
  const category = leaderboardCategory(searchParams);
  const metric: LeaderboardMetric = isLeaderboardMetric(requestedMetric)
    ? requestedMetric
    : "collector-score";
  const scope = leaderboardQuery(category);
  const queryClient = useQueryClient();

  usePageMetadata(
    category === "base"
      ? "Base Score Leaderboard — Yunipals"
      : "Collector Leaderboard — Yunipals",
    category === "base"
      ? "Rank OG monsters on Base by Base Score, rarity, collection size, types, specials and glitter."
      : "Compare Yunipals OG collectors by score, rarity, collection size, types, specials and glitter."
  );

  const definitionsQuery = useQuery({
    queryKey: [
      "leaderboard",
      indexedCollectionCacheVersion,
      "definitions",
      category
    ],
    queryFn: ({ signal }) => fetchLeaderboardDefinitions(scope, signal),
    refetchInterval: 60_000
  });
  const includesSolana =
    definitionsQuery.data?.chains?.includes("solana") ??
    environment.exomonEnabled;
  const boardQuery = useInfiniteQuery({
    queryKey: ["leaderboard", indexedCollectionCacheVersion, metric, category],
    queryFn: ({ pageParam, signal }) =>
      fetchLeaderboard(
        metric,
        { ...scope, limit: 50, cursor: pageParam || undefined },
        signal
      ),
    initialPageParam: "",
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    refetchInterval: 60_000
  });
  const personalQuery = useOwnerLeaderboard(wallet, category);

  const entries = useMemo(() => {
    const seen = new Set<string>();
    return (boardQuery.data?.pages.flatMap((page) => page.items) ?? []).filter(
      (entry) => {
        const key =
          entry.walletNetwork === "solana"
            ? entry.owner
            : entry.owner.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }
    );
  }, [boardQuery.data]);

  const listedPersonalEntry = wallet
    ? entries.find((entry) => entry.owner.toLowerCase() === wallet)
    : undefined;
  const personalEntry =
    !personalQuery.isError && personalQuery.data
      ? ownerLeaderboardEntry(personalQuery.data, metric)
      : undefined;
  const unranked = !personalQuery.isError && personalQuery.data === null;

  const snapshotTimestamps = new Set(
    boardQuery.data?.pages.map((page) => page.updatedAt).filter(Boolean) ?? []
  );
  const snapshotChanged = snapshotTimestamps.size > 1;
  const updatedAt =
    boardQuery.data?.pages[0]?.updatedAt ?? definitionsQuery.data?.updatedAt;
  const baseVersion =
    category === "base"
      ? definitionsQuery.data?.collectorScore.version
      : undefined;
  const isBaseV31 = baseVersion === "base-score-v3.1";
  const distinctVariants = isBaseV31 || baseVersion === "base-score-v3";
  const definitions = (
    definitionsQuery.data?.items ??
    leaderboardMetrics.map((slug) => ({ slug, label: FALLBACK_LABELS[slug] }))
  ).map((definition) => ({
    ...definition,
    label:
      category === "base" && definition.slug === "collector-score"
        ? "Base Score"
        : definition.label
  }));
  function selectMetric(value: string) {
    setSearchParams({ category, metric: value });
  }

  function refreshBoard() {
    void queryClient.resetQueries({
      queryKey: [
        "leaderboard",
        indexedCollectionCacheVersion,
        metric,
        category
      ],
      exact: true
    });
    void definitionsQuery.refetch();
    if (wallet) void personalQuery.refetch();
  }

  return (
    <main className="min-h-[70vh] bg-gradient-to-b from-lavender/30 via-white to-white">
      <section className="px-4 py-14 sm:py-20">
        <div className="mx-auto max-w-4xl">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-ethereum">
                {category === "base"
                  ? "OG Airdrop · Base collectors"
                  : "Yunipals OG collectors"}
              </p>
              <h1 className="display mt-3 text-4xl text-ink sm:text-7xl">
                Leaderboard
              </h1>
              <p className="mt-4 max-w-2xl text-base font-medium leading-relaxed text-ink/65">
                {category === "base" && metric === "collector-score"
                  ? distinctVariants
                    ? "Collect distinct variants, complete sets and earn bonuses for scarce Rainbow Fusions. Each new type adds 500 points."
                    : "Base Score rewards rarity and variety. Each new type adds 500 points."
                  : METRIC_BLURBS[metric]}{" "}
                Equal values share the same rank.
              </p>
              <p className="mt-2 text-sm text-muted">
                {category === "base"
                  ? "Only active OG Airdrop monsters on Base count. TCG cards and islands are excluded."
                  : includesSolana
                    ? "OG rankings combine Ethereum, Polygon, BNB Chain and Solana Exomon. Base monsters, TCG cards and islands are excluded. Each wallet is ranked separately."
                    : "OG rankings combine Ethereum, Polygon and BNB Chain. Base monsters, TCG cards and islands are excluded."}
              </p>
            </div>
            <button
              type="button"
              onClick={refreshBoard}
              disabled={boardQuery.isFetching || personalQuery.isFetching}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full border border-line bg-white px-4 py-2.5 text-sm font-bold text-ink shadow-sm transition hover:bg-line/30 disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ethereum"
            >
              <RefreshCw
                aria-hidden="true"
                size={15}
                className={cn(
                  (boardQuery.isFetching || personalQuery.isFetching) &&
                    "animate-spin"
                )}
              />
              Refresh
            </button>
          </div>

          <nav
            aria-label="Leaderboard category"
            className="mt-6 flex flex-wrap gap-2"
          >
            {(["og", "base"] as const).map((item) => (
              <Link
                key={item}
                to={leaderboardHref(item, metric)}
                aria-current={category === item ? "page" : undefined}
                className={cn(
                  "rounded-full border px-4 py-2 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ethereum focus-visible:ring-offset-2",
                  category === item
                    ? "border-ethereum bg-lavender/40 text-ink"
                    : "border-line bg-white text-ink hover:bg-sky/20"
                )}
              >
                {item === "base" ? "Yunipals Base" : "Yunipals OG"}
              </Link>
            ))}
          </nav>

          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-ethereum/10 bg-white/80 p-4 shadow-sm">
              <Users aria-hidden="true" className="text-ethereum" size={17} />
              <p className="mt-4 text-2xl font-black text-ink">
                {definitionsQuery.data
                  ? formatInteger(definitionsQuery.data.wallets)
                  : "—"}
              </p>
              <p className="mt-1 text-xs font-bold uppercase tracking-wide text-muted">
                Ranked wallets
              </p>
            </div>
            <div className="rounded-2xl border border-ethereum/10 bg-white/80 p-4 shadow-sm">
              <Crown aria-hidden="true" className="text-ethereum" size={17} />
              <p className="mt-4 text-base font-black text-ink sm:text-lg">
                {definitionsQuery.data?.collectorScore.version ?? "—"}
              </p>
              <p className="mt-1 text-xs font-bold uppercase tracking-wide text-muted">
                Score version
              </p>
            </div>
            <div className="col-span-2 rounded-2xl border border-ethereum/10 bg-white/80 p-4 shadow-sm sm:col-span-1">
              <Sparkles
                aria-hidden="true"
                className="text-ethereum"
                size={17}
              />
              <p className="mt-4 text-sm font-black text-ink">
                {formatUpdatedAt(updatedAt)}
              </p>
              <p className="mt-1 text-xs font-bold uppercase tracking-wide text-muted">
                Published rankings
              </p>
              <p className="mt-2 text-xs text-muted">
                Refresh checks for the latest published rankings.
              </p>
            </div>
          </div>

          <div className="mt-7">
            <label htmlFor="leaderboard-metric" className="sr-only">
              Leaderboard metric
            </label>
            <Select
              id="leaderboard-metric"
              value={metric}
              onValueChange={selectMetric}
              className="w-full rounded-full border border-line bg-white px-4 py-3 text-sm font-bold text-ink outline-none focus-visible:ring-2 focus-visible:ring-ethereum sm:hidden"
            >
              {definitions.map((definition) => (
                <SelectItem key={definition.slug} value={definition.slug}>
                  {definition.label}
                </SelectItem>
              ))}
            </Select>
            <div
              className="hidden flex-wrap gap-2 sm:flex"
              role="group"
              aria-label="Leaderboard metric"
            >
              {definitions.map((definition) => {
                const active = definition.slug === metric;
                return (
                  <button
                    key={definition.slug}
                    type="button"
                    onClick={() => selectMetric(definition.slug)}
                    aria-pressed={active}
                    className={`rounded-full border px-4 py-2 text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ethereum focus-visible:ring-offset-2 ${active ? "border-ethereum/40 bg-ethereum/10 text-ethereum" : "border-line bg-white text-ink hover:bg-line/35"}`}
                  >
                    {definition.label}
                  </button>
                );
              })}
            </div>
          </div>

          {metric === "collector-score" && definitionsQuery.data && (
            <div className="mt-5 rounded-2xl border border-ethereum/15 bg-ethereum/5 px-5 py-4">
              <div className="flex items-start gap-3">
                <Star
                  aria-hidden="true"
                  className="mt-0.5 shrink-0 text-ethereum"
                  size={17}
                />
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-ink">
                    {category === "base"
                      ? "How Base Score works"
                      : "How collector score works"}
                  </p>
                  {distinctVariants ? (
                    <>
                      <p className="mt-1 text-sm leading-relaxed text-ink/75">
                        Each distinct trait combination counts once. If you have
                        duplicates, only the copy with the highest capped rarity
                        counts toward Base Score. The other rankings still count
                        every monster.
                      </p>
                      <details className="mt-2 text-sm text-ink/75">
                        <summary className="cursor-pointer rounded font-bold text-ethereum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ethereum">
                          Set bonuses, Fusion bonus and formula
                        </summary>
                        <div className="mt-2 space-y-2 leading-relaxed">
                          <p>
                            Complete any of 39 sets to earn 25 points per
                            required slot. For example, an Unlimited species in
                            all six standard colors earns 150 points. Each
                            monster fills at most one slot.
                          </p>
                          {isBaseV31 ? (
                            <>
                              <p>
                                A completed set also adds 5% of the original
                                rarity of its distinct variants to your rarity
                                total. This boost applies only to that set.
                              </p>
                              <p>
                                Every distinct Rainbow Fusion gets 2× to 4×
                                weight on its original rarity. Scarcer
                                combinations earn more. The extra score from all
                                your Fusions is capped at 10,000 points per
                                wallet. Your NFTs keep their original rarity
                                points.
                              </p>
                              <p>
                                We count every active Base copy with the same
                                color and glitter finish (F), then those that
                                also share its species and horn (V). The weight
                                is 2 × (1 + √(10 / (max(10, F) × V))). A unique
                                combination in a group of nine gets 4×.
                              </p>
                              <p>
                                Let R be your rarity total after set boosts. For
                                each Fusion, multiply its original rarity by its
                                weight minus one. Add these amounts to get X.
                                The Fusion bonus is 25 × (√(R + X) − √R) before
                                the cap.
                              </p>
                            </>
                          ) : (
                            <p>
                              Only your highest Rainbow Fusion bonus counts, up
                              to 2,500 points. We count every active Base copy
                              with the same color and glitter finish (F), then
                              count those that also share its species and horn
                              (V). The bonus is 2,500 × √(10 / (max(10, F) ×
                              V)).
                            </p>
                          )}
                          <p className="break-words font-mono text-xs">
                            {definitionsQuery.data.collectorScore.formula}
                          </p>
                        </div>
                      </details>
                    </>
                  ) : (
                    <>
                      <p className="mt-1 break-words font-mono text-xs leading-relaxed text-ink/65">
                        {definitionsQuery.data.collectorScore.formula}
                      </p>
                      <p className="mt-2 text-xs font-medium text-muted">
                        {category === "base"
                          ? "We add up capped rarity points before taking the square root. Collection size, specials and glitters also use square roots, so each extra monster adds a smaller count bonus."
                          : "The indexer’s score is authoritative; the formula is shown for transparency."}
                      </p>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="mt-6 overflow-hidden rounded-[28px] border border-line bg-white shadow-card">
            <div className="flex items-center justify-between gap-3 border-b border-line bg-line/20 px-5 py-4">
              <div>
                <h2 className="text-sm font-extrabold text-ink">
                  {category === "base" && metric === "collector-score"
                    ? "Base Score"
                    : FALLBACK_LABELS[metric]}
                </h2>
                <p className="mt-0.5 text-xs font-medium text-muted">
                  {formatUpdatedAt(updatedAt)}
                </p>
              </div>
              <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-muted shadow-sm">
                {formatInteger(entries.length)} loaded
              </span>
            </div>

            {wallet && !listedPersonalEntry && (
              <div
                className="border-b border-line"
                aria-label="Your leaderboard position"
                role="region"
              >
                {personalEntry ? (
                  <>
                    <p className="bg-lavender/25 px-4 pt-3 text-xs font-bold text-muted sm:px-6">
                      Your position
                    </p>
                    <LeaderRow
                      entry={personalEntry}
                      metric={metric}
                      category={category}
                      isYou
                    />
                  </>
                ) : (
                  <div className="bg-lavender/25 px-4 py-4 text-sm sm:px-6">
                    <p
                      role="status"
                      className={cn(
                        "font-semibold text-ink",
                        personalQuery.isLoading && "motion-safe:animate-pulse"
                      )}
                    >
                      {personalQuery.isLoading
                        ? "Loading your rank…"
                        : unranked
                          ? category === "base"
                            ? "Base Score 0 · Unranked"
                            : "You’re not ranked yet"
                          : "Your rank is temporarily unavailable"}
                    </p>
                    {unranked && (
                      <p className="mt-1 text-xs text-muted">
                        {category === "base"
                          ? "No active Base OG monsters are indexed for this wallet yet."
                          : "Rankings update as active OG holdings are indexed."}
                      </p>
                    )}
                    {personalQuery.isError && !unranked && (
                      <button
                        type="button"
                        onClick={() => void personalQuery.refetch()}
                        disabled={personalQuery.isFetching}
                        className="mt-2 rounded-full font-bold text-grape disabled:opacity-50"
                      >
                        {personalQuery.isFetching
                          ? "Checking…"
                          : "Retry your rank"}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {boardQuery.isLoading ? (
              <div className="space-y-1 p-4" aria-hidden="true">
                {Array.from({ length: 10 }, (_, index) => (
                  <div
                    key={index}
                    className="h-16 animate-pulse rounded-xl bg-line/60"
                  />
                ))}
              </div>
            ) : boardQuery.isError && entries.length === 0 ? (
              <div className="p-5">
                <QueryError onRetry={() => void boardQuery.refetch()} />
              </div>
            ) : (
              entries.map((entry) => (
                <LeaderRow
                  key={entry.owner}
                  entry={entry}
                  metric={metric}
                  category={category}
                  isYou={entry.owner.toLowerCase() === wallet}
                />
              ))
            )}
          </div>

          {boardQuery.isFetchNextPageError && (
            <div className="mt-4">
              <QueryError
                message="The rankings may have refreshed. Reload the leaderboard to continue."
                onRetry={refreshBoard}
              />
            </div>
          )}
          {snapshotChanged && (
            <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm font-semibold text-amber-900">
              A new snapshot arrived while this page was open. Refresh the board
              before loading more ranks.
            </div>
          )}

          {boardQuery.hasNextPage && !snapshotChanged && (
            <div className="mt-7 text-center">
              <button
                type="button"
                onClick={() => void boardQuery.fetchNextPage()}
                disabled={boardQuery.isFetchingNextPage}
                className="inline-flex items-center gap-2 rounded-full bg-ink px-6 py-3 text-sm font-bold text-white shadow-cta transition hover:-translate-y-0.5 hover:opacity-90 disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-4"
              >
                {boardQuery.isFetchingNextPage && (
                  <Loader2
                    aria-hidden="true"
                    className="animate-spin"
                    size={16}
                  />
                )}
                {boardQuery.isFetchingNextPage ? "Loading…" : "Load 50 more"}
              </button>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
