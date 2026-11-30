import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Gift, RefreshCw, X } from "lucide-react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { formatEther, type Address } from "viem";
import { adventureAbi } from "@protopals/yunipals-market-core/evolutionAbi";
import {
  crewEligibility,
  crewSlotMatches,
  isCrewNewborn,
  type CrewSelection
} from "@protopals/yunipals-market-core/serums";

import { environment } from "@/environment";
import { YunipalsLoader } from "@/components/YunipalsLoader";
import { Radio } from "@/components/ui/radio";
import {
  fetchAdventureCard,
  fetchDailyCrewDrawQuote,
  type AdventureCard
} from "@/lib/evolution";
import {
  crewCardUnavailable,
  dailyCrewLabels,
  dailyCrewImages,
  fetchCrewAvailability,
  fetchDailyCrew
} from "@/lib/dailyCrew";
import { cn } from "@/lib/utils";
import {
  AdventureCardTile,
  AdventureWallet,
  adventureButton
} from "./AdventureCards";

export function DailyCrewBuilder({
  onReview,
  busy
}: {
  onReview: (survivor: string, crew: CrewSelection) => void;
  busy: boolean;
}) {
  const { address, chainId } = useAccount();
  const [params] = useSearchParams();
  const initialId = params.get("crewCard");
  const validInitialId = !!initialId && /^[1-9][0-9]{0,77}$/.test(initialId);
  const [appliedInitialCard, setAppliedInitialCard] = useState<string>();
  const initialCard = useQuery({
    queryKey: ["evolution", "crew-initial-card", initialId, address],
    queryFn: ({ signal }) => fetchAdventureCard(initialId!, signal),
    enabled: validInitialId && !!address,
    retry: 1
  });
  const client = usePublicClient({ chainId: environment.portalChainId });
  const wallet = useWalletClient();
  const latestWallet = useRef({ address, chainId, wallet: wallet.data });
  latestWallet.current = { address, chainId, wallet: wallet.data };
  const [slot, setSlot] = useState(0);
  const slotButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const [selected, setSelected] = useState<(AdventureCard | null)[]>([
    null,
    null,
    null
  ]);
  const [selectionDay, setSelectionDay] = useState<number | null>(null);
  const [selectionOwner, setSelectionOwner] = useState<string | undefined>();
  const [survivor, setSurvivor] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const daily = useQuery({
    queryKey: ["evolution", "daily-crew"],
    queryFn: ({ signal }) => fetchDailyCrew(signal),
    refetchInterval: 15000
  });
  const rules = daily.data;
  const availability = useQuery({
    queryKey: [
      "evolution",
      "crew-availability",
      address?.toLowerCase(),
      rules?.day
    ],
    enabled: Boolean(address && rules?.enabled && rules.ready),
    queryFn: ({ signal }) => fetchCrewAvailability(address!, rules!, signal),
    refetchInterval: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false
  });
  const placingInitialCard = Boolean(
    validInitialId &&
      address &&
      appliedInitialCard !== `${initialId}:${address}` &&
      !initialCard.isError &&
      !daily.isError &&
      (!rules ||
        (rules.enabled &&
          rules.ready &&
          rules.day === Math.floor(Date.now() / 86400000)))
  );
  useEffect(() => {
    const key = `${initialId}:${address}`;
    if (
      !address ||
      !validInitialId ||
      !rules?.enabled ||
      !rules.ready ||
      rules.day !== Math.floor(Date.now() / 86400000) ||
      daily.isError ||
      initialCard.isFetching ||
      initialCard.isError ||
      !initialCard.data ||
      appliedInitialCard === key
    )
      return;
    setAppliedInitialCard(key);
    const card = initialCard.data.card;
    const unavailable =
      card.owner.toLowerCase() !== address.toLowerCase()
        ? "Connect the owning wallet to add this Yunipal to your crew."
        : crewCardUnavailable(
            card,
            Math.min(rules.timestamp, Math.floor(Date.now() / 1000))
          );
    if (unavailable) {
      setError(unavailable);
      return;
    }
    const next =
      rules.day === selectionDay && selectionOwner === address
        ? [...selected]
        : [null, null, null];
    if (next.some((member) => member?.tokenId === card.tokenId)) return;
    const matchingSlot = next.findIndex(
      (member, index) => !member && crewSlotMatches(card, index, rules)
    );
    if (matchingSlot === -1) {
      setError("This Yunipal does not match an empty slot in today's crew.");
      return;
    }
    next[matchingSlot] = card;
    setSelected(next);
    setSelectionDay(rules.day);
    setSelectionOwner(address);
    // The card chosen on the detail page should return, rather than be sacrificed.
    setSurvivor(card.tokenId);
    const emptySlot = next.findIndex((member) => !member);
    setSlot(emptySlot === -1 ? matchingSlot : emptySlot);
    setError(null);
  }, [
    address,
    appliedInitialCard,
    initialId,
    validInitialId,
    rules,
    daily.isError,
    initialCard.data,
    initialCard.isFetching,
    initialCard.isError,
    selected,
    selectionDay,
    selectionOwner
  ]);
  const crew =
    rules?.day === selectionDay && selectionOwner === address
      ? selected
      : [null, null, null];
  const connected = Boolean(address && chainId === environment.portalChainId);
  const price = useQuery({
    queryKey: ["evolution", "daily-crew-price", rules?.day],
    enabled: false,
    retry: false,
    queryFn: () => fetchDailyCrewDrawQuote(rules!.day)
  });
  const drawQuote =
    price.data && price.data.expiresAt > Math.floor(Date.now() / 1000)
      ? price.data
      : undefined;
  const labels = rules
    ? dailyCrewLabels(rules)
    : ["Today's color", "Diamond horn", "Today's species"];
  const cards = crew.filter((card): card is AdventureCard => card !== null);
  const requiresNewborn = Boolean(
    rules &&
      crew.every(
        (member, index) =>
          index === slot ||
          (member !== null && !isCrewNewborn(member, rules.day))
      )
  );
  const eligibility = rules
    ? crewEligibility(cards, rules)
    : "Loading today's requirements…";
  async function prepareDay() {
    if (
      !client ||
      !wallet.data ||
      !address ||
      !connected ||
      !rules ||
      !drawQuote ||
      preparing
    )
      return;
    setPreparing(true);
    setError(null);
    try {
      const transaction = {
        address: environment.adventuresAddress as Address,
        abi: adventureAbi,
        functionName: "prepareDailyCrew" as const,
        args: [BigInt(rules.day), BigInt(drawQuote.value)] as const,
        account: address,
        value: BigInt(drawQuote.value)
      };
      await client.simulateContract(transaction);
      const [activeChain, accounts] = await Promise.all([
        wallet.data.getChainId(),
        wallet.data.getAddresses()
      ]);
      if (
        latestWallet.current.address !== address ||
        latestWallet.current.wallet !== wallet.data ||
        latestWallet.current.chainId !== environment.portalChainId ||
        activeChain !== environment.portalChainId ||
        accounts[0]?.toLowerCase() !== address.toLowerCase()
      )
        throw new Error("Your wallet changed. Review the daily draw again.");
      const hash = await wallet.data.writeContract({
        ...transaction,
        chain: client.chain
      });
      const receipt = await client.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success")
        throw new Error(
          "The daily draw was not accepted. Refresh and try again."
        );
      await daily.refetch();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message.slice(0, 240)
          : "Could not prepare today's requirements."
      );
    } finally {
      setPreparing(false);
    }
  }
  function choose(card: AdventureCard) {
    if (!rules) return;
    setError(null);
    const unavailable = crewCardUnavailable(card, rules.timestamp);
    if (unavailable) {
      setError(unavailable);
      return;
    }
    if (!crewSlotMatches(card, slot, rules)) {
      setError(`This slot needs ${labels[slot]}.`);
      return;
    }
    if (requiresNewborn && !isCrewNewborn(card, rules.day)) {
      setError("Choose a companion born today (UTC) to complete your crew.");
      return;
    }
    if (
      crew.some((other, i) => i !== slot && other?.tokenId === card.tokenId)
    ) {
      setError("Each slot needs a different monster.");
      return;
    }
    const next = [...crew];
    next[slot] = card;
    setSelected(next);
    setSelectionDay(rules.day);
    setSelectionOwner(address);
    if (!next.some((member) => member?.tokenId === survivor))
      setSurvivor(card.tokenId);
  }
  function remove(index: number) {
    const next = [...crew];
    const removed = next[index];
    next[index] = null;
    setSelected(next);
    if (removed?.tokenId === survivor) setSurvivor("");
    setSlot(index);
    setError(null);
    slotButtons.current[index]?.focus();
  }
  return (
    <section
      id="daily-crew"
      className="mt-10 scroll-mt-8 rounded-3xl border border-line bg-lavender/10 p-5 sm:p-8"
    >
      <p className="text-sm font-bold uppercase tracking-widest text-grape">
        Today's expedition
      </p>
      <h2 className="mt-2 font-display text-3xl">
        Three depart. Your chosen companion returns.
      </h2>
      <p className="mt-3 max-w-2xl">
        Match one monster to each slot. At least one must have been born today
        (UTC). Choose who returns with a guaranteed serum; the other two are
        permanently sacrificed.
      </p>
      {placingInitialCard && (
        <YunipalsLoader
          label="Adding your Yunipal to today’s crew…"
          detail={`Finding a matching slot for Yunipal #${initialId}.`}
          className="mt-6 min-h-64 justify-center rounded-card bg-lavender/25 p-6 sm:p-8"
        />
      )}
      {validInitialId && initialCard.isError && (
        <p role="alert" className="mt-4">
          Could not load your selected Yunipal.{" "}
          <button
            className="underline"
            onClick={() => void initialCard.refetch()}
          >
            Retry
          </button>
        </p>
      )}
      {daily.isPending && !placingInitialCard && (
        <p role="status" className="mt-4 animate-pulse">
          Discovering today's expedition…
        </p>
      )}
      {daily.error && (
        <p role="alert" className="mt-4">
          {daily.error.message}{" "}
          <button className="underline" onClick={() => void daily.refetch()}>
            Retry
          </button>
        </p>
      )}
      {rules && !rules.enabled && (
        <p className="mt-4">Crew adventures are being prepared.</p>
      )}
      {rules?.enabled && !rules.ready && (
        <div className="mt-5">
          <p>
            {rules.requestId === "0"
              ? "Today's shared requirements have not been drawn yet. One draw prepares them for everyone."
              : "Today's requirements are awaiting randomness."}
          </p>
          {rules.requestId === "0" && (
            <button
              className={cn(adventureButton, "mt-3")}
              disabled={!connected || price.isFetching || preparing}
              onClick={() => void (drawQuote ? prepareDay() : price.refetch())}
            >
              {preparing
                ? "Preparing…"
                : price.isFetching
                  ? "Checking the draw fee…"
                  : drawQuote
                    ? `Reveal today's requirements · up to ${formatEther(BigInt(drawQuote.value))} ETH + gas`
                    : "Review daily draw"}
            </button>
          )}
          {price.error && (
            <p role="alert">
              Could not estimate the draw fee.{" "}
              <button
                className="underline"
                onClick={() => void price.refetch()}
              >
                Retry
              </button>
            </p>
          )}
        </div>
      )}
      {rules?.enabled && rules.ready && address && !placingInitialCard && (
        <>
          {availability.isPending && (
            <YunipalsLoader
              label="Checking which companions your crew needs…"
              detail="Looking for an eligible crew, including a companion born today (UTC)."
              className="mt-6 min-h-64 justify-center rounded-card bg-lavender/25 p-6 sm:p-8"
            />
          )}
          {availability.isError && (
            <p role="status" className="mt-5 text-sm text-muted">
              We couldn’t finish checking your collection. Please try again.{" "}
              <button
                className="underline"
                onClick={() => void availability.refetch()}
              >
                Retry crew check
              </button>
            </p>
          )}
          {!availability.isError &&
            availability.data &&
            !availability.data.canFormCrew && (
              <div
                className="mt-6 rounded-2xl border border-line bg-white p-5"
                role="status"
              >
                <h3 className="font-display text-xl">
                  {availability.data.needsNewborn
                    ? "A new companion for today’s adventure"
                    : "Your crew is missing a companion"}
                </h3>
                <p className="mt-2 text-sm text-muted">
                  Your available cards can’t fill today’s crew yet. Here’s what
                  you need:
                </p>
                <ul className="mt-4 flex flex-wrap gap-4">
                  {availability.data.missingSlots.map((index) => (
                    <li
                      key={index}
                      className="flex items-center gap-3 rounded-2xl bg-lavender/20 p-3"
                    >
                      <img
                        src={dailyCrewImages(rules)[index]}
                        alt=""
                        width={64}
                        height={64}
                        className="h-16 w-16 rounded-xl object-contain"
                      />
                      <span className="font-bold">{labels[index]}</span>
                    </li>
                  ))}
                  {availability.data.needsNewborn && (
                    <li className="flex items-center gap-3 rounded-2xl bg-lavender/20 p-3">
                      <Gift
                        size={28}
                        className="text-grape"
                        aria-hidden="true"
                      />
                      <span className="font-bold">
                        A matching companion born today (UTC)
                      </span>
                    </li>
                  )}
                </ul>
                {!availability.data.missingSlots.length &&
                  !availability.data.needsNewborn && (
                    <p className="mt-3 text-sm">
                      You need three different available companions, one for
                      each slot, including one born today (UTC). The same
                      companion can’t fill two slots.
                    </p>
                  )}
                <div className="mt-5 flex flex-col items-center gap-6 rounded-2xl bg-lavender/20 p-5 sm:flex-row sm:p-6">
                  <img
                    src="/images/boosters/yunipals-pack-v1.png"
                    alt="Yunipals booster pack featuring a blue Yunidragon"
                    width={1024}
                    height={1536}
                    className="h-48 w-32 shrink-0 rounded-xl object-contain"
                    decoding="async"
                  />
                  <div className="max-w-lg text-center sm:text-left">
                    <h4 className="font-display text-xl font-bold">
                      Meet your next crewmate
                    </h4>
                    <p className="mt-2 text-sm text-muted">
                      {availability.data.needsNewborn
                        ? "Your collection has no eligible companion born today (UTC) for today’s crew. Open a pack to discover a new Yunipal."
                        : "Open a pack to discover new companions for your crew."}{" "}
                      Pack contents are random, so a match isn’t guaranteed.
                    </p>
                    <div className="mt-4 flex items-center justify-center gap-3 sm:justify-start">
                      <Link to="/boosters" className={adventureButton}>
                        <Gift size={18} aria-hidden="true" />
                        Open packs
                      </Link>
                      <button
                        type="button"
                        aria-label="Refresh crew availability"
                        title="Refresh crew availability"
                        aria-busy={availability.isFetching}
                        disabled={availability.isFetching}
                        onClick={() => void availability.refetch()}
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-white text-grape transition-colors hover:bg-lavender/30 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-grape"
                      >
                        <RefreshCw
                          className={cn(
                            "h-5 w-5",
                            availability.isFetching &&
                              "animate-spin motion-reduce:animate-none"
                          )}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
        </>
      )}
      {rules?.enabled &&
        rules.ready &&
        !placingInitialCard &&
        (!address ||
          (!availability.isError && availability.data?.canFormCrew)) && (
          <>
            <p className="mt-3 text-sm text-muted">
              Requirements change at 00:00 UTC. Each participating monster has a
              24-hour cooldown.
            </p>
            <div className="mt-6 grid gap-4 sm:grid-cols-3">
              {crew.map((card, index) => (
                <div
                  key={index}
                  className="rounded-2xl border border-line bg-white p-3"
                >
                  <button
                    ref={(element) => {
                      slotButtons.current[index] = element;
                    }}
                    className={cn(
                      "mb-3 w-full rounded-full border px-3 py-2 text-sm font-bold focus-visible:ring-2 focus-visible:ring-grape",
                      slot === index && "border-grape bg-lavender/40"
                    )}
                    aria-pressed={slot === index}
                    onClick={() => setSlot(index)}
                  >
                    {labels[index]}
                  </button>
                  {card ? (
                    <>
                      <div className="relative">
                        <AdventureCardTile card={card} />
                        <button
                          type="button"
                          aria-label={`Remove Yunipal #${card.tokenId} from crew`}
                          title="Remove from crew"
                          disabled={busy}
                          onClick={() => remove(index)}
                          className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full border border-line bg-white text-muted shadow-sm transition-colors hover:bg-lavender hover:text-grape focus-visible:ring-2 focus-visible:ring-grape disabled:opacity-50"
                        >
                          <X size={18} aria-hidden="true" />
                        </button>
                      </div>
                      {isCrewNewborn(card, rules.day) && (
                        <p className="mt-2 text-sm font-bold text-grape">
                          Born today · crew requirement met
                        </p>
                      )}
                      <Radio
                        className="mt-3 flex"
                        name="crew-survivor"
                        checked={survivor === card.tokenId}
                        onChange={() => setSurvivor(card.tokenId)}
                      >
                        Returns with the serum
                      </Radio>
                    </>
                  ) : (
                    <div className="flex min-h-40 items-center justify-center rounded-2xl bg-lavender/20 p-5 text-center text-sm">
                      Select this slot, then choose a companion below.
                    </div>
                  )}
                </div>
              ))}
            </div>
            {cards.length === 3 && (
              <p className="mt-4 text-sm" aria-live="polite">
                {eligibility ??
                  (survivor
                    ? "Your crew meets today's requirements."
                    : "Choose which companion returns with the serum.")}
              </p>
            )}
            <button
              className={cn(adventureButton, "mt-3")}
              disabled={
                !connected ||
                busy ||
                eligibility !== null ||
                !cards.some((card) => card.tokenId === survivor)
              }
              onClick={() =>
                onReview(survivor, {
                  tokenIds: cards.map((card) => card.tokenId) as [
                    string,
                    string,
                    string
                  ],
                  day: rules.day
                })
              }
            >
              Review crew and sacrifices
            </button>
            {address && (
              <div className="mt-7">
                <h3 className="mb-3 font-display text-xl">
                  Choose your {labels[slot]}
                </h3>
                {requiresNewborn && (
                  <p className="mb-4 text-sm text-muted">
                    Showing companions born today (UTC) to complete your crew.
                  </p>
                )}
                <AdventureWallet
                  owner={address}
                  onSelect={choose}
                  filterCard={(card) =>
                    card.owner.toLowerCase() === address.toLowerCase() &&
                    !crewCardUnavailable(card, rules.timestamp) &&
                    crewSlotMatches(card, slot, rules) &&
                    (!requiresNewborn || isCrewNewborn(card, rules.day)) &&
                    !crew.some(
                      (member, index) =>
                        index !== slot && member?.tokenId === card.tokenId
                    )
                  }
                  emptyMessage={
                    requiresNewborn
                      ? "No matching companions born today (UTC) among your loaded cards. Open packs to discover new Yunipals."
                      : "No eligible companions for this slot among your loaded cards."
                  }
                  emptyAction={
                    <Link to="/boosters" className={adventureButton}>
                      <Gift size={18} aria-hidden="true" />
                      Open packs
                    </Link>
                  }
                />
              </div>
            )}
          </>
        )}
      {error && (
        <p role="alert" className="mt-4 text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
