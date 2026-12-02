import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useAccount,
  usePublicClient,
  useWalletClient,
  useSwitchChain
} from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { Link, useNavigate, useParams } from "react-router-dom";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import {
  encodeFunctionData,
  erc20Abi,
  erc721Abi,
  formatEther,
  isAddress,
  zeroAddress,
  formatUnits,
  parseEther,
  parseUnits,
  parseEventLogs,
  type Address,
  type Hex
} from "viem";
import { z } from "zod";
import { RefreshCw } from "lucide-react";
import {
  gradingGiftsAbi,
  giftLinkEscrowAbi
} from "@protopals/yunipals-market-core/portalAbi";
import {
  giftClaimSigningData,
  giftOpenSigningData
} from "@protopals/yunipals-market-core/gradingGifts";
import { cn } from "@/lib/utils";
import { environment } from "@/environment";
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

const giftInputClass =
  "mt-2 block w-full rounded-full border border-line bg-white px-4 py-2.5 text-sm font-bold text-ink placeholder:font-normal placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ethereum focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

export function GradingGiftPage() {
  const queryClient = useQueryClient();
  const { giftId } = useParams(),
    navigate = useNavigate();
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
            z.object({ name: z.string(), hash: z.string() }).passthrough()
          )
        })
        .parse(await portalRequest(`/gifts/${giftId}/history`)),
    refetchInterval: 5000
  });
  const [tokenId, setTokenId] = useState(""),
    [usdc, setUsdc] = useState("1"),
    [eth, setEth] = useState("0.001");
  const [lookup, setLookup] = useState("");
  const [secret, setSecret] = useState<Hex | null>(() =>
    /^#0x[0-9a-fA-F]{64}$/.test(window.location.hash)
      ? (window.location.hash.slice(1) as Hex)
      : null
  );
  const [share, setShare] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [payGas, setPayGas] = useState(false);
  const [transferTo, setTransferTo] = useState("");
  const preview = useQuery({
    queryKey: ["gift-card-preview", tokenId],
    queryFn: () => fetchPortalCard(tokenId),
    enabled: /^[1-9][0-9]{0,77}$/.test(tokenId)
  });
  useEffect(() => {
    if (window.location.hash)
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search
      );
  }, []);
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

  async function run(action: () => Promise<void>) {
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
      if (giftId) await giftQuery.refetch();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message.slice(0, 250)
          : "The gift action failed. Please try again."
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  async function send(to: Address, data: Hex, value = 0n) {
    if (!client || !wallet.data || !address)
      throw new Error("Connect your wallet.");
    checkWallet();
    await client.call({ account: address, to, data, value });
    checkWallet();
    const hash = await wallet.data.sendTransaction({
      account: address,
      to,
      data,
      value
    });
    setMessage(`Transaction submitted: ${hash}. Waiting for confirmation…`);
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success")
      throw new Error("The transaction reverted. Your gift was not changed.");
    void queryClient.invalidateQueries({ queryKey: ["gift-balances"] });
    return receipt;
  }
  async function create() {
    if (!config || !client || !address || !/^[1-9][0-9]{0,77}$/.test(tokenId))
      throw new Error("Choose a valid card ID.");
    if (
      !/^[0-9]+(?:\.[0-9]{1,6})?$/.test(usdc) ||
      !/^[0-9]+(?:\.[0-9]{1,18})?$/.test(eth)
    )
      throw new Error("Use up to 6 decimal places for USDC and 18 for ETH.");
    const amount = parseUnits(usdc, 6),
      value = parseEther(eth);
    if (amount <= 0n || value <= 0n)
      throw new Error("Include a positive amount of USDC and ETH.");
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
    await send(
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
        config.usdc as Address,
        encodeFunctionData({
          abi: erc20Abi,
          functionName: "approve",
          args: [config.gifts as Address, amount]
        })
      );
    await assertGiftCardUngraded(client, config.grading as Address, tokenId);
    const receipt = await send(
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
    setMessage("Your gift is ready. Create a secret link to share it.");
    navigate(`/grading/gifts/${event.args.giftId}`);
  }
  async function link() {
    if (!config || !gift) return;
    const key = generatePrivateKey(),
      signer = privateKeyToAccount(key).address;
    // Keep the secret in memory only. Do not send it to the API, analytics or persistent browser storage.
    if (!manages)
      await send(
        config.gifts as Address,
        encodeFunctionData({
          abi: erc721Abi,
          functionName: "approve",
          args: [config.escrow as Address, BigInt(gift.id)]
        })
      );
    await send(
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
      "Link created for one year. Copy it now; the secret is not saved. Any previous link is invalid."
    );
  }
  async function redeem(open: boolean) {
    if (!config || !gift || !address || !wallet.data || !client) return;
    const deadline = (await client.getBlock()).timestamp + 300n;
    const recipient = address;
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
          await portalRequest("/gifts/relay", {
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
          })
        );
      setMessage("Sponsored transaction submitted. Waiting for confirmation…");
      if (
        (await client.waitForTransactionReceipt({ hash: response.hash as Hex }))
          .status !== "success"
      )
        throw new Error(
          "The claim was not completed. Refresh the gift status."
        );
    } else {
      await send(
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
    setMessage(
      open || owns
        ? "Gift opened. Your card, USDC and ETH are in your wallet."
        : "Gift claimed. Keep it unopened or create a new link to regift it."
    );
  }
  const image =
    gift?.image ??
    preview.data?.publication[0]?.result.slab?.uri ??
    preview.data?.originalArtwork.uri;
  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <p className="font-bold uppercase tracking-widest text-grape">
        Yunipals Grading Gifts
      </p>
      <div className="my-5 flex flex-wrap gap-5 font-semibold">
        <Link to="/grading">Grading portals</Link>
        <Link to="/grading/gifts">Create a gift</Link>
      </div>
      <h1 className="font-display text-3xl">
        {giftId ? `Grading gift #${giftId}` : "Give a little Yunipals magic"}
      </h1>
      <p className="my-3 text-muted">
        One TCG card, USDC and ETH in a transferable gift. Keep it wrapped,
        regift it, or open it. Opening permanently labels the card PROMO.
      </p>
      {(configQuery.error || giftQuery.error) && (
        <p role="alert" className="my-4">
          {(configQuery.error ?? giftQuery.error)?.message}
        </p>
      )}
      <div className="grid gap-8 rounded-card bg-hero-lav p-6 md:grid-cols-2">
        <div>
          {image ? (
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
                void run(create);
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
              <div>
                <label htmlFor="gift-usdc" className="block text-sm font-bold">
                  USDC included
                  <input
                    className={giftInputClass}
                    inputMode="decimal"
                    id="gift-usdc"
                    aria-describedby="gift-usdc-balance"
                    value={usdc}
                    onChange={(event) => setUsdc(event.target.value)}
                    required
                  />
                </label>
                <p
                  id="gift-usdc-balance"
                  className="mt-2 break-words text-sm text-muted"
                  role="status"
                >
                  {balanceText(usdcBalance, 6, "USDC")}
                </p>
              </div>
              <div>
                <label htmlFor="gift-eth" className="block text-sm font-bold">
                  ETH included
                  <input
                    className={giftInputClass}
                    inputMode="decimal"
                    id="gift-eth"
                    aria-describedby="gift-eth-balance gift-eth-gas"
                    value={eth}
                    onChange={(event) => setEth(event.target.value)}
                    required
                  />
                </label>
                <p
                  id="gift-eth-balance"
                  className="mt-2 break-words text-sm text-muted"
                  role="status"
                >
                  {balanceText(ethBalance, 18, "ETH")}
                </p>
                <p id="gift-eth-gas" className="mt-1 text-xs text-muted">
                  Keep some ETH available for transaction fees.
                </p>
              </div>
              <p className="text-sm text-muted">
                Funds are freely spendable after opening. Grading fees may
                change. Only ungraded cards can be used to create grading gifts.
              </p>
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
            <p role="status">Loading gift contents…</p>
          ) : (
            <>
              <p className="text-xl font-bold">
                Card #{gift.tokenId} + {formatUnits(BigInt(gift.usdcAmount), 6)}{" "}
                USDC + {formatEther(BigInt(gift.ethAmount))} ETH
              </p>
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
                      Connect or create a wallet
                    </button>
                  )}
                  {address && claimable && !owns && (
                    <div className="flex flex-wrap gap-3">
                      <button
                        className={boosterButtonClass}
                        disabled={busy}
                        onClick={() => void run(() => redeem(false))}
                      >
                        Claim &amp; keep wrapped
                      </button>
                      <button
                        className={boosterButtonClass}
                        disabled={busy}
                        onClick={() => void run(() => redeem(true))}
                      >
                        Claim &amp; open
                      </button>
                    </div>
                  )}
                  {owns && (
                    <button
                      className={boosterButtonClass}
                      disabled={busy}
                      onClick={() => void run(() => redeem(true))}
                    >
                      Open gift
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
                          void run(async () => {
                            if (
                              !isAddress(transferTo) ||
                              transferTo === zeroAddress
                            )
                              throw new Error(
                                "Enter a valid recipient wallet."
                              );
                            await send(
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
                  {(owns || manages) && (
                    <button
                      className={boosterButtonClass}
                      disabled={busy}
                      onClick={() => void run(link)}
                    >
                      {manages
                        ? "Replace link · invalidate old link"
                        : "Create regifting link"}
                    </button>
                  )}
                  {manages && (
                    <button
                      className={boosterButtonClass}
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await send(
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
                  {!claimable && !owns && !manages && (
                    <p>
                      This link is missing its secret, expired, replaced or
                      already claimed. Ask the sender for the current link.
                    </p>
                  )}
                  {gift.sponsored && (
                    <details className="text-sm text-muted">
                      <summary className="cursor-pointer">
                        Transaction options
                      </summary>
                      <label className="mt-2 flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={payGas}
                          disabled={busy}
                          onChange={(event) => setPayGas(event.target.checked)}
                        />
                        Use my ETH to pay gas instead of sponsorship
                      </label>
                    </details>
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
          {share && (
            <div>
              <label className="block text-sm font-bold">
                Secret gift link
                <input
                  readOnly
                  value={share}
                  className={giftInputClass}
                  onFocus={(event) => event.target.select()}
                />
              </label>
              <button
                className="mt-2 font-bold underline"
                onClick={() =>
                  void navigator.clipboard.writeText(share).then(
                    () => setMessage("Secret link copied."),
                    () => setMessage("Select the link and copy it manually.")
                  )
                }
              >
                Copy secret link
              </button>
            </div>
          )}
          {giftId && historyQuery.data && (
            <details className="text-sm text-muted">
              <summary className="cursor-pointer font-bold">
                Confirmed gift history
              </summary>
              <ul className="mt-2 space-y-1">
                {historyQuery.data.events.map((event, index) => (
                  <li key={`${event.hash}:${index}`}>
                    {(
                      {
                        GiftCreated: "Gift created",
                        GiftOpened: "Gift opened",
                        LinkCreated: "Secret link created",
                        LinkClaimed: "Gift claimed",
                        LinkWithdrawn: "Link invalidated",
                        Transfer: "Gift transferred"
                      } as Record<string, string>
                    )[event.name] ?? "Gift updated"}
                  </li>
                ))}
              </ul>
              {!historyQuery.data.events.length && (
                <p>Waiting for confirmed activity.</p>
              )}
            </details>
          )}
          {message && (
            <p role="status" className="break-words text-sm">
              {message}
            </p>
          )}
        </div>
      </div>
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
