import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useSwitchChain } from "wagmi";
import { Link, useSearchParams } from "react-router-dom";
import { Clock, RefreshCw, Sparkles, Wand2 } from "lucide-react";
import type { Address } from "viem";
import type { PortalSelectableCard } from "./PortalCardPicker";
import { fetchIndexedPortalCards } from "@/lib/indexedPortalCards";
import {
  portalColorNames,
  portalTypeNames,
  portalCountdown
} from "@protopals/yunipals-market-core/portals";
import { CardArtworkLoader } from "@/components/CardArtworkLoader";
import { ExpandableCardArtwork } from "@/components/ExpandableCardArtwork";
import { TransactionStatus } from "@/components/ui/transaction";
import {
  DialogHeader,
  DialogSurface,
  dialogButtonVariants
} from "@/components/ui/dialog";
import { Select, SelectItem } from "@/components/ui/select";
import { YunipalsLoader } from "@/components/YunipalsLoader";
import { environment } from "@/environment";
import { usePortals } from "@/hooks/usePortals";
import {
  fetchPortalStatus,
  portalImage,
  portalCardImage,
  portalPrice,
  portalSpellFee,
  portalRange,
  portalDeploymentMatches,
  type ActivePortalStatus
} from "@/lib/portals";
import { cn } from "@/lib/utils";
import { loadPreferredPortalCard } from "@/lib/portalCardPicker";
import { packGridTraits } from "@/lib/boosterCollectionGrid";
import { BoosterArtwork } from "@/pages/boosters/BoosterCollection";
import { boosterButtonClass } from "@/pages/boosters/BoosterActionButton";
import { PortalCompetitions } from "./PortalCompetitions";
import { PortalHero, PortalStory } from "./PortalArtwork";
import { PortalCardPicker } from "./PortalCardPicker";
import { PortalSchedule } from "./PortalSchedule";
import { PortalRequirements, PortalMatchBadge } from "./PortalRequirements";
import {
  usePortalCardCounts,
  portalCountSummary
} from "@/hooks/usePortalCardCounts";
import { PortalSpellPayment } from "./PortalSpellPayment";
import { PortalGradingGuide } from "./PortalGradingGuide";

// Decorative option thumbnail: selecting stays a single listbox action. The
// selected portal and revealed-portal cards retain their separate enlarge controls.
function PortalOptionThumbnail({ image }: { image: string }) {
  const [loaded, setLoaded] = useState<string>();
  const [failed, setFailed] = useState<string>();
  return (
    <span
      aria-hidden="true"
      className="relative block aspect-[2/3] w-12 shrink-0 self-start overflow-hidden rounded-lg bg-lavender/30 sm:w-14"
    >
      {loaded !== image && failed !== image && (
        <CardArtworkLoader label="portal" className="absolute inset-0 p-1" />
      )}
      {failed === image ? (
        <span className="absolute inset-0 flex items-center justify-center p-1 text-center text-xs text-muted">
          No image
        </span>
      ) : (
        <img
          src={image}
          alt=""
          width={1024}
          height={1536}
          loading="lazy"
          decoding="async"
          className={cn(
            "block aspect-[2/3] w-full object-contain",
            loaded !== image && "opacity-0"
          )}
          onLoad={() => setLoaded(image)}
          onError={() => setFailed(image)}
        />
      )}
    </span>
  );
}

export function PortalPage() {
  const [search, setSearch] = useSearchParams();
  const selectedRound = /^[1-9][0-9]{0,19}$/.test(search.get("round") ?? "")
    ? search.get("round")!
    : undefined;
  const random = !selectedRound;
  const currentQuery = useQuery({
    queryKey: ["portals", "active"],
    queryFn: ({ signal }) => fetchPortalStatus(signal),
    refetchInterval: 3000
  });
  const selectedQuery = useQuery({
    queryKey: ["portals", "active", selectedRound],
    queryFn: ({ signal }) => fetchPortalStatus(signal, selectedRound),
    enabled: Boolean(selectedRound),
    refetchInterval: 3000
  });
  const query = selectedRound ? selectedQuery : currentQuery;
  const status = query.data?.enabled ? query.data : null;
  const currentStatus = currentQuery.data?.enabled ? currentQuery.data : null;
  const actions = usePortals(status, random);
  const counts = usePortalCardCounts(currentStatus, actions.address);
  const { openConnectModal } = useConnectModal();
  const switcher = useSwitchChain();
  const preferredTokenId = /^[1-9][0-9]{0,77}$/.test(search.get("card") ?? "")
    ? search.get("card")!
    : undefined;
  const [selection, setSelection] = useState<{
    card: PortalSelectableCard;
    context: string;
  } | null>(null);
  const [pickerContext, setPickerContext] = useState<string | null>(null);
  const selectionContext = JSON.stringify([
    actions.address?.toLowerCase(),
    currentStatus?.deployment.chainId,
    currentStatus?.deployment.cards,
    currentStatus?.deployment.grading
  ]);
  const preferredCard = useQuery({
    queryKey: ["portals", "preferred-card", selectionContext, preferredTokenId],
    enabled: Boolean(
      preferredTokenId &&
        currentStatus &&
        actions.address &&
        actions.client &&
        selection?.context !== selectionContext &&
        !actions.submitted
    ),
    queryFn: async () => {
      if (!currentStatus || !portalDeploymentMatches(currentStatus))
        throw new Error("The portal configuration changed. Please refresh.");
      return loadPreferredPortalCard(
        actions.client!,
        {
          cards: currentStatus.deployment.cards as Address,
          grading: currentStatus.deployment.grading as Address,
          owner: actions.address!
        },
        preferredTokenId!
      );
    },
    retry: 1
  });
  const selectedCard: PortalSelectableCard | null =
    selection?.context === selectionContext
      ? selection.card
      : actions.submitted
        ? null
        : (preferredCard.data ?? null);
  const tokenId = selectedCard?.tokenId ?? "";
  const portalChoices = [
    ...(currentStatus?.portal && currentStatus.open
      ? [{ id: currentStatus.round.id, portal: currentStatus.portal }]
      : []),
    ...(currentStatus?.revealedAdmissions
      ? (currentStatus.rotation.upcoming?.filter(
          (item) =>
            !item.portal.retired &&
            Number(item.endsAt) > currentStatus.now &&
            item.id !== currentStatus.round.id
        ) ?? [])
      : [])
  ];
  const matches = useQuery({
    queryKey: [
      "portals",
      "card-matches",
      selectionContext,
      tokenId,
      portalChoices.map((item) => [item.id, item.portal.id])
    ],
    enabled: Boolean(
      tokenId && actions.address && actions.client && currentStatus
    ),
    queryFn: async ({ signal }) => {
      const pages = await Promise.all(
        Array.from({ length: Math.ceil(portalChoices.length / 11) }, (_, i) =>
          fetchIndexedPortalCards(
            {
              owner: actions.address!,
              deployment: currentStatus!.deployment,
              purpose: "match",
              tokenId,
              portalIds: portalChoices
                .slice(i * 11, (i + 1) * 11)
                .map((item) => item.portal.id),
              signal
            },
            actions.client!
          )
        )
      );
      const matching = new Set(
        pages.flatMap((page) => page.items[0]?.matchingPortals ?? [])
      );
      return portalChoices
        .filter((item) => matching.has(item.portal.id))
        .map((item) => item.id);
    },
    staleTime: 15000,
    retry: 1
  });
  const selectedMatches =
    !selectedCard || random || Boolean(matches.data?.includes(selectedRound!));

  useEffect(() => {
    setSelection(null);
    setPickerContext(null);
  }, [actions.submitted, selectionContext]);
  const [spell, setSpell] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    setElapsed(0);
    const timer = setInterval(() => setElapsed((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [query.dataUpdatedAt]);
  useEffect(() => {
    if (actions.review && !dialog.current?.open) dialog.current?.showModal();
    if (!actions.review) dialog.current?.close();
  }, [actions.review]);
  const left = status
    ? Number(status.round.endsAt) - (status.now + elapsed)
    : 0;
  const portalOpen = Boolean(status?.open && left > 0);
  const accepting =
    (random
      ? Boolean(status && !status.paused && BigInt(status.supply.live) > 0n)
      : portalOpen) &&
    !status?.indexing &&
    (!status?.competition || status.competition.accepting);
  const { review } = actions;
  const reviewFee = review ? portalSpellFee(review.quote) : 0n;
  const shortfall = review ? reviewFee - review.balance : 0n;
  const payingEth = review?.payment === "eth";
  const expired = Boolean(
    review?.eth && (!status || status.now + elapsed >= review.eth.deadline)
  );
  const refreshReview = () => {
    if (review)
      void actions.prepare(review.quote.tokenId, review.spell, review.payment);
  };
  const wrongChain =
    actions.address &&
    actions.chainId !==
      (status?.deployment.chainId ?? environment.portalChainId);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!actions.address) openConnectModal?.();
    else if (wrongChain)
      switcher.switchChain({
        chainId: status?.deployment.chainId ?? environment.portalChainId
      });
    else if (!selectedCard) setPickerContext(selectionContext);
    else if (selectedMatches) void actions.prepare(tokenId, spell);
  }
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      {status?.competition || environment.portalGrading ? (
        <PortalCompetitions />
      ) : (
        <PortalHero />
      )}
      <div className="mb-6 flex flex-wrap items-center gap-5 text-sm font-semibold">
        {actions.isConnected && (
          <Link className="underline" to="/grading/mine">
            My portals · balances &amp; claims
          </Link>
        )}
        {status && (
          <span>
            {status.supply.live} live portals · {status.supply.burned} burned
          </span>
        )}
      </div>
      <div id="portal-cast" className="scroll-mt-24" />
      {query.isPending ? (
        <YunipalsLoader
          label="Finding the active portal…"
          detail="Loading the current grading challenge and card requirements."
          className="min-h-64 justify-center rounded-card bg-lavender/25 p-6 sm:p-8"
        />
      ) : query.error ? (
        <p
          role="alert"
          className="rounded-card border border-line p-6 text-muted"
        >
          {query.error.message}{" "}
          <button
            className="font-bold underline"
            onClick={() => void query.refetch()}
          >
            Try again
          </button>
        </p>
      ) : !status ? (
        <div className="rounded-card bg-hero-lav p-8">
          <h2 className="font-display text-2xl">Grading is being prepared</h2>
          <p className="mt-3 text-muted">
            Portals will open for grading soon. Each one brings a transformation
            theme and its own card entry requirements.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {random ? (
            <section className="rounded-card border border-lavender bg-hero-lav p-6 sm:p-8">
              <ExpandableCardArtwork
                image="/images/portals/rainbow-portal-card-v3.webp"
                label="Random portal artwork preview"
                className="mx-auto w-48 max-w-full"
              />
              <h2 className="mt-6 font-display text-2xl">
                Your spell, a surprise portal
              </h2>
              <p className="mt-3 text-muted">
                Choose your card and write the transformation you imagine. Leave
                the portal on random and we’ll prepare one when you review your
                spell.
              </p>
              <p className="mt-3 text-sm text-muted">
                Want a PORTAL MATCH badge and a special fused holo border?
                Choose a revealed portal whose requirements your card meets.
              </p>
            </section>
          ) : (
            <section
              aria-labelledby="active-portal-title"
              className="overflow-hidden rounded-card border border-lavender bg-hero-lav p-6 sm:p-8"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span
                  className={cn(
                    "rounded-full px-3 py-1 text-sm font-bold",
                    portalOpen ? "bg-mint text-ink" : "bg-white text-muted"
                  )}
                >
                  {status.indexing
                    ? "Updating portal data"
                    : portalOpen
                      ? "Portal open"
                      : "Portal closed"}
                </span>
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <Clock size={17} aria-hidden="true" />
                  {portalOpen
                    ? `${portalCountdown(Number(status.round.endsAt), status.now + elapsed)} left`
                    : status.supply.live === "0"
                      ? "No live portals"
                      : left > 0
                        ? `Next window in ${portalCountdown(Number(status.round.endsAt), status.now + elapsed)}`
                        : "Waiting for the next window"}
                </span>
              </div>
              {status.indexing && (
                <YunipalsLoader
                  label="Updating portal data…"
                  detail="The portal is confirmed onchain. Its data is being indexed before new spells can be reviewed. Its scheduled closing time stays the same."
                  className="mt-4 rounded-2xl bg-white/70 p-4 text-sm"
                />
              )}
              {status.statusReason === "retired" && (
                <p className="mt-4 font-semibold">
                  This portal was redeemed. Entry is closed.
                  {left > 0 &&
                    " The next window cannot open before this slot ends."}
                </p>
              )}
              {status.statusReason === "empty" && (
                <p className="mt-4 font-semibold">
                  {status.supply.minted === "0"
                    ? "Portals are waiting to be minted."
                    : "No portals available. All minted portals have been redeemed."}
                </p>
              )}
              {status.supply.live === "1" && (
                <p className="mt-4 text-sm text-muted">
                  One portal remains. It may be selected again for the next
                  window.
                </p>
              )}
              {status.portal ? (
                <>
                  <ExpandableCardArtwork
                    key={status.portal.id}
                    className="mx-auto mt-6 w-48 max-w-full"
                    image={portalCardImage(status.portal)}
                    effect={
                      status.portal.kindId === "1"
                        ? "rainbow-portal"
                        : undefined
                    }
                    label={`${status.portal.name} #${status.portal.id}`}
                  />
                  <h2
                    id="active-portal-title"
                    className="mt-6 font-display text-2xl"
                  >
                    {status.portal.name} #{status.portal.id}
                  </h2>
                  <PortalFilters status={status} />
                  {status.portal.effect && (
                    <div className="mt-5 rounded-2xl bg-white/70 p-4 text-sm">
                      <p className="font-bold">What this portal adds</p>
                      <p className="mt-2 leading-relaxed text-muted">
                        {status.portal.effect.instruction}
                      </p>
                    </div>
                  )}
                  <PortalGradingGuide portal={status.portal} />
                </>
              ) : (
                <div className="my-8 flex flex-col items-center gap-5 sm:flex-row">
                  <img
                    src="/images/portals/rainbow-portal-card-v3.webp"
                    width={1024}
                    height={1536}
                    alt="Rainbow Portal card preview"
                    className="w-28 -rotate-3 rounded-xl shadow-card sm:w-36"
                    loading="lazy"
                  />
                  <div>
                    <p className="text-xs font-bold uppercase tracking-widest text-grape">
                      A glimpse of the magic
                    </p>
                    <h2
                      id="active-portal-title"
                      className="mt-3 font-display text-2xl"
                    >
                      The first portal is waiting to open
                    </h2>
                    <p className="mt-3 text-sm leading-relaxed text-muted">
                      Meet the Rainbow Portal. A new world of color for your
                      Yunipal, while keeping a little of its original hue.
                    </p>
                    <p className="mt-3 text-xs text-muted">
                      Artwork preview · entry opens with an active portal.
                    </p>
                  </div>
                </div>
              )}
              <div className="mt-6 border-t border-lavender pt-5">
                <p className="text-sm text-muted">
                  {status.dailySchedule
                    ? "Today’s portal accepts matching cards until 00:00 UTC. Tomorrow’s preview opens at midnight. The keeper prepares daily draws automatically; you can also help prepare a missing draw."
                    : status.revealedAdmissions
                      ? "Choose any revealed portal and submit now. Each closes at its listed time. Refill available spaces to reveal more portals."
                      : status.rotation.queueCapacity === 11
                        ? "Reveal up to 11 upcoming portals with one wallet confirmation. Each window opens automatically at its scheduled time. Anyone can refill available spaces; if nobody refills, the schedule eventually runs out."
                        : status.rotation.automatic
                          ? "Request the next random portal with one wallet confirmation. Chainlink opens it automatically when the current window ends, or as soon as the result arrives if it has already ended."
                          : "Anyone can help prepare the next random portal."}{" "}
                  The request uses ETH; your wallet shows the amount before you
                  confirm.
                </p>
                {status.rotation.scheduled && !status.revealedAdmissions && (
                  <p role="status" className="mt-3 text-sm font-semibold">
                    Portal #{status.rotation.scheduled.portalId} opens
                    automatically in{" "}
                    {portalCountdown(
                      Number(status.rotation.scheduled.startsAt),
                      status.now + elapsed
                    )}
                    . No further wallet confirmation is needed.
                  </p>
                )}
                <button
                  type="button"
                  className={cn(boosterButtonClass, "mt-4")}
                  disabled={
                    actions.busy ||
                    (!status.rotationIndexed && status.rotation.canActivate) ||
                    (!status.rotation.canActivate &&
                      !status.rotation.canRequest) ||
                    (status.rotation.requestId !== "0" &&
                      !status.rotation.canActivate)
                  }
                  onClick={() => {
                    if (!actions.address) openConnectModal?.();
                    else if (wrongChain)
                      switcher.switchChain({
                        chainId: status.deployment.chainId
                      });
                    else void actions.rotate();
                  }}
                >
                  <RefreshCw size={16} aria-hidden="true" />
                  {status.rotation.canActivate
                    ? status.rotation.automatic
                      ? "Recover portal schedule"
                      : "Open the next portal"
                    : status.rotation.requestId !== "0"
                      ? "Waiting for Chainlink…"
                      : status.dailySchedule
                        ? status.rotation.refillCount === 0
                          ? "Daily portals prepared"
                          : "Prepare daily portal"
                        : status.rotation.queueCapacity === 11
                          ? status.rotation.refillCount === 0
                            ? "Schedule full"
                            : "Refill upcoming portals"
                          : status.rotation.scheduled
                            ? "Next portal scheduled"
                            : status.rotation.automatic
                              ? "Request the next portal"
                              : "Prepare the next portal"}
                </button>
              </div>
            </section>
          )}
          <section
            aria-labelledby="cast-spell-title"
            className="order-first rounded-card border border-line bg-white p-6 shadow-card sm:p-8 lg:order-last"
          >
            <Wand2 className="text-grape" aria-hidden="true" />
            <h2 id="cast-spell-title" className="mt-3 font-display text-2xl">
              Your card, your spell
            </h2>
            {status.competition?.theme && (
              <div className="mt-4 rounded-2xl bg-lavender/15 p-4 text-sm">
                <p className="font-bold text-grape">
                  This challenge · {status.competition.theme.title}
                </p>
                <p className="mt-2 leading-relaxed text-muted">
                  {status.competition.theme.brief}
                </p>
              </div>
            )}
            <form className="mt-6 space-y-5" onSubmit={submit}>
              <div>
                <p className="mb-3 text-sm text-muted">
                  Completing grading permanently ends adventures, serum use and
                  fusion for this card. Its defining physical features and
                  Presence remain.
                </p>
                <p className="text-sm font-bold">Your card</p>
                {preferredTokenId &&
                  actions.address &&
                  !selectedCard &&
                  !actions.submitted &&
                  (preferredCard.isFetching ? (
                    <YunipalsLoader label="Checking your gift card…" />
                  ) : preferredCard.isError ? (
                    <div className="mt-3 flex items-center gap-3">
                      <p role="alert" className="text-sm text-muted">
                        {preferredCard.error.message}
                      </p>
                      <button
                        type="button"
                        aria-label="Recheck gift card"
                        title="Recheck gift card"
                        className="rounded-full border border-line p-2 text-grape focus-visible:outline-grape"
                        onClick={() => void preferredCard.refetch()}
                      >
                        <RefreshCw size={18} aria-hidden="true" />
                      </button>
                    </div>
                  ) : null)}
                {selectedCard && (
                  <div className="mt-3 flex items-center gap-4 rounded-2xl bg-lavender/15 p-3">
                    <div className="w-20 shrink-0">
                      <BoosterArtwork
                        uri={selectedCard.metadataUri}
                        card={selectedCard.base}
                        label={`Selected card #${selectedCard.tokenId}`}
                        display="thumbnail"
                      />
                    </div>
                    <div>
                      <p className="font-bold">
                        {selectedCard.name} #{selectedCard.tokenId}
                      </p>
                      <p className="mt-1 text-sm text-muted">
                        {!random && selectedCard.portalWitness
                          ? `Source #${selectedCard.portalWitness} satisfies this portal’s gates`
                          : random
                            ? "Ready for a random portal"
                            : "Selected for this portal"}
                      </p>
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  aria-haspopup="dialog"
                  disabled={actions.busy || (!random && !status.portal)}
                  className={cn(
                    dialogButtonVariants({ variant: "secondary" }),
                    "mt-3 w-full"
                  )}
                  onClick={() =>
                    actions.address
                      ? setPickerContext(selectionContext)
                      : openConnectModal?.()
                  }
                >
                  {!actions.address
                    ? "Connect wallet to choose a card"
                    : selectedCard
                      ? "Change card"
                      : "Choose a card"}
                </button>
                <p className="mt-2 text-sm text-muted">
                  {random
                    ? "Choose any available, ungraded card you own."
                    : "The picker shows only your ungraded cards that meet this portal’s requirements."}
                </p>
              </div>
              <div>
                <label
                  className="block text-sm font-bold"
                  htmlFor="portal-spell"
                >
                  Your spell
                </label>
                <textarea
                  id="portal-spell"
                  required
                  maxLength={6000}
                  rows={5}
                  value={spell}
                  onChange={(event) => setSpell(event.target.value)}
                  disabled={actions.busy}
                  className="mt-2 w-full resize-y rounded-2xl border border-line px-4 py-3 focus-visible:outline-grape"
                  placeholder="Describe the transformation you imagine…"
                />
                <p className="mt-2 text-sm text-muted">
                  Simple ideas can score highly. Copying another player's
                  distinctive spell can reduce Creativity.
                </p>
              </div>
              <div>
                <label
                  htmlFor="spell-portal"
                  className="block text-sm font-bold"
                >
                  Portal{" "}
                  <span className="font-normal text-muted">(optional)</span>
                </label>
                <Select
                  id="spell-portal"
                  value={selectedRound ?? "random"}
                  disabled={actions.busy}
                  onValueChange={(value) => {
                    setPickerContext(null);
                    const next = new URLSearchParams(search);
                    next.delete("randomCard");
                    if (value !== "random") next.set("round", value);
                    else next.delete("round");
                    setSearch(next, {
                      replace: true,
                      preventScrollReset: true
                    });
                  }}
                  variant="field"
                  className="mt-2 w-full [&>span:first-child]:w-full [&>span:first-child]:whitespace-normal [&>span:first-child]:text-left"
                >
                  <SelectItem value="random">
                    Random portal · no matching required
                  </SelectItem>
                  {portalChoices.map((item) => {
                    const summary = portalCountSummary(
                      counts,
                      item.portal.id,
                      actions.address,
                      currentStatus?.deployment.chainId
                    );
                    const selectedMatchesPortal = matches.data?.includes(
                      item.id
                    );
                    const selectedLabel = matches.isError
                      ? "Match check unavailable"
                      : !matches.data
                        ? "Checking selected card…"
                        : selectedMatchesPortal
                          ? "Selected card · PORTAL MATCH"
                          : "Selected card does not match";
                    return (
                      <SelectItem
                        key={item.id}
                        value={item.id}
                        textValue={`${item.portal.name} #${item.portal.id}`}
                        disabled={Boolean(
                          selectedCard && !selectedMatchesPortal
                        )}
                        className="min-w-0"
                      >
                        <span className="flex min-w-0 items-start gap-3">
                          <PortalOptionThumbnail
                            image={portalCardImage(item.portal)}
                          />
                          <span className="block min-w-0 flex-1">
                            <span className="block">
                              {item.portal.name} #{item.portal.id}
                            </span>
                            <span className="mt-1 flex flex-wrap gap-1">
                              <PortalMatchBadge {...summary} />
                              {selectedCard && (
                                <PortalMatchBadge
                                  label={selectedLabel}
                                  positive={Boolean(selectedMatchesPortal)}
                                />
                              )}
                            </span>
                            <PortalRequirements
                              gates={item.portal.gates}
                              compact
                            />
                          </span>
                        </span>
                      </SelectItem>
                    );
                  })}
                  {selectedRound &&
                    !portalChoices.some(
                      (item) => item.id === selectedRound
                    ) && (
                      <SelectItem value={selectedRound}>
                        Selected window · check availability
                      </SelectItem>
                    )}
                </Select>
                <p className="mt-2 text-sm text-muted">
                  {random
                    ? "Random uses Chainlink. Review starts a small ETH randomness payment, then shows your portal and exact USDC grading fee before you cast. An existing draw is reused for up to 24 hours."
                    : "Matching this portal earns a PORTAL MATCH badge and fused holo border. The picker shows only cards that qualify."}
                </p>
              </div>
              {!random && status.portal && (
                <dl className="space-y-2 rounded-2xl bg-lavender/15 p-4 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt>Image creation + grading</dt>
                    <dd>{portalPrice(status.portal.payment.aiFee)} USDC</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt>Accumulates on portal #{status.portal.id}</dt>
                    <dd>{portalPrice(status.portal.payment.portalFee)} USDC</dd>
                  </div>
                  {status.competition && (
                    <div className="flex justify-between gap-3">
                      <dt>
                        {status.competition.batchSize}-entry competition pool
                      </dt>
                      <dd>{portalPrice(status.competition.fee)} USDC</dd>
                    </div>
                  )}
                  <div className="flex justify-between gap-3 border-t border-line pt-2 font-bold">
                    <dt>Total per spell</dt>
                    <dd>{portalPrice(portalSpellFee(status))} USDC</dd>
                  </div>
                </dl>
              )}
              {selectedCard && !random && !selectedMatches && (
                <p role="status" className="text-sm text-grape">
                  {matches.isPending
                    ? "Checking this card’s portal matches…"
                    : matches.isError
                      ? "Could not check portal matches. Choose random or try choosing your card again."
                      : "This card does not match the selected portal. Choose random, another matching portal, or a different card."}
                </p>
              )}
              <button
                type={actions.address ? "submit" : "button"}
                onClick={
                  !actions.address ? () => openConnectModal?.() : undefined
                }
                className={cn(boosterButtonClass, "w-full")}
                disabled={
                  actions.busy ||
                  !selectedMatches ||
                  (!accepting && Boolean(actions.address))
                }
              >
                {!actions.address
                  ? "Connect wallet"
                  : wrongChain
                    ? "Switch network"
                    : accepting
                      ? "Review your spell"
                      : status?.competition && !status.competition.accepting
                        ? "Waiting for the next challenge"
                        : "Wait for an open portal"}
                <Sparkles size={17} aria-hidden="true" />
              </button>
            </form>
            <p className="mt-5 text-sm text-muted">
              Each card can be graded once. After your spell is accepted,
              processing continues even if the portal window closes.
            </p>
            {actions.phase !== "idle" && (
              <YunipalsLoader
                label={actions.phase}
                className="mt-4 rounded-2xl bg-lavender/15 p-4 text-sm"
              />
            )}
            {actions.error && (
              <p role="alert" className="mt-4 break-words text-sm text-grape">
                {actions.error}
              </p>
            )}
            {actions.submitted && (
              <div role="status" className="mt-5 rounded-2xl bg-mint/40 p-4">
                <p className="font-bold">Your spell was accepted</p>
                <p className="mt-1 text-sm">
                  Card #{actions.submitted.tokenId} is being transformed.
                </p>
                <Link
                  className="mt-2 inline-block text-sm font-bold underline"
                  to={`/grading/cards/${actions.submitted.tokenId}`}
                >
                  Follow its artwork and grades
                </Link>
              </div>
            )}
          </section>
        </div>
      )}
      {pickerContext === selectionContext &&
        status &&
        (random || status.portal) &&
        actions.address &&
        actions.client && (
          <PortalCardPicker
            purpose={random ? "random" : "match"}
            key={selectionContext}
            status={status}
            owner={actions.address}
            client={actions.client}
            preferredTokenId={preferredTokenId}
            onClose={() => setPickerContext(null)}
            onSelect={(card) => {
              setSelection({ card, context: selectionContext });
              setPickerContext(null);
            }}
          />
        )}
      {currentStatus && (
        <details className="mt-8">
          <summary className="cursor-pointer rounded-full border border-line bg-white px-5 py-3 font-bold focus-visible:outline-grape">
            Explore matching portals and requirements
          </summary>
          <PortalSchedule
            status={currentStatus}
            selectedRound={selectedRound}
            owner={actions.address}
            now={currentStatus.now + elapsed}
          />
        </details>
      )}
      <PortalStory />
      <DialogSurface
        ref={dialog}
        aria-labelledby="portal-review-title"
        onCancel={(event) => {
          event.preventDefault();
          actions.dismiss();
        }}
        size="lg"
      >
        <DialogHeader
          id="portal-review-title"
          eyebrow="Grading"
          title="Review your spell"
          busy={actions.busy}
          onClose={actions.dismiss}
        />
        {review && (
          <>
            <p className="mt-3 font-bold">
              {review.quote.portal?.name} #{review.quote.round.portalId}
              {" · "}Closes{" "}
              {new Date(
                Number(review.quote.round.endsAt) * 1000
              ).toLocaleString()}
            </p>
            <p className="mt-2 text-sm text-muted">
              {review.quote.round.id === "0"
                ? "Random portal · no PORTAL MATCH bonus"
                : "Matching portal · PORTAL MATCH badge and fused holo border"}
            </p>
            <div className="mt-4 flex items-start gap-4">
              <ExpandableCardArtwork
                image={portalImage(review.quote.input.uri)}
                className="w-16 shrink-0 rounded-xl sm:w-20"
                label={`Card #${review.quote.tokenId} before the spell`}
              />
              <div className="min-w-0 text-sm">
                <p className="whitespace-pre-wrap break-words">
                  {review.spell}
                </p>
                {review.quote.portal?.effect && (
                  <details className="mt-2 text-muted">
                    <summary className="cursor-pointer font-semibold text-grape">
                      Portal effect · {review.quote.portal.effect.name}
                    </summary>
                    <p className="mt-2">
                      {review.quote.portal.effect.instruction}
                    </p>
                  </details>
                )}
              </div>
            </div>
            <div className="mt-4 flex justify-between border-t border-line pt-4 font-bold">
              <span>Grading total</span>
              <span>{portalPrice(reviewFee)} USDC</span>
            </div>
            {review.quote.competition && (
              <details className="mt-1 text-xs text-muted">
                <summary className="cursor-pointer">
                  Includes {portalPrice(review.quote.competition.fee)} USDC for
                  challenge #{review.quote.competition.nextBatch} ·{" "}
                  {review.quote.competition.theme.title}
                </summary>
                <p className="mt-2">
                  Your entry is tied to this theme. If the challenge fills
                  first, review a new quote. Prizes go to this wallet even if
                  you sell the card. Grading starts independently of the
                  competition.
                </p>
              </details>
            )}
            <PortalSpellPayment
              payment={review.payment}
              eth={review.eth}
              balance={review.balance}
              shortfall={shortfall}
              network={actions.client?.chain?.name ?? "the portal network"}
              expired={expired}
              busy={actions.busy}
              onSelect={actions.selectPayment}
              onRefresh={refreshReview}
            />
            <p className="mt-3 text-xs text-muted">
              Each card can be graded once. The edit and grade are final.
              Accepted spells have no automatic refund or expiry.
            </p>
          </>
        )}
        {actions.busy && (
          <TransactionStatus
            title="Grading"
            status={actions.phase}
            tone="pending"
            href={
              actions.approvalHash &&
              actions.client?.chain?.blockExplorers?.default
                ? `${actions.client.chain.blockExplorers.default.url}/tx/${actions.approvalHash}`
                : undefined
            }
            className="mt-4"
          />
        )}
        {actions.error && (
          <p role="alert" className="mt-4 text-sm text-grape">
            {actions.error}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            className={cn(dialogButtonVariants(), "grow")}
            disabled={actions.busy}
            onClick={() => {
              if (payingEth ? expired : shortfall > 0n) refreshReview();
              else void actions.confirm();
            }}
          >
            {payingEth
              ? expired
                ? "Refresh ETH quote"
                : "Pay with ETH and cast spell"
              : shortfall > 0n
                ? "Check balance again"
                : "Pay and cast spell"}
          </button>
          <button
            className="rounded-full border border-line px-4 py-3 text-sm font-bold"
            disabled={actions.busy}
            onClick={actions.dismiss}
          >
            Close
          </button>
        </div>
      </DialogSurface>
    </main>
  );
}

function PortalFilters({ status }: { status: ActivePortalStatus }) {
  const gates = status.portal?.gates;
  if (!gates) return null;
  return (
    <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
      {[
        ["Color", portalColorNames[gates.colorGate]],
        ["Type", portalTypeNames[gates.typeGate]],
        [
          "Cards",
          gates.originalOnly
            ? "Original cards only"
            : `Sequence ${portalRange(gates.sequenceStart, gates.sequenceLength)}`
        ],
        ["Glitter", gates.glitterGate ? "Required" : "Any finish"],
        ["Horn", gates.diamondGate ? "Diamond required" : "Any horn"]
      ].map(([label, value]) => (
        <div key={label} className="rounded-2xl bg-white/75 p-3">
          <dt className="text-muted">{label}</dt>
          <dd className="mt-1 font-bold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
