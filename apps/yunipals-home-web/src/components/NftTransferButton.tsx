import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, CheckCircle2, Send } from "lucide-react";
import { useAccount, useSwitchChain } from "wagmi";
import { isAddressEqual, type Address } from "viem";

import {
  DialogHeader,
  DialogSurface,
  dialogButtonVariants
} from "@/components/ui/dialog";
import { useNftTransfer } from "@/hooks/useNftTransfer";

export function NftTransferButton({
  collection,
  tokenId,
  owner,
  image,
  isOriginal
}: {
  collection: Address;
  tokenId: string;
  owner?: Address;
  image?: string;
  isOriginal: boolean;
}) {
  const { address, chainId } = useAccount();
  const { switchChainAsync, isPending: switching } = useSwitchChain();
  const transfer = useNftTransfer(collection, tokenId);
  const [open, setOpen] = useState(false);
  const [recipient, setRecipient] = useState("");
  const [switchError, setSwitchError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const inputId = useId();
  const helpId = useId();
  const owns = Boolean(address && owner && isAddressEqual(address, owner));
  const busy = transfer.busy || switching;
  const reviewed = transfer.review;
  const success = transfer.phase === "success";

  useEffect(() => {
    if (!open) return;
    const element = dialog.current;
    const previous = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
      else trigger.current?.focus();
    };
  }, [open]);

  function close() {
    if (busy) return;
    setOpen(false);
    if (!transfer.hash) transfer.reset();
  }

  if (!owns && !open && !transfer.hash) return null;
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={dialogButtonVariants({ variant: "secondary" })}
        onClick={() => setOpen(true)}
      >
        <Send size={16} aria-hidden="true" />
        {success
          ? "Transfer receipt"
          : transfer.hash
            ? "Transfer status"
            : "Transfer NFT"}
      </button>
      {open &&
        createPortal(
          <DialogSurface
            ref={dialog}
            aria-labelledby={titleId}
            onCancel={(event) => {
              event.preventDefault();
              close();
            }}
          >
            <DialogHeader
              id={titleId}
              eyebrow="Yunipals · Base"
              title={success ? "A new home!" : "Send your Yunipal"}
              busy={busy}
              onClose={close}
            />
            <div className="my-5 flex items-center gap-4 rounded-2xl bg-lavender/25 p-4">
              {image && (
                <img
                  src={image}
                  alt={`Yunipal #${tokenId}`}
                  width={64}
                  height={96}
                  className="h-24 w-16 shrink-0 rounded-lg object-contain"
                />
              )}
              <div>
                <p className="font-display text-xl">Yunipal #{tokenId}</p>
                <p className="mt-1 text-sm text-muted">
                  {isOriginal ? "Original" : "Offspring"} · Pack collection
                </p>
              </div>
            </div>
            {success ? (
              <div role="status" className="text-sm">
                <p className="flex items-center gap-2 font-bold text-success">
                  <CheckCircle2 size={20} aria-hidden="true" /> Transfer
                  confirmed
                </p>
                <p className="mt-2 text-muted">Your Yunipal was sent to</p>
                <p className="mt-1 break-all font-mono">
                  {reviewed?.recipient}
                </p>
              </div>
            ) : reviewed ? (
              <div className="space-y-4 text-sm">
                <dl className="space-y-3">
                  <div>
                    <dt className="text-muted">From</dt>
                    <dd className="mt-1 break-all font-mono">
                      {reviewed.sender}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">To · Base</dt>
                    <dd className="mt-1 break-all rounded-xl bg-lavender/25 p-3 font-mono font-semibold">
                      {reviewed.recipient}
                    </dd>
                  </div>
                </dl>
                <p>
                  Check every character of the recipient’s address. A confirmed
                  transfer cannot be undone.
                </p>
                <p className="text-muted">
                  Network fees are paid in ETH. Your wallet shows the fee before
                  you confirm.
                </p>
                {!transfer.walletMatches && !transfer.hash && (
                  <p role="alert" className="text-red-700">
                    Your wallet changed. Connect the owner on Base and review
                    again.
                  </p>
                )}
              </div>
            ) : (
              <form
                id={`${inputId}-form`}
                onSubmit={(event) => {
                  event.preventDefault();
                  void transfer.prepare(recipient);
                }}
              >
                <label htmlFor={inputId} className="text-sm font-bold">
                  Recipient wallet address
                </label>
                <input
                  id={inputId}
                  value={recipient}
                  onChange={(event) => setRecipient(event.target.value)}
                  placeholder="0x…"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  required
                  disabled={busy}
                  aria-describedby={helpId}
                  className="mt-2 min-h-12 w-full rounded-xl border border-line bg-white px-4 py-3 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-grape"
                />
                <p id={helpId} className="mt-2 text-xs text-muted">
                  Use a wallet that supports NFTs on Base. This sends one NFT
                  and does not bridge it to another network.
                </p>
              </form>
            )}
            {!success && isOriginal && (
              <p className="mt-4 rounded-xl border border-lavender bg-lavender/20 p-3 text-sm">
                This original’s unused daily mints, future mint rights, and
                pending cards go to its new owner. Already minted offspring stay
                in their current wallets.
              </p>
            )}
            {busy && (
              <p role="status" className="mt-4 text-sm">
                {switching
                  ? "Switching to Base…"
                  : transfer.phase === "checking"
                    ? "Checking ownership and recipient…"
                    : transfer.phase === "signing"
                      ? "Confirm in your wallet…"
                      : "Waiting for confirmation on Base…"}
              </p>
            )}
            {(transfer.error || switchError) && (
              <p
                role="alert"
                className="mt-4 break-words rounded-xl bg-red-50 p-3 text-sm text-red-700"
              >
                {transfer.error || switchError}
              </p>
            )}
            {transfer.hash && (
              <div className="mt-4 text-sm">
                {!success && (
                  <p className="mb-2 text-muted">
                    Your transaction was submitted. Check its status before
                    trying another transfer.
                  </p>
                )}
                <a
                  className="inline-flex items-center gap-1 font-bold text-grape underline"
                  href={`https://basescan.org/tx/${transfer.hash}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  View transaction <ArrowUpRight size={16} aria-hidden="true" />
                </a>
              </div>
            )}
            <div className="mt-6 flex flex-col gap-2 border-t border-line pt-5 sm:flex-row sm:flex-wrap">
              {!success &&
                (transfer.hash ? (
                  <button
                    type="button"
                    className={dialogButtonVariants()}
                    disabled={busy}
                    onClick={() => void transfer.refreshStatus()}
                  >
                    Check transaction status
                  </button>
                ) : chainId !== 8453 ? (
                  <button
                    type="button"
                    className={dialogButtonVariants()}
                    disabled={busy || !address}
                    onClick={async () => {
                      setSwitchError(null);
                      try {
                        await switchChainAsync({ chainId: 8453 });
                        transfer.reset();
                      } catch {
                        setSwitchError(
                          "Could not switch networks. Select Base in your wallet and try again."
                        );
                      }
                    }}
                  >
                    Switch to Base
                  </button>
                ) : reviewed ? (
                  <>
                    <button
                      type="button"
                      className={dialogButtonVariants()}
                      disabled={busy || !transfer.walletMatches || !owns}
                      onClick={() => void transfer.confirm()}
                    >
                      Confirm transfer
                    </button>
                    <button
                      type="button"
                      className={dialogButtonVariants({ variant: "secondary" })}
                      disabled={busy}
                      onClick={transfer.reset}
                    >
                      Edit recipient
                    </button>
                  </>
                ) : (
                  <button
                    type="submit"
                    form={`${inputId}-form`}
                    className={dialogButtonVariants()}
                    disabled={busy || !owns || !recipient.trim()}
                  >
                    Review transfer
                  </button>
                ))}
              <button
                type="button"
                className={dialogButtonVariants({ variant: "secondary" })}
                disabled={busy}
                onClick={close}
              >
                {success ? "Done" : "Close"}
              </button>
            </div>
          </DialogSurface>,
          document.body
        )}
    </>
  );
}
