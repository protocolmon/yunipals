import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { BookOpen } from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useAccount } from "wagmi";
import { parseArenaComic } from "@protopals/yunipals-market-core/arenaComic";
import { ComicReader } from "@/components/ComicReader";
import { BackButton, FRAME, SHELL } from "@/components/detail/layout";
import { QueryError, TokenGridSkeleton } from "@/components/QueryState";
import { TokenArtwork } from "@/components/TokenArtwork";
import { dialogButtonVariants } from "@/components/ui/dialog";
import { useArenaDeployment, useArenaRequest } from "@/lib/arenaDeployment";
import { shortAddress } from "@/lib/format";
import { ArenaBattleReview } from "./live/ArenaBattleReview";
import { arenaArtifactPath, type ArenaMediaStatus } from "@/lib/arenaMedia";
import { ArenaConnectPrompt } from "./live/ArenaConnectPrompt";
import { ArenaPageHeader } from "./live/ArenaPageHeader";

type Media = ArenaMediaStatus;
export function ArenaComic({ id }: { id: string }) {
  const request = useArenaRequest(),
    deployment = useArenaDeployment();
  const media = useQuery({
    queryKey: ["arena-live", deployment.scope, "media", id],
    queryFn: () => request<Media>(`/tournaments/${id}/media`),
    enabled: !!deployment.apiUrl && /^[1-9][0-9]*$/.test(id),
    refetchInterval: (query) =>
      query.state.data?.payoutsReleased ? false : 5000
  });
  const manifestPath = arenaArtifactPath(id, "comic.json", media.data);
  const comic = useQuery({
    queryKey: [
      "arena-live",
      deployment.scope,
      "comic",
      id,
      media.data?.incarnation,
      media.data?.publication
    ],
    queryFn: async () => parseArenaComic(await request(manifestPath!)),
    enabled: !!manifestPath
  });
  if (!/^[1-9][0-9]*$/.test(id))
    return (
      <QueryError message="This comic link is invalid. Choose a comic from the collection." />
    );
  if (!deployment.apiUrl)
    return (
      <p
        role="status"
        className="rounded-card border border-line bg-panel-base p-6"
      >
        Arena Comics is being prepared for launch. Published comics will be free
        for everyone to read.
      </p>
    );
  if (media.isError || comic.isError)
    return (
      <QueryError
        message="The comic could not be loaded."
        onRetry={() => {
          void media.refetch();
          if (manifestPath) void comic.refetch();
        }}
      />
    );
  if (!comic.data)
    return (
      <div className="rounded-card border border-line bg-panel-base p-6">
        <p role="status">
          {media.data?.state === "needs-attention"
            ? "The comic needs a technical fix. The battle result is saved; rewards remain held until publication."
            : "The battle is becoming a comic. All four pages will appear here when ready."}
        </p>
        <div className="mt-5">
          <TokenGridSkeleton count={4} />
        </div>
      </div>
    );
  return (
    <div className="space-y-5">
      <ComicReader comic={comic.data} />
      <ArenaBattleReview id={id} media={media.data} />
      <p role="status" className="text-sm text-muted">
        {media.data?.payoutsReleased
          ? "Comic awarded to the champion. Everyone can read it."
          : "Comic ready. Waiting for indexed confirmation of the NFT award and rewards."}
      </p>
      <Link className="font-semibold text-grape underline" to="/arena/rewards">
        Rewards in My Arena
      </Link>
    </div>
  );
}

/** A comic's own page, in the same design as an OG Yunipal's. */
export function ArenaComicPage() {
  const { id = "" } = useParams();
  return (
    <main className={SHELL}>
      <article className={FRAME}>
        <BackButton fallback="/arena/comics" />
        <header className="mb-6 mt-5 max-w-2xl">
          <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[.14em] text-grape">
            <BookOpen aria-hidden="true" size={14} />
            Arena Comics
          </p>
          <h1 className="mt-2 font-display text-[32px] leading-none sm:text-[40px]">
            {/^[1-9][0-9]*$/.test(id) ? `Arena #${id}` : "Read the battle"}
          </h1>
          <p className="mt-3 text-base leading-[1.65] text-ink/80">
            Two semifinals, one final, and a champion’s story. Free for everyone
            to read.
          </p>
        </header>
        <ArenaComic key={id} id={id} />
      </article>
    </main>
  );
}

type ComicItem = {
  tokenId: string;
  owner: string;
  champion: string;
  collection: string;
  incarnation: string;
};
type ComicPage = { items: ComicItem[]; nextCursor: string | null };
/*
 * Every published comic, or with `mine` the comics in your own wallet under
 * My Arena. The public page still honours an old `?owner=` link, with a way
 * back to every comic.
 */
export function ArenaComicsCollection({ mine = false }: { mine?: boolean }) {
  const request = useArenaRequest(),
    deployment = useArenaDeployment();
  const { address } = useAccount();
  const [params] = useSearchParams();
  const owner = mine
    ? address?.toLowerCase()
    : params.get("owner")?.toLowerCase();
  const query = useInfiniteQuery({
    queryKey: ["arena-live", deployment.scope, "comics", owner],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      request<ComicPage>(
        `/comics?${new URLSearchParams({ ...(owner ? { owner } : {}), ...(pageParam ? { cursor: pageParam } : {}) })}`
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: !!deployment.apiUrl && (!mine || !!owner),
    refetchInterval: 15000
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  if (mine && (!deployment.apiUrl || !address))
    return (
      <main className="mx-auto max-w-6xl px-5 pb-20 pt-8 sm:pt-10">
        <ArenaPageHeader
          title="My comics"
          description="The comic NFTs in your wallet. Each battle's champion receives its comic."
          mine="comics"
        />
        {!deployment.apiUrl ? (
          <p role="status" className="rounded-card border border-line p-6">
            This Arena is being prepared.
          </p>
        ) : (
          <ArenaConnectPrompt description="Connect your wallet to see the comics your champions have won." />
        )}
      </main>
    );
  return (
    <main className="mx-auto max-w-6xl px-5 pb-20 pt-8 sm:pt-10">
      {mine ? (
        <ArenaPageHeader
          title="My comics"
          description="The comic NFTs in your wallet. Each battle's champion receives its comic."
          mine="comics"
        />
      ) : (
        <ArenaPageHeader
          title="Arena Comics"
          description="Every tournament becomes a four-page story. Collect the champion’s edition, or read any comic for free."
        />
      )}
      {!mine && owner && (
        <p
          role="status"
          className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card border border-line bg-white px-4 py-3 text-sm text-muted"
        >
          Showing the comics of {shortAddress(owner)}.
          <Link
            to={`${deployment.basePath}/comics`}
            className="rounded font-bold text-grape underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-grape"
          >
            Show all comics
          </Link>
        </p>
      )}
      {query.isError ? (
        <QueryError onRetry={() => void query.refetch()} />
      ) : query.isPending && deployment.apiUrl ? (
        <TokenGridSkeleton count={4} />
      ) : !items.length ? (
        <div className="grid overflow-hidden rounded-card border border-line bg-panel-base sm:grid-cols-2">
          <img
            src="/images/yunipals-base-banner.webp"
            width={1920}
            height={823}
            alt="Yunipals ready for their next adventure"
            className="h-full w-full object-cover"
          />
          <div className="p-8">
            <h2 className="font-display text-2xl">
              The next story starts in the arena
            </h2>
            <p className="mt-3 text-muted">
              {mine
                ? "Your wallet has no comic NFTs yet. Win a battle to receive its comic."
                : owner
                  ? "This wallet has no comic NFTs yet."
                  : "Published comics will appear here after their NFT awards are indexed."}
            </p>
            <Link
              className="mt-5 inline-block font-bold text-grape underline"
              to={deployment.basePath}
            >
              Choose your fighter
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {items.map((item) => (
            <article
              key={`${item.collection}:${item.tokenId}`}
              className="overflow-hidden rounded-card border border-line bg-white shadow-card"
            >
              <Link to={`/arena/comics/${item.tokenId}`}>
                <div className="aspect-[2/3]">
                  <TokenArtwork
                    src={`${deployment.apiUrl}/tournaments/${item.tokenId}/artifacts/COVER.webp?incarnation=${item.incarnation}`}
                    alt={`Yunipals Arena comic ${item.tokenId} cover`}
                    className="object-contain"
                  />
                </div>
                <div className="p-4">
                  <h2 className="font-bold">Arena #{item.tokenId}</h2>
                  <p className="mt-1 text-sm text-muted">
                    4 pages · Read comic
                  </p>
                </div>
              </Link>
            </article>
          ))}
        </div>
      )}
      {query.hasNextPage && (
        <button
          className={dialogButtonVariants({
            variant: "secondary",
            className: "mt-6"
          })}
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          More comics
        </button>
      )}
    </main>
  );
}
