import { useEffect, useId, useRef } from "react";
import { RefreshCw } from "lucide-react";
import { formatGwei } from "viem";
import { createPortal } from "react-dom";
import {
  DialogSurface,
  DialogHeader,
  dialogButtonVariants
} from "@/components/ui/dialog";
import { TransactionStatus } from "@/components/ui/transaction";
import { YunipalsLoader } from "@/components/YunipalsLoader";
import type { useDailyClaimAll } from "@/hooks/useDailyClaimAll";
import { cn } from "@/lib/utils";
import { formatRoundedAmount } from "@/lib/format";
import {
  dailyWalletCallLimit,
  reservationNotice
} from "@/lib/boosterDailyClaims";
import { useBoosterOpening } from "@/providers/BoosterOpeningProvider";
import { boosterButtonClass } from "./BoosterActionButton";
import { BoosterOriginalThumbnail } from "./BoosterOriginalThumbnail";

type Props = { actions: ReturnType<typeof useDailyClaimAll> };
export function BoosterDailyOpenAllDialog({ actions }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { openTransaction } = useBoosterOpening();
  const { review, phase, progress, error, visible } = actions;
  useEffect(() => {
    if (!visible) return;
    const element = dialog.current;
    const previous = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, [visible]);
  if (!visible) return null;
  const quantity =
    review?.calls.reduce((total, call) => total + call.quantity, 0) ?? 0;
  const native = Boolean(review?.nativeTransactions.length);
  const confirmations = native
    ? review!.nativeTransactions.length
    : review?.atomic
      ? Math.ceil(review.calls.length / dailyWalletCallLimit)
      : (review?.calls.length ?? 0);
  return createPortal(
    <DialogSurface
      ref={dialog}
      aria-labelledby={titleId}
      size="lg"
      onCancel={(event) => {
        event.preventDefault();
        actions.dismiss();
      }}
    >
      <DialogHeader
        id={titleId}
        eyebrow="A whole bunch of new pals"
        title="Open your next round"
        onClose={actions.dismiss}
        busy={Boolean(phase)}
      />
      {review ? (
        <>
          <div className="my-5 rounded-2xl bg-lavender/25 p-4">
            <p className="text-lg font-bold">
              {quantity} available {quantity === 1 ? "card" : "cards"}
            </p>
            <p className="mt-1 text-sm text-muted">
              From {review.calls.length}{" "}
              {review.calls.length === 1 ? "Yunipal" : "Yunipals"}
            </p>
            {review.reservedIds.length > 0 && (
              <p className="mt-2 break-words text-sm text-ink">
                {reservationNotice(review.reservedIds)}
              </p>
            )}
            <ul
              aria-label="Yunipals contributing available cards"
              className="mt-4 grid max-h-72 grid-cols-3 gap-x-3 gap-y-4 overflow-y-auto p-1 sm:max-h-96 sm:grid-cols-5"
            >
              {review.calls.map(({ original, quantity: saved }) => (
                <li key={original.id} className="min-w-0 text-center">
                  <BoosterOriginalThumbnail
                    original={original}
                    variant="preview"
                  />
                  <p className="mt-2 truncate text-xs font-bold">
                    #{original.tokenId}
                  </p>
                  <p className="text-xs text-muted">
                    {saved} available {saved === 1 ? "card" : "cards"}
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted">
              Tap your Yunipals to enlarge. Your new cards will be revealed
              after opening.
            </p>
          </div>
          <p className="text-sm font-bold text-grape">
            {confirmations === 1
              ? "One bundled transaction"
              : `${confirmations} wallet confirmations`}
          </p>
          <p className="mt-2 text-sm text-muted">
            {native
              ? `The contract combines up to ${review.nativeLimit} Yunipals per transaction. No smart-account setup needed.`
              : review.atomic
                ? `Your wallet combines up to ${dailyWalletCallLimit} Yunipals per bundle. Each bundle confirms before the next starts. Cancel in your wallet to stop; completed openings stay saved.`
                : review.calls.length > 1
                  ? "You’ll confirm each Yunipal in order. Cancel in your wallet to stop; completed openings stay saved."
                  : "Open these available cards together in one pack."}
            {review.atomic && review.bundleStatus === "ready"
              ? " Your wallet may first ask you to enable its smart-account feature."
              : ""}
          </p>
          {!native &&
            !review.atomic &&
            review.calls.length > 1 &&
            review.bundleStatus !== "individual" && (
              <div className="mt-3 flex items-center gap-2 text-sm text-muted">
                <p>
                  {review.bundleStatus === "unsupported"
                    ? "Your wallet reports that it can’t bundle openings on Base."
                    : "We couldn’t verify bundle support for this wallet on Base."}
                </p>
                <button
                  type="button"
                  aria-label="Check bundle support again"
                  title="Check bundle support again"
                  className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-line text-grape hover:bg-lavender/25 focus-visible:ring-2 focus-visible:ring-grape disabled:opacity-50"
                  disabled={Boolean(phase)}
                  onClick={() => void actions.prepare()}
                >
                  <RefreshCw size={16} aria-hidden="true" />
                </button>
              </div>
            )}
          <dl className="my-4 space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt>Maximum randomness fees for all openings</dt>
              <dd className="text-right font-bold">
                {formatRoundedAmount(review.value, 18, "ETH")}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Estimated network fees for all openings</dt>
              <dd className="text-right font-bold">
                {formatRoundedAmount(review.networkFee, 18, "ETH")}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Estimated ETH needed to start</dt>
              <dd className="text-right font-bold">
                {formatRoundedAmount(review.requiredBalance, 18, "ETH")}
              </dd>
            </div>
          </dl>
          {confirmations > 1 && (
            <p className="mb-2 text-xs text-muted">
              You only need to fund the next transaction upfront. We recheck
              your balance after each confirmation and stop if it cannot cover
              the next one. You may need more ETH to finish every opening.
            </p>
          )}
          {review.atomic && (
            <p className="mb-2 text-xs text-muted">
              The randomness maximum includes a reserve for higher wallet fees,
              covering gas prices up to {formatGwei(review.randomnessGasPrice)}{" "}
              gwei. Raising your wallet’s gas price above this can make the
              bundle fail. This network estimate covers the individual openings;
              your wallet sets the bundle’s final fee, including any account
              setup.
            </p>
          )}
          <p className="text-xs text-muted">
            No YPAL needed. Unused ETH is returned automatically. The wallet
            shows the final network fee
            {review.atomic ? ", including any account setup" : ""}.
          </p>
          <p className="mt-3 text-xs text-muted">
            Up to seven saved cards per older Yunipal per round. Expiring packs
            have one claim per daily window. Pending openings are skipped.
          </p>
          <button
            type="button"
            className={cn(boosterButtonClass, "mt-4 w-full")}
            disabled={Boolean(phase)}
            onClick={() => void actions.confirm()}
          >
            {confirmations === 1
              ? `Open ${quantity} cards in one bundle`
              : `Open ${quantity} cards`}
          </button>
          {review.atomic && (
            <button
              type="button"
              className={cn(
                dialogButtonVariants({ variant: "secondary" }),
                "mt-2 w-full"
              )}
              disabled={Boolean(phase)}
              onClick={() => void actions.prepare("sequential")}
            >
              Review one at a time
            </button>
          )}
        </>
      ) : !phase &&
        !progress.pending &&
        !error &&
        progress.hashes.length > 0 ? (
        <p className="my-5 text-sm">
          Your daily cards are on their way. Open a reveal below.
        </p>
      ) : null}
      {phase && (
        <div role="status" className="my-5">
          <YunipalsLoader
            label={phase}
            detail="Your submitted openings remain saved."
          />
        </div>
      )}
      {error && (
        <TransactionStatus
          tone="error"
          title="Opening needs attention"
          status={<span role="alert">{error}</span>}
          className="my-4"
        />
      )}
      {progress.pending && !phase && (
        <>
          <p className="my-3 text-sm text-muted">
            An opening has been submitted. Check its status before opening more
            cards.
          </p>
          <button
            type="button"
            className={cn(boosterButtonClass, "mt-4 w-full")}
            onClick={() => void actions.resume()}
          >
            Check opening status
          </button>
        </>
      )}
      {!progress.pending && !phase && error && (
        <>
          <button
            type="button"
            className={cn(boosterButtonClass, "mt-4 w-full")}
            onClick={() => void actions.prepare()}
          >
            Refresh remaining cards
          </button>
          {!review?.atomic && (
            <button
              type="button"
              className={cn(
                dialogButtonVariants({ variant: "secondary" }),
                "mt-2 w-full"
              )}
              onClick={() => void actions.prepare("sequential")}
            >
              Review one at a time
            </button>
          )}
        </>
      )}
      {progress.hashes.length > 0 && (
        <ul className="mt-5 space-y-2 border-t border-line pt-4">
          {progress.hashes.map((hash, index) => (
            <li key={hash}>
              <button
                type="button"
                disabled={Boolean(phase)}
                className="rounded-full px-3 py-2 text-sm font-bold text-grape focus-visible:ring-2 focus-visible:ring-grape disabled:opacity-50"
                onClick={() => {
                  actions.dismiss();
                  openTransaction(hash);
                }}
              >
                View daily opening {index + 1}
              </button>
            </li>
          ))}
        </ul>
      )}
    </DialogSurface>,
    document.body
  );
}
