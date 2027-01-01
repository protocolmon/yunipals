import { useEffect, useId, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useAccount,
  usePublicClient,
  useWalletClient,
  useSwitchChain
} from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import {
  encodeFunctionData,
  erc20Abi,
  erc721Abi,
  formatEther,
  isAddress,
  zeroAddress,
  formatUnits,
  parseEventLogs,
  type Address,
  type Hex
} from "viem";
import { z } from "zod";
import { RefreshCw, Share2 } from "lucide-react";
import {
  gradingGiftsAbi,
  giftLinkEscrowAbi
} from "@protopals/yunipals-market-core/portalAbi";
import {
  giftClaimSigningData,
  giftOpenSigningData
} from "@protopals/yunipals-market-core/gradingGifts";
import {
  DialogSurface,
  DialogHeader,
  dialogButtonVariants
} from "@/components/ui/dialog";
import {
  TransactionStatus,
  TransactionHistory,
  TransactionLink,
  type TransactionTone
} from "@/components/ui/transaction";
import { YunipalsLoader } from "@/components/YunipalsLoader";
import { DataTable } from "@/components/ui/table";
import { PortalRequestError, retryGiftPreflight } from "@/lib/portalRetry";
import { cn } from "@/lib/utils";
import { environment } from "@/environment";
import { giftFunding, giftShortfall } from "@/lib/giftFunding";
import {
  fetchGift,
  fetchGiftConfig,
  verifyGiftConfig
} from "@/lib/gradingGifts";
import {
  fetchPortalCard,
  fetchPortalStatus,
  portalImage,
  portalRequest
} from "@/lib/portals";
import { ExpandableCardArtwork } from "@/components/ExpandableCardArtwork";
import { assertGiftCardUngraded } from "@/lib/portalCardPicker";
import { PortalCardPicker } from "./PortalCardPicker";
import { boosterButtonClass } from "@/pages/boosters/BoosterActionButton";
import { BoosterPackOpening } from "@/pages/boosters/BoosterPackOpening";
import { ExpandablePackArtwork } from "@/pages/boosters/ExpandablePackArtwork";

const giftPackImage = "/images/boosters/yunipals-gift-pack-v1.webp";

const giftInputClass =
  "mt-2 block w-full rounded-full border border-line bg-white px-4 py-2.5 text-sm font-bold text-ink placeholder:font-normal placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ethereum focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

export function GradingGiftPage() {
  const queryClient = useQueryClient();
  const { giftId } = useParams(),
    navigate = useNavigate();
  const { pathname, hash } = useLocation();
  const { address, chainId } = useAccount(),
    wallet = useWalletClient(),
    switcher = useSwitchChain();
  const client = usePublicClient({ chainId: environment.portalChainId });
  const { openConnectModal } = useConnectModal();
  const configQuery = useQuery({
    queryKey: ["gift-config"],
    queryFn: fetchGiftConfig
  });
  const giftQuery = useQuery({
    queryKey: ["gift", giftId],
    queryFn: () => fetchGift(giftId!),
    enabled: !!giftId && /^[1-9][0-9]{0,77}$/.test(giftId),
    refetchInterval: 5000
  });
  const gift = giftQuery.data,
    config = configQuery.data;
  const balanceEnabled = !giftId && !!address && !!client;
  const ethBalance = useQuery({
    queryKey: [
      "gift-balances",
      environment.portalChainId,
      address?.toLowerCase(),
      "ETH"
    ],
    queryFn: () => client!.getBalance({ address: address! }),
    enabled: balanceEnabled,
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: 1
  });
  const usdcBalance = useQuery({
    queryKey: [
      "gift-balances",
      environment.portalChainId,
      address?.toLowerCase(),
      config?.usdc,
      "USDC"
    ],
    queryFn: () =>
      client!.readContract({
        address: config!.usdc as Address,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [address!]
      }),
    enabled: balanceEnabled && config?.chainId === environment.portalChainId,
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: 1
  });
  function balanceText(
    query: typeof ethBalance,
    decimals: number,
    symbol: string
  ) {
    if (!address) return "Connect wallet to see balance";
    if (
      !client ||
      query.isError ||
      (symbol === "USDC" &&
        (configQuery.isError ||
          (config && config.chainId !== environment.portalChainId)))
    )
      return "Balance unavailable";
    if (query.data === undefined) return "Loading balance…";
    return `Balance: ${formatUnits(query.data, decimals)} ${symbol}`;
  }
  const portalStatus = useQuery({
    queryKey: ["portals", "gift-picker"],
    queryFn: () => fetchPortalStatus(),
    enabled: !giftId && !!config
  });
  const [picker, setPicker] = useState(false);
  const historyQuery = useQuery({
    queryKey: ["gift-history", giftId],
    enabled: !!giftId,
    queryFn: async () =>
      z
        .object({
          indexedThroughBlock: z.string().nullable(),
          events: z.array(
            z.object({
              name: z.string(),
              hash: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
              block: z
                .string()
                .regex(/^[0-9]+$/)
                .optional()
            })
          )
        })
        .parse(await portalRequest(`/gifts/${giftId}/history`)),
    refetchInterval: 5000
  });
  const [tokenId, setTokenId] = useState("");
  const [lookup, setLookup] = useState("");
  // Keep the bearer secret in the fragment so reloads retain access. Fragments
  // stay in the browser; claims send a recipient-bound signature, not the secret.
  const [secret, setSecret] = useState<Hex | null>(() =>
    /^#0x[0-9a-fA-F]{64}$/.test(hash) ? (hash.slice(1) as Hex) : null
  );
  const [share, setShare] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const shortfall =
    balanceEnabled &&
    !busy &&
    chainId === environment.portalChainId &&
    configQuery.isSuccess &&
    config?.chainId === environment.portalChainId &&
    config.grading.toLowerCase() === environment.portalGrading.toLowerCase() &&
    !config.paused &&
    usdcBalance.isSuccess &&
    ethBalance.isSuccess
      ? giftShortfall(config, usdcBalance.data, ethBalance.data)
      : null;
  const [historyOpen, setHistoryOpen] = useState(false);
  // Capture the confirmed contents; indexer polling must not gate the reveal.
  const [openedGift, setOpenedGift] = useState<{
    giftId: string;
    tokenId: string;
    collection: string;
    recipient: string;
    image: string;
  } | null>(null);
  const [sponsorshipFallback, setSponsorshipFallback] = useState<{
    giftId: string;
    wallet: string;
    open: boolean;
  } | null>(null);
  const [transferTo, setTransferTo] = useState("");
  useEffect(() => {
    // Fragment navigation does not remount this page. Re-read the current link
    // for pasted URLs, router navigation and back/forward, including removal.
    setSecret(
      /^#0x[0-9a-fA-F]{64}$/.test(hash) ? (hash.slice(1) as Hex) : null
    );
    setShare("");
    setSponsorshipFallback(null);
  }, [pathname, hash]);
  const preview = useQuery({
    queryKey: ["gift-card-preview", tokenId],
    queryFn: () => fetchPortalCard(tokenId),
    enabled: /^[1-9][0-9]{0,77}$/.test(tokenId)
  });
  const same = (value?: string) =>
    !!address && value?.toLowerCase() === address.toLowerCase();
  const owns = same(gift?.owner),
    manages = same(gift?.link.depositor) && !!gift?.link.available;
  let secretMatches = false;
  try {
    secretMatches =
      !!secret &&
      privateKeyToAccount(secret).address.toLowerCase() ===
        gift?.link.signer.toLowerCase();
  } catch {
    /* Invalid links do not authorize actions. */
  }
  const claimable =
    !!gift &&
    gift.link.available &&
    Number(gift.link.expiresAt) > Date.now() / 1000 &&
    secretMatches;

  // An active bearer link is a recipient entry point, even for its sender.
  // Once claimed, an old fragment must not hide the new owner's gift controls.
  const recipientView = Boolean(secret && !share && gift?.link.available);

  const shareUrl =
    share ||
    (manages && claimable && secret && gift
      ? `${window.location.origin}/grading/gifts/${gift.id}#${secret}`
      : "");

  const currentWallet = useRef({ address, chainId });
  currentWallet.current = { address, chainId };
  function checkWallet() {
    if (
      !address ||
      currentWallet.current.address !== address ||
      currentWallet.current.chainId !== chainId
    )
      throw new Error("Your wallet changed. Review the gift again.");
  }

  const dialog = useRef<HTMLDialogElement>(null);
  const dialogTitle = useId();
  const [transaction, setTransaction] = useState<{
    title: string;
    status: string;
    tone: TransactionTone;
    hash?: Hex;
  } | null>(null);
  const [transactionOpen, setTransactionOpen] = useState(false);
  const [needsRecheck, setNeedsRecheck] = useState(false);
  const recheck = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!transactionOpen) return;
    const element = dialog.current;
    const previous = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, [transactionOpen]);

  // A receipt timeout must not resubmit a gift or any approval. Keep the
  // original action waiting and let the recipient recheck that same hash.
  async function confirm(title: string, submittedHash: Hex) {
    if (!client) throw new Error("Wallet connection is unavailable.");
    let hash = submittedHash;
    let replacementReason: "replaced" | "cancelled" | undefined;
    while (true) {
      setTransaction({
        title,
        hash,
        tone: "pending",
        status: "Waiting for confirmation…"
      });
      let receipt;
      try {
        receipt = await client.waitForTransactionReceipt({
          hash,
          onReplaced: ({ transaction: replacement, reason }) => {
            hash = replacement.hash;
            if (reason !== "repriced") replacementReason = reason;
            setTransaction({
              title,
              hash,
              tone: "pending",
              status: "Checking replacement transaction…"
            });
          }
        });
      } catch {
        setTransaction({
          title,
          hash,
          tone: "neutral",
          status:
            "Confirmation is taking longer than expected. Check this transaction again before continuing."
        });
        setNeedsRecheck(true);
        await new Promise<void>((resolve) => {
          recheck.current = resolve;
        });
        recheck.current = null;
        setNeedsRecheck(false);
        continue;
      }
      if (replacementReason)
        throw new Error(
          replacementReason === "cancelled"
            ? "The transaction was cancelled in your wallet."
            : "The transaction was replaced by a different action. Review your gift before continuing."
        );
      if (receipt.status !== "success")
        throw new Error("The transaction reverted. Your gift was not changed.");
      setTransaction({
        title,
        hash,
        tone: "success",
        status: "Transaction confirmed."
      });
      void queryClient.invalidateQueries({ queryKey: ["gift-balances"] });
      return receipt;
    }
  }

  async function shareGift() {
    if (!shareUrl) return;
    try {
      if (navigator.share)
        await navigator.share({
          title: "A Yunipals gift for you",
          url: shareUrl
        });
      else {
        await navigator.clipboard.writeText(shareUrl);
        setMessage(
          "Gift link copied. Send it to the person you want to surprise."
        );
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setMessage("Select the gift link below and copy it to share.");
    }
  }

  async function run(title: string, action: () => Promise<void>) {
    if (busyRef.current) return;
    if (!address || !wallet.data) {
      openConnectModal?.();
      return;
    }
    if (chainId !== environment.portalChainId) {
      switcher.switchChain({ chainId: environment.portalChainId });
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    setTransaction({
      title,
      tone: "pending",
      status: "Preparing transaction…"
    });
    setTransactionOpen(true);
    try {
      if (
        !config ||
        config.chainId !== environment.portalChainId ||
        config.grading.toLowerCase() !== environment.portalGrading.toLowerCase()
      )
        throw new Error(
          "Gift configuration changed. Refresh before continuing."
        );
      if (!client) throw new Error("Wallet connection is unavailable.");
      await verifyGiftConfig(client, config);
      checkWallet();
      await action();
      setTransaction(
        (previous) =>
          previous && { ...previous, tone: "success", status: "Completed." }
      );
      if (giftId) await giftQuery.refetch();
    } catch (error) {
      const status =
        error instanceof Error
          ? error.message.slice(0, 250)
          : "The gift action failed. Please try again.";
      setTransaction((previous) => ({
        title,
        ...previous,
        tone: "error",
        status
      }));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  async function send(title: string, to: Address, data: Hex, value = 0n) {
    if (!client || !wallet.data || !address)
      throw new Error("Connect your wallet.");
    setTransaction({ title, tone: "pending", status: "Checking transaction…" });
    checkWallet();
    await client.call({ account: address, to, data, value });
    checkWallet();
    setTransaction({
      title,
      tone: "pending",
      status: "Confirm in your wallet."
    });
    const hash = await wallet.data.sendTransaction({
      account: address,
      to,
      data,
      value
    });
    return confirm(title, hash);
  }
  async function create() {
    if (!config || !client || !address || !/^[1-9][0-9]{0,77}$/.test(tokenId))
      throw new Error("Choose a valid card ID.");
    const amount = giftFunding.usdc,
      value = giftFunding.eth;
    if (
      (
        await client.readContract({
          address: config.cards as Address,
          abi: erc721Abi,
          functionName: "ownerOf",
          args: [BigInt(tokenId)]
        })
      ).toLowerCase() !== address.toLowerCase()
    )
      throw new Error("This wallet does not own the card.");
    await assertGiftCardUngraded(client, config.grading as Address, tokenId);
    // Refresh before either approval, even if the cached balances looked sufficient.
    const [usdc, eth] = await Promise.all([
      usdcBalance.refetch({ throwOnError: true }),
      ethBalance.refetch({ throwOnError: true })
    ]);
    checkWallet();
    if (usdc.data === undefined || eth.data === undefined)
      throw new Error("Refresh wallet balances and try again.");
    const gap = giftShortfall(config, usdc.data, eth.data);
    if (gap) throw new Error(gap.message);
    await send(
      "Approve card",
      config.cards as Address,
      encodeFunctionData({
        abi: erc721Abi,
        functionName: "approve",
        args: [config.gifts as Address, BigInt(tokenId)]
      })
    );
    const allowance = await client.readContract({
      address: config.usdc as Address,
      abi: erc20Abi,
      functionName: "allowance",
      args: [address, config.gifts as Address]
    });
    if (allowance < amount)
      await send(
        "Approve USDC",
        config.usdc as Address,
        encodeFunctionData({
          abi: erc20Abi,
          functionName: "approve",
          args: [config.gifts as Address, amount]
        })
      );
    await assertGiftCardUngraded(client, config.grading as Address, tokenId);
    const receipt = await send(
      "Create gift",
      config.gifts as Address,
      encodeFunctionData({
        abi: gradingGiftsAbi,
        functionName: "create",
        args: [BigInt(tokenId), amount]
      }),
      value
    );
    const event = parseEventLogs({
      abi: gradingGiftsAbi,
      eventName: "GiftCreated",
      logs: receipt.logs
    }).find((log) => log.address.toLowerCase() === config.gifts.toLowerCase());
    if (!event)
      throw new Error(
        "Gift created; its ID is still being indexed. Check the transaction."
      );
    setMessage("Your gift is ready. Use Share gift to send it to someone.");
    navigate(`/grading/gifts/${event.args.giftId}`);
  }
  async function link() {
    if (!config || !gift) return;
    const key = generatePrivateKey(),
      signer = privateKeyToAccount(key).address;
    // Keep the secret in memory only. Do not send it to the API, analytics or persistent browser storage.
    if (!manages)
      await send(
        "Approve sharing",
        config.gifts as Address,
        encodeFunctionData({
          abi: erc721Abi,
          functionName: "approve",
          args: [config.escrow as Address, BigInt(gift.id)]
        })
      );
    await send(
      "Prepare gift link",
      config.escrow as Address,
      encodeFunctionData({
        abi: giftLinkEscrowAbi,
        functionName: manages ? "replace" : "deposit",
        args: [BigInt(gift.id), signer]
      })
    );
    setSecret(key);
    setShare(`${window.location.origin}/grading/gifts/${gift.id}#${key}`);
    setMessage(
      "Link created for one year. Copy and save it before leaving this page—we can’t retrieve it later. Any previous link is now invalid."
    );
  }
  async function redeem(open: boolean, payGas = false) {
    if (!config || !gift || !address || !wallet.data || !client) return;
    setSponsorshipFallback(null);
    const claimLocation = window.location.pathname + window.location.hash;
    const deadline = (await client.getBlock()).timestamp + 300n;
    const recipient = address;
    setTransaction({
      title: open ? "Open gift" : "Claim gift",
      tone: "pending",
      status: owns ? "Confirm in your wallet." : "Preparing your claim…"
    });
    const signature = owns
      ? await wallet.data.signTypedData(
          giftOpenSigningData({
            chainId: config.chainId,
            gifts: config.gifts as Address,
            giftId: BigInt(gift.id),
            owner: address,
            recipient,
            nonce: BigInt(gift.nonce),
            deadline
          })
        )
      : await privateKeyToAccount(secret!).signTypedData(
          giftClaimSigningData({
            chainId: config.chainId,
            escrow: config.escrow as Address,
            giftId: BigInt(gift.id),
            version: BigInt(gift.link.version),
            recipient,
            open,
            deadline
          })
        );
    const action = owns ? "open" : open ? "claim-open" : "claim";
    checkWallet();
    if (gift.sponsored && !payGas) {
      const response = z
        .object({ hash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) })
        .parse(
          await retryGiftPreflight(
            () =>
              portalRequest("/gifts/relay", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  giftId: gift.id,
                  recipient,
                  deadline: deadline.toString(),
                  signature,
                  action,
                  version: gift.link.version
                })
              }),
            () => {
              checkWallet();
              if (
                window.location.pathname + window.location.hash !==
                claimLocation
              )
                throw new Error(
                  "The gift link changed. Open the current gift again."
                );
            },
            () =>
              setTransaction({
                title: open ? "Open gift" : "Claim gift",
                tone: "pending",
                status:
                  "Reconnecting to open your gift… No transaction has been submitted."
              })
          ).catch((error: unknown) => {
            // Offer paid fallback only for the relay's explicit pre-submission
            // refusal. A network error could hide an already submitted claim.
            if (
              error instanceof PortalRequestError &&
              error.status === 503 &&
              error.message ===
                "Sponsorship is unavailable. You can submit with your wallet."
            ) {
              setSponsorshipFallback({
                giftId: gift.id,
                wallet: address,
                open
              });
            }
            throw error;
          })
        );
      await confirm(open ? "Open gift" : "Claim gift", response.hash as Hex);
    } else {
      await send(
        open ? "Open gift" : "Claim gift",
        (owns ? config.gifts : config.escrow) as Address,
        owns
          ? encodeFunctionData({
              abi: gradingGiftsAbi,
              functionName: "openFor",
              args: [BigInt(gift.id), recipient, deadline, signature]
            })
          : encodeFunctionData({
              abi: giftLinkEscrowAbi,
              functionName: "claim",
              args: [
                BigInt(gift.id),
                BigInt(gift.link.version),
                recipient,
                open,
                deadline,
                signature
              ]
            })
      );
    }
    setShare("");
    setSecret(null);
    if (open || owns) {
      setOpenedGift({
        giftId: gift.id,
        tokenId: gift.tokenId,
        collection: config.cards,
        recipient,
        image: portalImage(gift.image)
      });
      setTransactionOpen(false);
    }
    setMessage(
      open || owns
        ? "Gift opened. Your card is ready for its first grading."
        : "Gift claimed. Keep it unopened or use Share gift to pass it on."
    );
  }
  const explorer =
    environment.portalChainId === 8453
      ? "https://basescan.org"
      : environment.portalChainId === 84532
        ? "https://sepolia.basescan.org"
        : undefined;
  const transactionHref =
    transaction?.hash && explorer
      ? `${explorer}/tx/${transaction.hash}`
      : undefined;
  const image =
    gift?.image ??
    preview.data?.publication[0]?.result.slab?.uri ??
    preview.data?.originalArtwork.uri;
  const opening =
    openedGift && openedGift.giftId === giftId && same(openedGift.recipient)
      ? openedGift
      : null;
  const wrapped = Boolean(giftId && (!gift?.opened || busy) && !opening);
  const goToGrading = () => {
    if (!opening) return;
    setOpenedGift(null);
    navigate(`/grading?card=${opening.tokenId}`);
  };
  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <p className="font-bold uppercase tracking-widest text-grape">
        Yunipals Grading Gifts
      </p>
      <h1 className="mt-5 font-display text-3xl">
        {wrapped && (recipientView || (!manages && !owns))
          ? "A little magic, just for you"
          : giftId
            ? `Grading gift #${giftId}`
            : "Gift a card grading"}
      </h1>
      <p className="my-3 text-muted">
        {wrapped
          ? "Someone wrapped a Yunipal for you. Open your gift, meet your card, then bring it to life with a spell."
          : "A gift pack with one Yunipals card and funding for its first grading. Open the pack, meet your card, then bring it to life with a spell."}
      </p>
      {(configQuery.error || giftQuery.error) && (
        <p role="alert" className="my-4">
          {(configQuery.error ?? giftQuery.error)?.message}
        </p>
      )}
      <div className="grid gap-8 rounded-card bg-hero-lav p-6 md:grid-cols-2">
        <div>
          {wrapped ? (
            <div className="flex justify-center py-4">
              <ExpandablePackArtwork
                image={giftPackImage}
                label="Yunipals gift pack"
                alt="A sealed holographic Yunipals gift pack with a golden bow"
                priority
              />
            </div>
          ) : image ? (
            <ExpandableCardArtwork
              image={portalImage(image)}
              label={`Yunipals card ${gift?.tokenId ?? tokenId}`}
              className="mx-auto max-h-96 w-auto rounded-2xl"
            />
          ) : (
            <div>
              <img
                src="/images/portals/rainbow-portal.webp"
                alt="A colorful Yunipals portal"
                width={1024}
                height={1024}
                className="rounded-2xl"
              />
              <p className="mt-3 text-sm text-muted">
                Choose a card to preview your gift contents.
              </p>
            </div>
          )}
        </div>
        <div className="space-y-4">
          {!giftId ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void run("Create gift", create);
              }}
              className="space-y-4"
            >
              <button
                type="button"
                className={boosterButtonClass}
                disabled={busy}
                onClick={() =>
                  address ? setPicker(true) : openConnectModal?.()
                }
              >
                Choose one of my cards
              </button>
              <label className="block text-sm font-bold">
                TCG card ID
                <input
                  className={giftInputClass}
                  inputMode="numeric"
                  value={tokenId}
                  onChange={(event) => setTokenId(event.target.value)}
                  required
                />
              </label>
              <div className="space-y-2">
                <h2 className="text-xl font-bold">
                  One card. Its first grading.
                </h2>
                <p className="text-sm text-muted">
                  Your recipient opens a surprise gift pack, reveals the card
                  you chose, then writes a spell to transform and grade it.
                  Grading funding is included automatically.
                </p>
                <p className="text-xs text-muted">
                  Choose an ungraded card. Opening the gift permanently marks it
                  PROMO.
                </p>
              </div>
              <details className="rounded-2xl border border-line p-4 text-sm text-muted">
                <summary className="w-fit cursor-pointer rounded-full font-semibold focus-visible:outline-grape">
                  Cost and wallet details
                </summary>
                <div className="mt-4 space-y-3">
                  <p>
                    Creating this gift transfers your selected card plus a fixed{" "}
                    {formatUnits(giftFunding.usdc, 6)} USDC and{" "}
                    {formatEther(giftFunding.eth)} ETH for grading and network
                    fees. You also pay the creation transaction fees.
                  </p>
                  <div className="flex items-center justify-between gap-3 text-sm text-muted">
                    <span>Wallet balances on Base</span>
                    <button
                      type="button"
                      aria-label="Refresh wallet balances"
                      title="Refresh wallet balances"
                      disabled={
                        !address ||
                        !client ||
                        config?.chainId !== environment.portalChainId ||
                        usdcBalance.isFetching ||
                        ethBalance.isFetching
                      }
                      onClick={() => {
                        void usdcBalance.refetch();
                        void ethBalance.refetch();
                      }}
                      className="rounded-full border border-line bg-white p-2 text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ethereum disabled:opacity-50"
                    >
                      <RefreshCw
                        size={16}
                        aria-hidden="true"
                        className={cn(
                          (usdcBalance.isFetching || ethBalance.isFetching) &&
                            "animate-spin motion-reduce:animate-none"
                        )}
                      />
                    </button>
                  </div>
                  <p role="status">{balanceText(usdcBalance, 6, "USDC")}</p>
                  <p role="status">{balanceText(ethBalance, 18, "ETH")}</p>
                  <p className="text-xs">
                    Keep some ETH for transaction fees. Funding goes to the
                    recipient’s wallet when opened. Fees can change; spending
                    the funding elsewhere may require a top-up before grading.
                  </p>
                </div>
              </details>
              {shortfall && (
                <div className="space-y-2 text-sm text-muted">
                  <p role="status">{shortfall.message}</p>
                  {shortfall.showUsdcRoutes && (
                    <details>
                      <summary className="w-fit cursor-pointer font-semibold focus-visible:outline-grape">
                        Get USDC on Base
                      </summary>
                      <p className="my-2">
                        Send native USDC to this wallet on Base or review a
                        quote on Bitpont in a new tab. Check fees and keep
                        enough ETH for the gift and gas. Return here and refresh
                        your balances before creating the gift.
                      </p>
                      <ul className="space-y-1">
                        <li>
                          <a
                            href="https://www.bitpont.com/swap/base/eth/usdc/#swap-workspace"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold underline focus-visible:outline-grape"
                          >
                            Swap ETH for USDC on Base
                          </a>
                        </li>
                        <li>
                          <a
                            href="https://www.bitpont.com/bridge/solana/usdc/base/usdc/#bridgeTicket"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold underline focus-visible:outline-grape"
                          >
                            Bridge USDC from Solana to Base
                          </a>
                        </li>
                        <li>
                          <a
                            href="https://www.bitpont.com/bridge/ethereum/usdc/base/usdc/#bridgeTicket"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold underline focus-visible:outline-grape"
                          >
                            Bridge USDC from Ethereum to Base
                          </a>
                        </li>
                      </ul>
                    </details>
                  )}
                </div>
              )}
              <button
                className={boosterButtonClass}
                disabled={busy || config?.paused}
              >
                {busy
                  ? "Preparing gift…"
                  : address
                    ? "Create gift"
                    : "Connect or create a wallet"}
              </button>
            </form>
          ) : !gift ? (
            <YunipalsLoader label="Loading gift contents…" />
          ) : (
            <>
              <p className="text-xl font-bold">
                {wrapped
                  ? "A gift pack for your first grading"
                  : `Your gift card #${gift.tokenId}`}
              </p>
              {wrapped && (
                <p className="text-sm text-muted">
                  Reveal one surprise Yunipals card, then write a spell to
                  transform and grade it. Your gift includes grading funding.
                  You can also keep it wrapped for later.
                </p>
              )}
              {gift.previewPending && (
                <p className="text-sm text-muted">
                  Artwork preview · the graded display is still being published.
                </p>
              )}
              {gift.alreadyGraded && (
                <p>This card already has its completed grade.</p>
              )}
              {gift.opened && !gift.alreadyGraded && (
                <Link
                  className={boosterButtonClass}
                  to={`/grading?card=${gift.tokenId}`}
                >
                  Grade this card
                </Link>
              )}
              {gift.opened ? (
                <p>
                  Opened.{" "}
                  <Link
                    className="underline"
                    to={`/grading/cards/${gift.tokenId}`}
                  >
                    View the card and its history
                  </Link>
                </p>
              ) : (
                <>
                  {gift.link.available && (
                    <p className="text-sm">
                      Link expires{" "}
                      {new Date(
                        Number(gift.link.expiresAt) * 1000
                      ).toLocaleDateString()}
                      . Anyone holding the current secret link can claim first.
                    </p>
                  )}
                  {!address && (
                    <button
                      className={boosterButtonClass}
                      onClick={openConnectModal}
                    >
                      Connect wallet to receive your gift
                    </button>
                  )}
                  {address && claimable && !owns && (
                    <div className="flex flex-wrap gap-3">
                      <button
                        className={boosterButtonClass}
                        disabled={busy}
                        onClick={() =>
                          void run("Open gift", () => redeem(true))
                        }
                      >
                        Open your gift
                      </button>
                      <button
                        className={dialogButtonVariants({
                          variant: "secondary"
                        })}
                        disabled={busy}
                        onClick={() =>
                          void run("Claim gift", () => redeem(false))
                        }
                      >
                        Keep wrapped
                      </button>
                    </div>
                  )}
                  {owns && (
                    <button
                      className={boosterButtonClass}
                      disabled={busy}
                      onClick={() => void run("Open gift", () => redeem(true))}
                    >
                      Open your gift
                    </button>
                  )}
                  {owns && (
                    <details className="text-sm">
                      <summary className="cursor-pointer font-bold">
                        Transfer unopened gift to a wallet
                      </summary>
                      <label className="mt-3 block">
                        Recipient wallet
                        <input
                          className={giftInputClass}
                          value={transferTo}
                          onChange={(event) =>
                            setTransferTo(event.target.value)
                          }
                          placeholder="0x…"
                        />
                      </label>
                      <button
                        className={boosterButtonClass}
                        disabled={
                          busy ||
                          !isAddress(transferTo) ||
                          transferTo === zeroAddress
                        }
                        onClick={() =>
                          void run("Transfer gift", async () => {
                            if (
                              !isAddress(transferTo) ||
                              transferTo === zeroAddress
                            )
                              throw new Error(
                                "Enter a valid recipient wallet."
                              );
                            await send(
                              "Transfer gift",
                              config!.gifts as Address,
                              encodeFunctionData({
                                abi: erc721Abi,
                                functionName: "safeTransferFrom",
                                args: [
                                  address!,
                                  transferTo as Address,
                                  BigInt(gift.id)
                                ]
                              })
                            );
                            setMessage("Unopened gift transferred.");
                          })
                        }
                      >
                        Transfer gift
                      </button>
                    </details>
                  )}
                  {owns && !recipientView && !shareUrl && (
                    <div className="space-y-2">
                      <p
                        id="gift-link-save-notice"
                        className="text-sm font-semibold"
                      >
                        Save your link after creating it. We don’t save it and
                        can’t retrieve it for you later. If you lose it, you’ll
                        need to create a replacement that disables the old link.
                      </p>
                      <button
                        className={boosterButtonClass}
                        aria-describedby="gift-link-save-notice"
                        disabled={busy}
                        onClick={() => void run("Share gift", link)}
                      >
                        <Share2 size={18} aria-hidden="true" />
                        Share gift
                      </button>
                      <p className="text-sm text-muted">
                        Creates a link valid for one year. Anyone with the link
                        can claim the gift.
                      </p>
                    </div>
                  )}
                  {!claimable && !owns && !manages && (
                    <p>
                      This link is missing its secret, expired, replaced or
                      already claimed. Ask the sender for the current link.
                    </p>
                  )}
                  <p className="text-sm text-muted">
                    {gift.sponsored
                      ? "Claiming and opening are gas sponsored."
                      : "Sponsorship is currently unavailable. Wallet transactions need ETH for gas."}
                  </p>
                </>
              )}
            </>
          )}
          {shareUrl && !recipientView && (
            <div className="space-y-3">
              <button
                className={boosterButtonClass}
                disabled={busy}
                onClick={() => void shareGift()}
              >
                <Share2 size={18} aria-hidden="true" /> Share gift
              </button>
              <label className="block text-sm font-bold">
                Gift link
                <input
                  readOnly
                  value={shareUrl}
                  aria-describedby="gift-link-copy-notice"
                  className={giftInputClass}
                  onFocus={(event) => event.target.select()}
                />
              </label>
              <button
                className={dialogButtonVariants({ variant: "secondary" })}
                onClick={() =>
                  void navigator.clipboard.writeText(shareUrl).then(
                    () => setMessage("Secret link copied."),
                    () => setMessage("Select the link and copy it manually.")
                  )
                }
              >
                Copy link
              </button>
              <p id="gift-link-copy-notice" className="text-sm font-semibold">
                Copy and save this link before leaving this page. We can’t
                retrieve it later. If you lose it, creating a replacement will
                disable this link.
              </p>
            </div>
          )}
          {message && (
            <p role="status" className="break-words text-sm">
              {message}
            </p>
          )}
        </div>
      </div>
      {giftId && (
        <section className="mt-8 min-w-0" aria-label="Gift history">
          <TransactionHistory
            title="Gift history"
            count={historyQuery.data?.events.length ?? 0}
            open={historyOpen}
            onOpenChange={setHistoryOpen}
          >
            <div className="py-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="text-sm text-muted">Confirmed activity</p>
                <button
                  type="button"
                  className="rounded-full p-2 text-grape hover:bg-lavender/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-grape disabled:opacity-50"
                  aria-label="Refresh gift history"
                  title="Refresh gift history"
                  disabled={historyQuery.isFetching}
                  onClick={() => void historyQuery.refetch()}
                >
                  <RefreshCw
                    size={18}
                    aria-hidden="true"
                    className={cn(
                      historyQuery.isFetching && "motion-safe:animate-spin"
                    )}
                  />
                </button>
              </div>
              {historyQuery.isPending ? (
                <YunipalsLoader label="Loading gift history…" />
              ) : historyQuery.isError ? (
                <p role="alert" className="text-sm text-muted">
                  Gift history is temporarily unavailable. Refresh to try again.
                </p>
              ) : historyQuery.data.events.length ? (
                <DataTable
                  caption="Confirmed gift history"
                  headers={["Activity", "Block", "Transaction"]}
                  rows={historyQuery.data.events.map((event, index) => ({
                    key: `${event.hash}:${index}`,
                    label:
                      (
                        {
                          GiftCreated: "Gift created",
                          GiftOpened: "Gift opened",
                          LinkCreated: "Gift link created",
                          LinkClaimed: "Gift claimed",
                          LinkWithdrawn: "Link invalidated",
                          Transfer: "Gift transferred"
                        } as Record<string, string>
                      )[event.name] ?? "Gift updated",
                    values: [
                      event.block ?? "—",
                      explorer ? (
                        <TransactionLink
                          key="transaction"
                          compact
                          href={`${explorer}/tx/${event.hash}`}
                        >
                          View transaction
                        </TransactionLink>
                      ) : (
                        "—"
                      )
                    ]
                  }))}
                />
              ) : (
                <p role="status" className="text-sm text-muted">
                  Waiting for confirmed activity.
                </p>
              )}
            </div>
          </TransactionHistory>
        </section>
      )}
      <DialogSurface
        ref={dialog}
        aria-labelledby={dialogTitle}
        size="md"
        onCancel={(event) => {
          event.preventDefault();
          setTransactionOpen(false);
        }}
      >
        <DialogHeader
          id={dialogTitle}
          title="Your gift transaction"
          eyebrow="Yunipals Grading Gifts"
          onClose={() => setTransactionOpen(false)}
        />
        {transaction && (
          <TransactionStatus
            className="mt-5"
            {...transaction}
            href={transactionHref}
          />
        )}
        {needsRecheck && (
          <button
            className="mt-4 rounded-full border border-line p-2 text-grape hover:bg-lavender/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-grape"
            aria-label="Check status"
            title="Check status"
            onClick={() => {
              setNeedsRecheck(false);
              recheck.current?.();
            }}
          >
            <RefreshCw size={18} aria-hidden="true" />
          </button>
        )}
        {!busy &&
          sponsorshipFallback &&
          sponsorshipFallback.giftId === giftId &&
          sponsorshipFallback.wallet === address &&
          (owns || claimable) && (
            <div className="mt-4 space-y-3">
              <p className="text-sm text-muted">
                Gas sponsorship is unavailable. You can try again later for
                free, or choose to pay the network fee from your wallet.
              </p>
              <button
                className={dialogButtonVariants({ variant: "secondary" })}
                onClick={() =>
                  void run(
                    sponsorshipFallback.open ? "Open gift" : "Claim gift",
                    () => redeem(sponsorshipFallback.open, true)
                  )
                }
              >
                {sponsorshipFallback.open
                  ? "Open gift · pay gas"
                  : "Claim gift · pay gas"}
              </button>
            </div>
          )}
        {!busy && (
          <button
            className={cn(dialogButtonVariants(), "mt-4")}
            onClick={() => setTransactionOpen(false)}
          >
            Done
          </button>
        )}
      </DialogSurface>
      {transaction && !transactionOpen && (
        <TransactionStatus
          className="mt-5"
          {...transaction}
          href={transactionHref}
          actions={
            <button
              className={dialogButtonVariants({ variant: "secondary" })}
              onClick={() => setTransactionOpen(true)}
            >
              View status
            </button>
          }
        />
      )}
      {picker && address && client && portalStatus.data?.enabled && (
        <PortalCardPicker
          purpose="gift"
          status={portalStatus.data}
          owner={address}
          client={client}
          onSelect={(card) => {
            setTokenId(card.tokenId);
            setPicker(false);
          }}
          onClose={() => setPicker(false)}
        />
      )}
      {opening && !transactionOpen && (
        <BoosterPackOpening
          tokenId={opening.tokenId}
          collection={opening.collection}
          recipient={opening.recipient}
          packImage={giftPackImage}
          artwork={{
            name: `Yunipal #${opening.tokenId}`,
            image: opening.image,
            attributes: {},
            status: "ready",
            holo: null
          }}
          contentsDescription="Your card is ready for its first grading. Write a spell and bring it to life."
          completionAction={{ label: "Grade my card", onClick: goToGrading }}
          onClose={goToGrading}
        />
      )}
      {gift && !gift.opened && manages && (
        <details className="mt-8 border-t border-line pt-4 text-xs text-muted">
          <summary className="w-fit cursor-pointer rounded-full px-3 py-2 font-semibold focus-visible:outline-grape">
            Gift link options
          </summary>
          <div className="mt-3 max-w-xl space-y-4 px-3">
            <p>
              These controls are available because your wallet created this
              link. You can open the gift above, or manage its link here.
            </p>
            {recipientView && shareUrl && (
              <div className="space-y-2">
                <label className="block font-semibold">
                  Current gift link
                  <input
                    readOnly
                    value={shareUrl}
                    className={giftInputClass}
                    onFocus={(event) => event.target.select()}
                  />
                </label>
                <button
                  className={cn(
                    dialogButtonVariants({ variant: "secondary" }),
                    "px-3 py-1.5 text-xs"
                  )}
                  onClick={() =>
                    void navigator.clipboard.writeText(shareUrl).then(
                      () => setMessage("Secret link copied."),
                      () => setMessage("Select the link and copy it manually.")
                    )
                  }
                >
                  Copy link
                </button>
              </div>
            )}
            <p>
              Replacing this link disables the old one. Copy and save the new
              link; we can’t retrieve it later.
            </p>
            <button
              className={cn(
                dialogButtonVariants({ variant: "secondary" }),
                "px-3 py-1.5 text-xs"
              )}
              disabled={busy}
              onClick={() => void run("Replace gift link", link)}
            >
              Replace link
            </button>
            <p>
              Invalidating the link returns the wrapped gift to your wallet so
              nobody can claim through it.
            </p>
            {manages && (
              <button
                className={cn(
                  dialogButtonVariants({ variant: "secondary" }),
                  "px-3 py-1.5 text-xs"
                )}
                disabled={busy}
                onClick={() =>
                  void run("Reclaim gift", async () => {
                    await send(
                      "Reclaim gift",
                      config!.escrow as Address,
                      encodeFunctionData({
                        abi: giftLinkEscrowAbi,
                        functionName: "withdraw",
                        args: [BigInt(gift.id)]
                      })
                    );
                    setShare("");
                    setSecret(null);
                    setMessage(
                      "Old link invalidated. The unopened gift is back in your wallet."
                    );
                  })
                }
              >
                Invalidate link &amp; reclaim gift
              </button>
            )}
          </div>
        </details>
      )}
      {!giftId && (
        <form
          className="mt-8 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (/^[1-9][0-9]*$/.test(lookup))
              navigate(`/grading/gifts/${lookup}`);
          }}
        >
          <label className="min-w-0 flex-1 text-sm font-bold">
            Manage an existing gift
            <input
              className={giftInputClass}
              inputMode="numeric"
              value={lookup}
              onChange={(event) => setLookup(event.target.value)}
              placeholder="Gift ID"
            />
          </label>
          <button className={boosterButtonClass}>View gift</button>
        </form>
      )}
    </main>
  );
}
