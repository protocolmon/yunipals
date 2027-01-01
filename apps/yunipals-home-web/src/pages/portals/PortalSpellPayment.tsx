import { formatEther } from "viem";
import { RefreshCw } from "lucide-react";
import { formatRoundedAmount } from "@/lib/format";
import type { PortalEthQuote } from "@/lib/portalEth";
import { portalPrice } from "@/lib/portals";
import { cn } from "@/lib/utils";

type Props = {
  payment: "usdc" | "eth";
  ethAvailable: boolean;
  eth: PortalEthQuote | null;
  busy: boolean;
  balance: bigint;
  shortfall: bigint;
  network: string;
  expired: boolean;
  onSelect: (payment: "usdc" | "eth") => void;
  onRefresh: () => void;
};

export function PortalSpellPayment({
  payment,
  ethAvailable,
  eth,
  busy,
  balance,
  shortfall,
  network,
  expired,
  onSelect,
  onRefresh
}: Props) {
  return (
    <div className="mt-3 space-y-3 text-sm">
      {ethAvailable && (
        <fieldset
          disabled={busy}
          className="flex items-center justify-between gap-2"
        >
          <legend className="sr-only">Pay with</legend>
          <span className="font-semibold" aria-hidden="true">
            Pay with
          </span>
          <div className="inline-flex gap-1 rounded-full border border-grape/20 bg-lavender/20 p-1">
            {(["usdc", "eth"] as const).map((method) => (
              <label
                key={method}
                className={cn(
                  "cursor-pointer rounded-full px-5 py-2 font-bold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-grape has-[:focus-visible]:ring-offset-2",
                  payment === method ? "bg-grape text-white" : "text-grape"
                )}
              >
                <input
                  type="radio"
                  name="spell-payment"
                  className="sr-only"
                  value={method}
                  checked={payment === method}
                  onChange={() => onSelect(method)}
                />
                {method.toUpperCase()}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <p>Wallet balance: {portalPrice(balance)} USDC</p>
      {payment === "eth" && eth ? (
        <div
          className="space-y-2 rounded-2xl bg-lavender/15 p-4"
          aria-live="polite"
        >
          {expired ? (
            <p className="font-bold">
              ETH quote expired. Refresh to see the latest price.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap justify-between gap-2 font-bold">
                Estimated payment
                <span>{formatRoundedAmount(eth.price, 18, "ETH")}</span>
              </div>
              <p>Maximum {formatEther(eth.maximum)} ETH plus network fees.</p>
              <p>
                One transaction covers all {portalPrice(eth.amount)} USDC. Your
                USDC balance stays untouched.
              </p>
              <details className="text-xs text-muted">
                <summary className="cursor-pointer font-semibold">
                  Swap and refund details
                </summary>
                <p className="mt-2">
                  The maximum allows for 0.5% price movement. Unused ETH returns
                  to your wallet as ETH, or as wrapped ETH (WETH) if your wallet
                  cannot receive ETH.
                </p>
              </details>
              <button
                type="button"
                className="inline-flex size-9 items-center justify-center rounded-full bg-lavender/40 text-grape hover:bg-lavender/70 focus-visible:ring-2 focus-visible:ring-grape"
                aria-label="Refresh ETH quote"
                title="Refresh ETH quote"
                disabled={busy}
                onClick={onRefresh}
              >
                <RefreshCw size={14} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      ) : (
        shortfall > 0n && (
          <p role="alert" className="rounded-2xl bg-lavender/20 p-4">
            <strong>Add {portalPrice(shortfall)} USDC</strong> to this wallet on{" "}
            {network}, then check your balance again. Your spell will stay here.
          </p>
        )
      )}
    </div>
  );
}
