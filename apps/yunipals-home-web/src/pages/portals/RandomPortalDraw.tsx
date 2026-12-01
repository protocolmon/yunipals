import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  useAccount,
  usePublicClient,
  useWalletClient,
  useSwitchChain
} from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { Link } from "react-router-dom";
import { encodeFunctionData, type Address } from "viem";
import {
  portalGradingAbi,
  portalRandomAdmissionAbi
} from "@protopals/yunipals-market-core/portalAbi";
import { fetchRandomAssignment } from "@/lib/gradingGifts";
import {
  preparePortalRandomness,
  preparePortalRandomnessSend
} from "@/lib/portalRandomness";
import type { ActivePortalStatus } from "@/lib/portals";
import {
  PortalCardPicker,
  type PortalSelectableCard
} from "./PortalCardPicker";
import { boosterButtonClass } from "@/pages/boosters/BoosterActionButton";

export function RandomPortalDraw({ status }: { status: ActivePortalStatus }) {
  const { address, chainId } = useAccount(),
    wallet = useWalletClient();
  const client = usePublicClient({ chainId: status.deployment.chainId });
  const { openConnectModal } = useConnectModal(),
    switcher = useSwitchChain();
  const [card, setCard] = useState<PortalSelectableCard | null>(null);
  const [picker, setPicker] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const query = useQuery({
    queryKey: ["gift-random", address, card?.tokenId],
    enabled: !!address && !!card,
    queryFn: () => fetchRandomAssignment(card!.tokenId, address!),
    refetchInterval: 3000
  });
  async function draw() {
    if (!address || !wallet.data || !client || !card || busy) return;
    if (chainId !== status.deployment.chainId) {
      switcher.switchChain({ chainId: status.deployment.chainId });
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const coordinator = await client.readContract({
        address: status.deployment.grading as Address,
        abi: portalGradingAbi,
        functionName: "randomAdmission"
      });
      const { fees, maximum } = await preparePortalRandomness(
        client,
        status.deployment.registry as Address
      );
      const request = await preparePortalRandomnessSend(
        client,
        {
          account: address,
          to: coordinator,
          data: encodeFunctionData({
            abi: portalRandomAdmissionAbi,
            functionName: "request",
            args: [BigInt(card.tokenId), maximum]
          }),
          value: maximum
        },
        fees
      );
      const hash = await wallet.data.sendTransaction(request);
      setMessage("Waiting for your draw transaction…");
      const receipt = await client.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success")
        throw new Error("The draw did not complete.");
      setMessage(
        "Draw requested. Your portal will appear when randomness is delivered."
      );
      await query.refetch();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message.slice(0, 220)
          : "Could not draw a portal."
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="my-6 rounded-card border border-lavender bg-hero-lav p-6">
      <h2 className="font-display text-2xl">
        Grade any card with a surprise portal
      </h2>
      <p className="mt-2 text-muted">
        Choose an ungraded card, draw a random portal, then write your spell.
        The draw costs a small randomness fee; grading is paid separately. Your
        draw lasts 24 hours.
      </p>
      <p className="mt-2 text-sm text-muted">
        Prefer a PORTAL MATCH badge and fused holo border? Choose a matching
        revealed portal below.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          className={boosterButtonClass}
          disabled={busy}
          onClick={() => (address ? setPicker(true) : openConnectModal?.())}
        >
          {card
            ? `Card #${card.tokenId} · change`
            : "Choose a card for a random draw"}
        </button>
        {card && (
          <button
            className={boosterButtonClass}
            disabled={
              busy ||
              (query.data?.id !== "0" &&
                !query.data?.ready &&
                !!query.data &&
                Number(query.data.expiresAt) > Date.now() / 1000)
            }
            onClick={() => void draw()}
          >
            {busy
              ? "Drawing…"
              : query.data?.ready
                ? "Draw again"
                : "Draw a portal"}
          </button>
        )}
        {query.data?.usable && (
          <Link
            className={boosterButtonClass}
            to={`/grading?randomCard=${card!.tokenId}&card=${card!.tokenId}`}
          >
            Use portal #{query.data.portalId}
          </Link>
        )}
      </div>
      {message && (
        <p role="status" className="mt-3 text-sm">
          {message}
        </p>
      )}
      {picker && address && client && (
        <PortalCardPicker
          status={status}
          owner={address}
          client={client}
          purpose="random"
          onSelect={(value) => {
            setCard(value);
            setPicker(false);
          }}
          onClose={() => setPicker(false)}
        />
      )}
    </section>
  );
}
