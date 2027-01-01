import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Clock3,
  Layers3,
  PlayCircle,
  Sparkles
} from "lucide-react";
import { Link } from "react-router-dom";
import { type Hex } from "viem";
import { useAccount } from "wagmi";
import {
  boosterAddresses,
  boosterQueryKey,
  fetchBoosterTypes,
  visibleBoosterTypes
} from "@/lib/boosters";
import { formatInteger } from "@/lib/format";
import { environment } from "@/environment";
import { BoosterPurchaseOptions } from "./BoosterPurchaseOptions";
import { BoosterPackOpening } from "./BoosterPackOpening";
import { BoosterTransactions } from "./BoosterTransactions";
import { NightforgePreview } from "./NightforgePreview";
import { ExpandablePackArtwork } from "./ExpandablePackArtwork";

export function BoosterPackSection() {
  const { address } = useAccount();
  const [preview, setPreview] = useState<number | null>(null);
  const [opening, setOpening] = useState<{ wallet: string; hash: Hex } | null>(
    null
  );
  const onSubmitted = (hash: Hex, replacedHash?: Hex) => {
    if (!address) return;
    setOpening((previous) =>
      replacedHash
        ? previous?.hash === replacedHash
          ? { wallet: address, hash }
          : previous
        : { wallet: address, hash }
    );
  };
  const deployment = boosterAddresses();
  const freshPending =
    environment.boosterLaunchId === "base-ypal-v1" && !deployment;
  const query = useQuery({
    queryKey: [...boosterQueryKey, "types"],
    queryFn: ({ signal }) => fetchBoosterTypes(signal),
    enabled: deployment !== null,
    refetchInterval: 15_000
  });
  const packs =
    visibleBoosterTypes(query.data?.items ?? [], address).filter(
      (pack) =>
        !pack.salesPaused &&
        pack.registry.toLowerCase() === deployment?.registry &&
        pack.engine.toLowerCase() === deployment.engine
    ) ?? [];
  return (
    <section
      id="booster-packs"
      className="scroll-mt-24 border-b border-line bg-gradient-to-br from-lavender/30 via-white to-mint/20 px-4 py-12 sm:py-16"
    >
      <div className="mx-auto max-w-7xl">
        <div className="mb-9 max-w-3xl">
          <div>
            <p className="mb-3 text-sm font-bold uppercase tracking-widest text-grape">
              Collect on Base
            </p>
            <h1 className="font-display text-3xl text-ink sm:text-5xl">
              Unwrap a little magic.
            </h1>
            <p className="mt-4 max-w-2xl font-semibold text-ink sm:text-xl">
              Discover your next Yunipal, one pack at a time.
            </p>
            <p className="mt-3 max-w-2xl text-muted sm:text-lg">
              The original Yunipals booster pack unlocks a collection of 264
              unique variants. Check each pack’s daily claim rules before
              opening. Nightforge, our upcoming collector airdrop, brings a new
              way to collect.
            </p>
            <Link
              to="/boosters/why-packs"
              className="mt-5 inline-flex items-center gap-2 rounded-full py-2 text-sm font-bold text-grape underline decoration-grape/30 underline-offset-4 hover:decoration-grape focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-grape"
            >
              Why we made packs this way
              <ArrowRight size={16} aria-hidden="true" className="shrink-0" />
            </Link>
          </div>
        </div>
        {!deployment && !freshPending && (
          <p className="rounded-card border border-line bg-white p-6 text-muted">
            Coming soon. Pack traits and artwork are being prepared.
          </p>
        )}
        {freshPending && (
          <article className="grid overflow-hidden rounded-card border border-line bg-white shadow-card md:grid-cols-2">
            <div className="flex items-center justify-center bg-gradient-to-br from-lavender/60 via-lavender/20 to-sky/40 px-8 py-10 sm:py-12">
              <ExpandablePackArtwork
                image="/images/boosters/yunipals-pack-v1.webp"
                label="Yunipals booster pack"
                alt="Lavender Yunipals booster pack featuring a blue Yunidragon with a golden spiral horn"
                priority
              />
            </div>
            <div className="flex flex-col justify-center p-6 sm:p-10 lg:p-12">
              <p className="mb-4 flex items-center gap-2 text-sm font-bold text-grape">
                <Sparkles size={18} aria-hidden="true" />
                Yunipals TCG
              </p>
              <h2 className="font-display text-2xl text-ink sm:text-3xl">
                Yunipals booster pack
              </h2>
              <p className="mt-4 text-muted">
                264 unique variants. One original unlocks another mint every 24
                hours. Check the pack’s claim policy before opening. No
                duplicates within its collection.
              </p>
              <p className="mt-6 text-2xl font-bold text-ink">
                1 YPAL
                <span className="block pt-1 text-sm font-normal text-muted">
                  + ETH for randomness and network fees
                </span>
              </p>
              <p className="mt-4 text-sm text-muted" role="status">
                YPAL packs are being prepared. Purchases will open after
                deployment.
              </p>
              <button
                type="button"
                onClick={() => setPreview(3)}
                className="mt-6 flex w-fit items-center gap-2 rounded-full border border-grape/20 bg-lavender/20 px-5 py-3 text-sm font-bold text-grape transition-colors hover:bg-lavender/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grape"
              >
                <PlayCircle size={18} aria-hidden="true" />
                Try the opening
              </button>
              <p className="mt-3 text-xs text-muted">
                A preview only. No wallet or purchase needed.
              </p>
            </div>
          </article>
        )}
        {deployment && query.isPending && (
          <div
            role="status"
            className="h-40 animate-pulse rounded-card bg-white"
          >
            <span className="sr-only">Loading packs…</span>
          </div>
        )}
        {query.error && (
          <p role="alert" className="rounded-card bg-white p-6">
            {query.error.message}{" "}
            <button
              type="button"
              className="underline"
              onClick={() => void query.refetch()}
            >
              Try again
            </button>
          </p>
        )}
        {query.data && packs.length === 0 && (
          <p className="rounded-card bg-white p-6 text-muted">
            No packs are available to open right now. You can still explore your
            collection.
          </p>
        )}
        <div className="grid gap-8">
          {packs.map((pack) => (
            <article
              key={pack.id}
              className="grid overflow-hidden rounded-card border border-line bg-white shadow-card md:grid-cols-2"
            >
              <div className="relative flex items-center justify-center overflow-hidden bg-gradient-to-br from-lavender/60 via-lavender/20 to-sky/40 px-8 py-10 sm:py-12">
                <div
                  className="pointer-events-none absolute inset-0 bg-soft-orbit"
                  aria-hidden="true"
                />
                <ExpandablePackArtwork
                  image="/images/boosters/yunipals-pack-v1.webp"
                  label="Yunipals booster pack"
                  alt="Sealed lavender Yunipals booster pack featuring a blue Yunidragon with a golden spiral horn"
                  priority
                />
              </div>
              <div className="flex flex-col justify-center p-6 sm:p-10 lg:p-12">
                <p className="mb-4 flex items-center gap-2 text-sm font-bold text-grape">
                  <Sparkles size={18} aria-hidden="true" />
                  Yunipals TCG
                </p>
                <h2 className="font-display text-2xl text-ink sm:text-3xl">
                  Yunipals booster pack
                </h2>
                <p className="mt-3 text-muted">
                  Your first Yunipal unlocks daily mints for its own collection.
                </p>
                <ul className="my-7 space-y-4 text-sm text-muted">
                  <li className="flex gap-3">
                    <Layers3
                      className="mt-0.5 shrink-0 text-grape"
                      size={19}
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="text-ink">
                        {formatInteger(pack.totalVariants)} unique variants to
                        collect.
                      </strong>{" "}
                      Your first Yunipal counts as one. Each new mint adds a
                      variant you haven’t received from this pack before.
                    </span>
                  </li>
                  <li className="flex gap-3">
                    <Clock3
                      className="mt-0.5 shrink-0 text-grape"
                      size={19}
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="text-ink">
                        {pack.mintsPerInterval} additional mint
                        {pack.mintsPerInterval === 1 ? "" : "s"} every{" "}
                        {Number(pack.intervalSeconds) / 3600} hours
                      </strong>{" "}
                      after reveal.{" "}
                      {pack.dailyClaimsExpire
                        ? "Each daily claim expires after 24 hours. Missed claims are permanently lost; claim in every window to mint the full set."
                        : "Saved mints add up while you’re away."}{" "}
                      You only pay ETH for randomness and network fees.
                    </span>
                  </li>
                </ul>
                <BoosterPurchaseOptions
                  pack={pack}
                  paused={Boolean(
                    pack.salesPaused || query.data?.requestsPaused
                  )}
                  onSubmitted={onSubmitted}
                  onPreview={setPreview}
                />
                {environment.boosterLaunchId === "base-ypal-v1" && (
                  <p className="mt-5 text-sm text-muted">
                    Need YPAL?{" "}
                    <Link to="/wrap" className="font-bold text-grape underline">
                      Get YPAL
                    </Link>
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>
        <NightforgePreview />
        {deployment && (
          <BoosterTransactions
            autoOpenHash={
              opening && opening.wallet === address ? opening.hash : null
            }
            onOpeningClosed={() => setOpening(null)}
          />
        )}
        {preview !== null && (
          <BoosterPackOpening
            mode="demo"
            metadataUri={`${environment.yunipalsIndexerUrl}/v1/boosters/art/base-mainnet-standard-v1/81.json`}
            additionalCards={Array.from(
              { length: preview - 1 },
              (_, index) => ({
                collection: "",
                tokenId: "",
                metadataUri: `${environment.yunipalsIndexerUrl}/v1/boosters/art/base-mainnet-standard-v1/${[80, 83, 82, 81][index % 4]}.json`
              })
            )}
            onClose={() => setPreview(null)}
          />
        )}
      </div>
    </section>
  );
}
