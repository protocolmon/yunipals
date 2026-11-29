import { BoosterArtwork } from "@/pages/boosters/BoosterCollection";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAccount, useReadContract, useSwitchChain } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useQuery } from "@tanstack/react-query";
import { formatEther, isAddress } from "viem";
import { ArrowLeft } from "lucide-react";
import {
  adventureAbi,
  evolutionAbi
} from "@protopals/yunipals-market-core/evolutionAbi";
import { z } from "zod";
import {
  crewAdventureOdds,
  evolutionKind,
  singularityCompatible,
  cardFinishes,
  finishOdds,
  serumRarities,
  serumPresences,
  serumDefinition,
  sponsoredSerumLimit,
  sponsoredFusionLimit,
  fusionPresenceOdds
} from "@protopals/yunipals-market-core/serums";
import { environment } from "@/environment";
import { useEvolutionActions } from "@/hooks/useEvolutionActions";
import {
  fetchAdventureCard,
  evolutionRequest,
  presencePreviews
} from "@/lib/evolution";
import { DataTable } from "@/components/ui/table";
import { DialogSurface } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  AdventureWallet,
  AdventureCardTile,
  adventureButton
} from "./AdventureCards";
import { AdventureJourney } from "./AdventureJourney";
import { DailyCrewBuilder } from "./DailyCrewBuilder";
import { AdventureCrewRequirements } from "./AdventureCrewRequirements";
import { SerumArtwork, SerumCatalogue } from "./SerumArtwork";

export function AdventurePage() {
  const { tokenId } = useParams();
  const account = useAccount();
  const connect = useConnectModal();
  const switcher = useSwitchChain();
  const navigate = useNavigate();
  const actions = useEvolutionActions();
  const adventurePause = useReadContract({
    address: isAddress(environment.adventuresAddress)
      ? environment.adventuresAddress
      : undefined,
    abi: adventureAbi,
    functionName: "randomnessPaused",
    chainId: environment.portalChainId,
    query: { enabled: environment.evolutionEnabled, refetchInterval: 10000 }
  });
  const evolutionPause = useReadContract({
    address: isAddress(environment.evolutionAddress)
      ? environment.evolutionAddress
      : undefined,
    abi: evolutionAbi,
    functionName: "requestsPaused",
    chainId: environment.portalChainId,
    query: { enabled: environment.evolutionEnabled, refetchInterval: 10000 }
  });
  const [choosing, setChoosing] = useState(false);
  const [now, setNow] = useState(() => Date.now() / 1000);
  const dialog = useRef<HTMLDialogElement>(null);
  const validId = !!tokenId && /^[1-9][0-9]{0,77}$/.test(tokenId);
  const query = useQuery({
    queryKey: ["evolution", "card", tokenId],
    enabled: environment.evolutionEnabled && validId,
    queryFn: ({ signal }) => fetchAdventureCard(tokenId!, signal),
    refetchInterval: 5000,
    retry: 1
  });
  const card = query.data?.card;
  const sponsorship = useQuery({
    queryKey: ["evolution", "sponsorship"],
    enabled: environment.evolutionEnabled,
    queryFn: async ({ signal }) =>
      z
        .object({
          limit: z.literal(sponsoredSerumLimit),
          used: z.number().int().min(0).max(sponsoredSerumLimit),
          remaining: z.number().int().min(0).max(sponsoredSerumLimit)
        })
        .parse(await evolutionRequest("/sponsorship", signal)),
    refetchInterval: 10000,
    retry: 1
  });
  const fusionSponsorship = useQuery({
    queryKey: ["evolution", "sponsorship", "fusion"],
    enabled: environment.evolutionEnabled,
    queryFn: async ({ signal }) =>
      z
        .object({
          limit: z.literal(sponsoredFusionLimit),
          used: z.number().int().min(0).max(sponsoredFusionLimit),
          remaining: z.number().int().min(0).max(sponsoredFusionLimit)
        })
        .parse(await evolutionRequest("/sponsorship?kind=fusion", signal)),
    refetchInterval: 10000,
    retry: 1
  });
  useEffect(() => {
    setChoosing(false);
  }, [tokenId, account.address]);
  useEffect(() => {
    if (!card || card.nextAdventureAt <= Date.now() / 1000) return;
    const timer = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(timer);
  }, [card?.nextAdventureAt]);
  useEffect(() => {
    if (!actions.review) {
      dialog.current?.close();
      return;
    }
    const trigger = document.activeElement;
    dialog.current?.showModal();
    return () => {
      dialog.current?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, [actions.review]);
  const requestId =
    actions.pending && actions.pending.tokenId === tokenId
      ? actions.pending.requestId
      : (card?.pendingEvolution ?? undefined);
  const isAdventure =
    actions.pending &&
    actions.pending.tokenId === tokenId &&
    actions.pending.kind === "adventure";
  const job = useQuery({
    queryKey: ["evolution", "progress", isAdventure, requestId],
    enabled: !!requestId,
    queryFn: async ({ signal }) =>
      z
        .object({ value: z.record(z.unknown()).nullable() })
        .parse(
          await evolutionRequest(
            `/${isAdventure ? "adventures" : "jobs"}/${requestId}`,
            signal
          )
        ),
    refetchInterval: 4000,
    retry: 1
  });
  useEffect(() => {
    const value = job.data?.value;
    if (
      value?.status === "completed" &&
      typeof value.resultTokenId === "string" &&
      value.resultTokenId !== tokenId
    ) {
      actions.clearPending();
      navigate(`/adventures/cards/${value.resultTokenId}`);
    }
  }, [job.data, tokenId, navigate, actions.clearPending]);
  const owned = card?.owner.toLowerCase() === account.address?.toLowerCase();
  const cooldown = card ? Math.max(0, card.nextAdventureAt - now) : 0;
  const unavailable =
    !owned ||
    card?.graded ||
    !!card?.reservedBy ||
    !!card?.pendingGrade ||
    !!actions.phase;
  const odds = card ? crewAdventureOdds(card.effectiveSequence) : null;
  const serum = card?.unused ? serumDefinition(card.unused) : null;
  const progress = job.data?.value;
  const canWallet =
    account.address && account.chainId === environment.portalChainId;
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-7 flex items-center gap-3">
        <Link
          to="/collection?edition=tcg"
          aria-label="Back to TCG collection"
          title="Back to TCG collection"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-lavender/30 hover:text-grape focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-grape"
        >
          <ArrowLeft size={20} aria-hidden="true" />
        </Link>
        <Link to="/adventures" className="font-display text-xl font-bold">
          Adventures & alchemy
        </Link>
      </div>
      {!tokenId && (
        <>
          <section className="grid items-center gap-8 overflow-hidden rounded-3xl bg-lavender/20 p-6 md:grid-cols-2 md:p-10">
            <div>
              <p className="text-sm font-semibold uppercase tracking-widest">
                A new side of your Yunipal
              </p>
              <h1 className="mt-3 font-display text-4xl font-bold sm:text-5xl">
                Small bottle.
                <br />
                Extraordinary change.
              </h1>
              <p className="mt-5 max-w-md leading-relaxed">
                Build today’s three-monster crew. Choose the companion that
                returns with a serum and sacrifice the other two. Every
                transformation leaves its mark.
              </p>
              <p className="mt-4 text-sm">
                121 serums · 11 Presences · Singularity fusions
              </p>
              <p className="mt-3 text-sm font-semibold">
                We cover the AI fee for the first 1,000 serum applications.
                Network gas and any randomness fee still apply.
              </p>
              <a href="#daily-crew" className={cn(adventureButton, "mt-6")}>
                Build today’s crew
              </a>
            </div>
            <figure className="mx-auto max-w-xs rotate-3">
              <img
                src={presencePreviews[0]}
                width={640}
                height={960}
                alt="Approved concept: a black dragon in Holy Voidheart Avatar form"
                className="w-full rounded-3xl shadow-xl"
              />
              <figcaption className="mt-3 text-center text-xs">
                Concept preview · Holy Voidheart Avatar · not a live NFT
              </figcaption>
            </figure>
          </section>
          <DailyCrewBuilder
            busy={Boolean(actions.phase)}
            onReview={(survivor, crew) =>
              void actions.prepare("adventure", survivor, undefined, crew)
            }
          />
          <SerumCatalogue />
          <section className="mt-12">
            <h2 className="font-display text-2xl font-bold">
              Three collectible finishes
            </h2>
            <p className="mt-2 max-w-2xl text-muted">
              Your first serum reveals a finish that stays through later serums
              and grading. Every new fusion rolls its own finish, independent of
              serum rarity and Presence.
            </p>
            <div className="mt-5 grid grid-cols-3 gap-3 sm:gap-6">
              {finishOdds.map(({ finish, percent }) => (
                <figure key={finish}>
                  <img
                    src={`/images/evolution/finishes/${cardFinishes[finish].toLowerCase()}.webp`}
                    alt={`${cardFinishes[finish]} finish on a Holy dragon concept`}
                    width={600}
                    height={900}
                    loading="lazy"
                    className="w-full rounded-2xl"
                  />
                  <figcaption className="mt-2 text-center text-sm">
                    {cardFinishes[finish]} · {percent}%
                  </figcaption>
                </figure>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted">
              Approved finish concepts · not live NFTs. Golden uses the standard
              border width.
            </p>
          </section>
          <section className="mt-12">
            <h2 className="font-display text-2xl font-bold">
              A Presence of their own
            </h2>
            <p className="mt-2 max-w-2xl text-muted">
              Serums change the creature and its world. The latest dose sets its
              Presence; earlier physical effects stay. Holy appears in 1% of
              found serums.
            </p>
            <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {presencePreviews.map((src, i) => (
                <figure key={src}>
                  <img
                    src={src}
                    alt={`${serumPresences[i + 1]} dragon concept`}
                    width={640}
                    height={960}
                    loading="lazy"
                    className="rounded-2xl"
                  />
                  <figcaption className="mt-2 text-center text-sm">
                    {serumPresences[i + 1]}
                  </figcaption>
                </figure>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted">
              Approved style examples. Actual artwork combines your card and its
              history.
            </p>
          </section>
        </>
      )}
      {!environment.evolutionEnabled ? (
        <div className="mt-8 rounded-3xl border border-line p-6">
          <h2 className="font-display text-2xl font-bold">
            Preparing for the first adventure
          </h2>
          <p className="mt-2">
            Explore the approved styles above. Adventures, serums and fusion
            will open when the contracts and services are ready.
          </p>
        </div>
      ) : (
        <>
          {(adventurePause.data !== false || evolutionPause.data !== false) && (
            <p role="status" className="my-6 rounded-2xl bg-lavender/20 p-5">
              {adventurePause.data || evolutionPause.data
                ? "Adventures and alchemy are not fully open yet. You can explore the cards and serum styles while paused actions remain unavailable."
                : "Checking availability. Actions stay unavailable until the network confirms they are open."}
            </p>
          )}
          {validId && query.isPending && (
            <p role="status" className="py-12 animate-pulse">
              Finding your companion…
            </p>
          )}
          {query.isError && (
            <p role="alert" className="my-5 text-red-700">
              {query.error.message}{" "}
              <button
                className="underline"
                onClick={() => void query.refetch()}
              >
                Retry
              </button>
            </p>
          )}
          {card && (
            <div className="space-y-10">
              <section
                aria-label="Your Yunipal"
                className="grid items-center gap-8 rounded-3xl bg-lavender/20 p-5 sm:p-8 md:grid-cols-2"
              >
                <div className="mx-auto w-full max-w-sm">
                  <BoosterArtwork
                    uri={card.metadataURI}
                    label={`Current artwork of Yunipal #${card.tokenId}`}
                    interactive
                  />
                </div>
                <div>
                  <p className="text-sm text-muted">
                    {card.level
                      ? `${evolutionKind(card.level)} · ${card.sources.length} companions united`
                      : "Yunipals TCG"}
                  </p>
                  <h1 className="mt-2 font-display text-4xl font-bold">
                    Yunipal #{card.tokenId}
                  </h1>
                  <p className="mt-3 max-w-md text-muted">
                    {card.graded
                      ? "Their final look is captured. Explore the companions and transformations that made this Yunipal who they are."
                      : "Every adventure adds to their story. Discover a serum, find a fusion partner, or capture their look with a grade."}
                  </p>
                  <dl className="mt-6 grid grid-cols-3 gap-3 border-y border-grape/10 py-5 text-sm">
                    <div>
                      <dt className="text-xs text-muted">Presence</dt>
                      <dd className="mt-1 font-semibold">
                        {serumPresences[card.presence]}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Serums used</dt>
                      <dd className="mt-1 font-semibold">
                        {card.localDoses} of 11
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Finish</dt>
                      <dd className="mt-1 font-semibold">
                        {card.finish
                          ? cardFinishes[card.finish]
                          : "Yet to discover"}
                      </dd>
                    </div>
                  </dl>
                  <nav
                    aria-label="Explore this Yunipal"
                    className="mt-6 flex flex-wrap gap-2 text-sm font-semibold"
                  >
                    <a
                      href="#adventure"
                      className="rounded-full bg-white px-4 py-2 text-grape shadow-sm focus-visible:outline-grape"
                    >
                      Adventure ↓
                    </a>
                    <a
                      href="#alchemy"
                      className="rounded-full bg-white px-4 py-2 text-grape shadow-sm focus-visible:outline-grape"
                    >
                      Alchemy ↓
                    </a>
                    <a
                      href="#journey"
                      className="rounded-full bg-white px-4 py-2 text-grape shadow-sm focus-visible:outline-grape"
                    >
                      Their journey ↓
                    </a>
                  </nav>
                  {card.graded && (
                    <p className="mt-5 rounded-2xl bg-lavender/20 p-4">
                      This card has been graded. Its artwork is complete:
                      adventures, serums and fusion are closed.
                    </p>
                  )}
                  {card.reservedBy && (
                    <p
                      role="status"
                      className="mt-5 rounded-2xl bg-lavender/20 p-4"
                    >
                      {card.pendingAdventure
                        ? "Exploring — the result arrives when randomness settles. Crew members remain locked until settlement."
                        : "Transformation in progress. Your current artwork stays visible while generation completes; this card is reserved."}
                    </p>
                  )}
                </div>
              </section>
              <section
                id="adventure"
                className="grid scroll-mt-8 gap-6 rounded-3xl border border-line p-5 sm:p-8 lg:grid-cols-3"
              >
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-grape">
                    01 · Explore together
                  </p>
                  <h2 className="font-display text-xl font-bold">
                    Take an adventure
                  </h2>
                  <p className="mt-2 text-sm text-muted">
                    Three companions. One adventure. A guaranteed serum for your
                    chosen survivor.
                  </p>
                  <p className="mt-4 rounded-2xl bg-lavender/30 p-4 text-sm">
                    The other two monsters are permanently sacrificed. The new
                    serum replaces the survivor’s unused serum.
                  </p>
                </div>
                <div className="lg:col-span-2">
                  {cooldown > 0 && (
                    <p className="mt-2 text-sm">
                      Ready in {Math.floor(cooldown / 3600)}h{" "}
                      {Math.floor((cooldown % 3600) / 60)}m{" "}
                      {Math.floor(cooldown % 60)}s
                    </p>
                  )}
                  <AdventureCrewRequirements
                    card={card}
                    owned={owned}
                    open={
                      adventurePause.isError ||
                      adventurePause.data === undefined
                        ? undefined
                        : !adventurePause.data
                    }
                    busy={Boolean(actions.phase)}
                  />
                  {card.localDoses === 11 && (
                    <p className="mt-2 text-sm">
                      All 11 serums have been used on this card. You can still
                      explore, but cannot drink another serum.
                    </p>
                  )}
                  <details className="mt-4 text-sm">
                    <summary className="cursor-pointer font-semibold">
                      Tier {odds!.tier} · serum odds
                    </summary>
                    <p className="mt-2">
                      {card.level
                        ? "Average source sequence, rounded down"
                        : "Sequence"}
                      : {card.effectiveSequence}. Tier range: {odds!.min}–
                      {odds!.max}. Adventures do not raise your tier.
                    </p>
                    <DataTable
                      className="mt-3"
                      caption={`Tier ${odds!.tier} serum odds`}
                      headers={["Outcome", "Chance"]}
                      rows={["Nothing found", ...serumRarities].map(
                        (label, i) => ({
                          key: label,
                          label,
                          values: [
                            `${(odds!.weights[i] / 10000).toFixed(i === 6 ? 3 : 2)}%`
                          ]
                        })
                      )}
                    />
                  </details>
                </div>
              </section>
              <section id="alchemy" className="scroll-mt-8">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-grape">
                  02 · A little transformation
                </p>
                <h2 className="mb-5 font-display text-2xl font-bold">
                  What comes next?
                </h2>
                <div className="grid gap-5 md:grid-cols-2">
                  <div className="rounded-3xl border border-line p-5 sm:p-6">
                    <h3 className="font-display text-xl font-bold">
                      {serum?.name ?? "A discovery waiting to happen"}
                    </h3>
                    {serum ? (
                      <>
                        <div className="mt-3 flex items-center gap-4">
                          <SerumArtwork serumId={serum.id} />
                          <div className="min-w-0 text-sm">
                            <p className="font-semibold">{serum.rarity}</p>
                            <p className="mt-1">{serum.presence} Presence</p>
                            <p className="mt-1 text-muted">
                              Found by this companion
                            </p>
                          </div>
                        </div>
                        <p className="mt-2 text-sm">
                          Presence: {serumPresences[card.presence]} →{" "}
                          {serum.presence}. Physical effects stack, including
                          repeat doses. The background transforms too.{" "}
                          {card.finish === 0
                            ? "Your first dose also rolls a finish; the ETH randomness cost is quoted before signing."
                            : `Your ${cardFinishes[card.finish]} finish stays.`}
                        </p>
                        <button
                          className={cn(adventureButton, "mt-4")}
                          disabled={
                            unavailable ||
                            evolutionPause.data !== false ||
                            card.localDoses >= 11 ||
                            !canWallet
                          }
                          onClick={() =>
                            void actions.prepare("serum", card.tokenId)
                          }
                        >
                          {sponsorship.data && !sponsorship.isError
                            ? sponsorship.data.remaining > 0
                              ? "Drink serum · AI sponsored"
                              : "Drink serum · 0.10 USDC"
                            : "Drink serum · review fee"}
                        </button>
                        {sponsorship.data && !sponsorship.isError && (
                          <p className="mt-2 text-sm text-muted">
                            {sponsorship.data.remaining > 0
                              ? `${sponsorship.data.remaining} of 1,000 sponsored uses remain at the latest confirmed update. Your slot is reserved when consumption is accepted onchain. Gas and any randomness fee still apply.`
                              : "All 1,000 sponsored uses have been claimed. The standard AI fee applies."}
                          </p>
                        )}
                      </>
                    ) : (
                      <div className="mt-4 flex items-center gap-4 rounded-2xl bg-lavender/20 p-4">
                        <figure className="shrink-0 text-center">
                          <SerumArtwork serumId={1} className="h-24 w-24" />
                          <figcaption className="text-xs text-muted">
                            Serum preview
                          </figcaption>
                        </figure>
                        <p className="text-sm text-muted">
                          Your next adventure could change everything. Any serum
                          this Yunipal finds will wait here, ready to shape
                          their next look.
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="rounded-3xl border border-line p-5 sm:p-6">
                    <h3 className="font-display text-xl font-bold">
                      Better together
                    </h3>
                    <div className="mt-4 flex items-center gap-4">
                      <figure className="shrink-0 text-center">
                        <div className="flex -space-x-5">
                          <img
                            src="/images/adventure-crew/yuniturtle-blue.webp"
                            alt="Blue Yuniturtle fusion example"
                            width={80}
                            height={80}
                            loading="lazy"
                            className="h-20 w-20 rounded-full border-4 border-white object-cover"
                          />
                          <img
                            src="/images/adventure-crew/yunidonkey-red.webp"
                            alt="Red Yunidonkey fusion example"
                            width={80}
                            height={80}
                            loading="lazy"
                            className="h-20 w-20 rounded-full border-4 border-white object-cover"
                          />
                        </div>
                        <figcaption className="mt-1 text-xs text-muted">
                          Collection examples
                        </figcaption>
                      </figure>
                      <p className="text-sm text-muted">
                        Bring two companions’ traits and stories together in a
                        new Yunipal. Both cards are permanently consumed by the
                        fusion.
                      </p>
                    </div>
                    <details className="mt-4 text-sm">
                      <summary className="cursor-pointer font-semibold">
                        Which companions can fuse?
                      </summary>
                      <p className="mt-2 text-muted">
                        {card.level >= 2
                          ? "This card has reached the final fusion level."
                          : card.level === 1
                            ? "Choose a first fusion from a different original lineage."
                            : "Choose a neighbouring sequence from the same lineage, or a Singularity twin: same UTC mint date, pack type, species, color, horn, glitter and sequence. Both must be unfused and ungraded."}
                      </p>
                    </details>
                    <button
                      className={cn(adventureButton, "mt-4")}
                      disabled={
                        unavailable ||
                        evolutionPause.data !== false ||
                        card.level >= 2 ||
                        !canWallet
                      }
                      onClick={() => setChoosing(!choosing)}
                    >
                      Choose fusion partner
                    </button>
                    {fusionSponsorship.data && !fusionSponsorship.isError && (
                      <p className="mt-2 text-sm">
                        {fusionSponsorship.data.remaining > 0
                          ? `${fusionSponsorship.data.remaining} of 1,000 sponsored fusions remain. AI fee: 0 USDC; gas and randomness fees still apply. Your slot is reserved when the fusion is accepted onchain.`
                          : "All 1,000 sponsored fusions have been claimed. The standard 0.10 USDC AI fee applies."}
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-5 flex flex-col gap-5 overflow-hidden rounded-3xl border border-line sm:flex-row sm:items-center">
                  <img
                    src="/images/monster-actions/grading-v1.webp"
                    alt="Illustration of a Yunifairy approaching a rainbow portal"
                    width={768}
                    height={512}
                    loading="lazy"
                    className="aspect-[3/2] w-full object-cover sm:w-48"
                  />
                  <div className="px-5 pb-5 sm:py-5 sm:pl-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-grape">
                      {card.graded ? "A finished chapter" : "Love their look?"}
                    </p>
                    <h3 className="mt-1 font-display text-lg font-bold">
                      {card.graded
                        ? "Preserved with a grade"
                        : "Make it a keeper"}
                    </h3>
                    <p className="mt-2 text-sm text-muted">
                      {card.graded
                        ? "Revisit this Yunipal’s artwork and grading journey."
                        : "A completed grade preserves their final look and permanently ends adventures, serum use and fusion."}
                    </p>
                    <Link
                      to={
                        card.graded
                          ? `/grading/cards/${card.tokenId}`
                          : `/grading?card=${card.tokenId}`
                      }
                      className="mt-3 inline-block text-sm font-bold text-grape underline"
                    >
                      {card.graded
                        ? "View artwork & grading history"
                        : "Explore grading portals"}{" "}
                      →
                    </Link>
                  </div>
                </div>
              </section>
            </div>
          )}
          {choosing && card && account.address && (
            <section className="mt-10">
              <h2 className="mb-4 font-display text-2xl font-bold">
                A compatible companion
              </h2>
              <AdventureWallet
                owner={account.address}
                compatibleWith={card.tokenId}
                onSelect={(p) => {
                  setChoosing(false);
                  void actions.prepare("fusion", card.tokenId, p.tokenId);
                }}
              />
            </section>
          )}
          {card && <AdventureJourney card={card} />}
          {!tokenId && (
            <section id="your-cards" className="mt-12 scroll-mt-8">
              <h2 className="mb-4 font-display text-2xl font-bold">
                Your companions, together
              </h2>
              {account.address && <AdventureWallet owner={account.address} />}
            </section>
          )}
          {!account.address ? (
            <button
              className={cn(adventureButton, "mt-6")}
              onClick={() => connect.openConnectModal?.()}
            >
              Connect wallet
            </button>
          ) : account.chainId !== environment.portalChainId ? (
            <button
              className={cn(adventureButton, "mt-6")}
              onClick={() =>
                switcher.switchChain({ chainId: environment.portalChainId })
              }
            >
              Switch network
            </button>
          ) : null}
          {(actions.phase || actions.pending) && (
            <p role="status" className="mt-5 rounded-2xl bg-lavender/20 p-4">
              {actions.phase ??
                (progress?.settled
                  ? Number(progress.serumId)
                    ? "A serum was found! Your card is updating."
                    : "Nothing found this time. Your previous unused serum stays."
                  : progress?.status === "completed"
                    ? "Transformation complete."
                    : progress?.status === "randomness"
                      ? "Waiting for the finish and transformation randomness to settle…"
                      : actions.pending?.requestId
                        ? "Request accepted. Your card will update automatically."
                        : "Transaction sent. Waiting for confirmation…")}
            </p>
          )}
          {actions.error && (
            <p role="alert" className="mt-4 text-red-700">
              {actions.error}
            </p>
          )}
        </>
      )}
      <DialogSurface
        ref={dialog}
        size="lg"
        aria-labelledby="evolution-review-title"
        onCancel={() => actions.closeReview()}
      >
        {actions.review && (
          <>
            <h2
              id="evolution-review-title"
              className="font-display text-2xl font-bold"
            >
              {actions.review.quote.kind === "fusion"
                ? singularityCompatible(
                    actions.review.quote.cards[0],
                    actions.review.quote.cards[1]
                  )
                  ? "Create a Singularity"
                  : "Unite your Yunipals"
                : actions.review.quote.kind === "serum"
                  ? "A new transformation"
                  : "Ready to explore?"}
            </h2>
            <div className="mt-5 grid grid-cols-2 gap-4">
              {actions.review.quote.cards.map((c) => (
                <AdventureCardTile key={c.tokenId} card={c} />
              ))}
            </div>
            {actions.review.quote.kind === "adventure" && (
              <div className="mt-4 space-y-3">
                <p className="font-bold">
                  Yunipal #{actions.review.tokenId} returns with a guaranteed
                  serum.
                </p>
                <p>
                  Permanent sacrifices:{" "}
                  {actions.review.quote.cards
                    .filter((c) => c.tokenId !== actions.review!.tokenId)
                    .map((c) => `#${c.tokenId}`)
                    .join(" and ")}
                  . Their artwork, unused serums and ownership are lost. These
                  variants do not return to their pack’s draw pool.
                </p>
                {actions.review.quote.cards.some(
                  (c) =>
                    c.tokenId !== actions.review!.tokenId &&
                    c.level === 0 &&
                    c.sources.some((s) => s.isOriginal)
                ) && (
                  <p className="font-bold text-red-700">
                    An original will be sacrificed. All of its saved and future
                    daily mint rights end permanently.
                  </p>
                )}
                <p>
                  The crew locks when you depart. Both sacrifices and the serum
                  award settle together. Your survivor keeps its identity, birth
                  date and applied effects; its unused serum is replaced.
                </p>
                {actions.review.quote.cards.some(
                  (c) =>
                    c.tokenId === actions.review!.tokenId && c.localDoses >= 11
                ) && (
                  <p className="font-bold text-grape">
                    Your survivor has already used all 11 dose slots. It can
                    carry this serum but cannot drink another dose.
                  </p>
                )}
              </div>
            )}
            {actions.review.quote.kind === "fusion" && (
              <>
                {singularityCompatible(
                  actions.review.quote.cards[0],
                  actions.review.quote.cards[1]
                ) && (
                  <p className="mt-4 rounded-2xl bg-lavender/20 p-4">
                    Two dimensional counterparts become one Singularity. This is
                    a final fusion form: it can adventure, drink serums and
                    enter grading, but cannot fuse again. Matching mint date:{" "}
                    {new Date(
                      actions.review.quote.cards[0].sources[0].mintedAt! * 1000
                    )
                      .toISOString()
                      .slice(0, 10)}{" "}
                    (UTC).
                  </p>
                )}
                <p className="mt-4 text-sm">
                  Both inputs burn only after the new artwork is ready. Applied
                  effects stay; unused serums are discarded. The result gets 11
                  fresh dose slots and inherits the later adventure cooldown.
                </p>
                {actions.review.quote.cards.some(
                  (c) => c.level === 0 && c.sources.some((s) => s.isOriginal)
                ) && (
                  <p className="mt-3 font-semibold text-red-700">
                    An original is included. Its remaining daily claims end when
                    fusion completes.
                  </p>
                )}
                <DataTable
                  className="mt-3"
                  caption="Fusion Presence odds"
                  headers={["Presence", "Chance"]}
                  rows={fusionPresenceOdds(
                    actions.review.quote.cards[0].presence,
                    actions.review.quote.cards[1].presence
                  ).map(({ presence, percent }) => ({
                    key: String(presence),
                    label: serumPresences[presence],
                    values: [`${percent}%`]
                  }))}
                />
              </>
            )}
            {actions.review.quote.kind === "serum" && (
              <p className="mt-4">
                Presence changes from{" "}
                {serumPresences[actions.review.quote.cards[0].presence]} to{" "}
                {
                  serumPresences[
                    actions.review.quote.cards[0].unused!.presenceId
                  ]
                }
                . Earlier physical effects remain.
              </p>
            )}
            {actions.review.quote.kind !== "adventure" &&
              (actions.review.quote.kind === "fusion" ||
              actions.review.quote.cards[0].finish === 0 ? (
                <div className="mt-4">
                  <DataTable
                    caption="New finish odds"
                    headers={["New finish", "Chance"]}
                    rows={finishOdds.map(({ finish, percent }) => ({
                      key: String(finish),
                      label: cardFinishes[finish],
                      values: [`${percent}%`]
                    }))}
                  />
                  <p className="mt-3 text-sm">
                    This result stays through later serums and grading. Retrying
                    generation never rerolls it.
                  </p>
                </div>
              ) : (
                <p className="mt-4 text-sm">
                  Finish stays{" "}
                  {cardFinishes[actions.review.quote.cards[0].finish]}; no new
                  finish roll.
                </p>
              ))}
            <p className="mt-4 font-semibold">
              {actions.review.quote.fee === "0"
                ? actions.review.quote.kind !== "adventure"
                  ? "AI generation sponsored · 0 USDC"
                  : "No AI fee"
                : "AI generation: 0.10 USDC"}
            </p>
            {actions.review.quote.kind !== "adventure" &&
              actions.review.quote.fee === "0" && (
                <p className="mt-1 text-sm">
                  One of the first 1,000{" "}
                  {actions.review.quote.kind === "fusion"
                    ? "fusions"
                    : "serum applications"}
                  . If the allowance runs out before confirmation, this
                  transaction reverts instead of charging USDC. Gas can still be
                  spent.
                </p>
              )}
            <p className="mt-1 text-sm">
              Randomness: up to{" "}
              {formatEther(BigInt(actions.review.quote.value))} ETH. Network gas
              is separate; excess randomness payment is returned or credited.
            </p>
            {actions.review.quote.kind !== "adventure" && (
              <p className="mt-3 text-sm text-muted">
                Inputs stay reserved until generation succeeds. Processing
                retries automatically, without another player fee; there is no
                cancellation timer.
              </p>
            )}
            <div className="mt-6 flex gap-3">
              <button
                className={adventureButton}
                disabled={!!actions.phase}
                onClick={() => void actions.confirm()}
              >
                Confirm in wallet
              </button>
              <button
                className="rounded-full border border-line px-5 py-3"
                disabled={!!actions.phase}
                onClick={() => actions.closeReview()}
              >
                Back
              </button>
            </div>
            {actions.error && (
              <p role="alert" className="mt-4 text-red-700">
                {actions.error}
              </p>
            )}
          </>
        )}
      </DialogSurface>
    </main>
  );
}
