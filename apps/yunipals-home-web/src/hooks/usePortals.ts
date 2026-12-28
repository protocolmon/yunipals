import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import {
  BaseError,
  UserRejectedRequestError,
  erc20Abi,
  encodeFunctionData,
  decodeFunctionData,
  keccak256,
  parseEventLogs,
  toHex,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex
} from "viem";
import {
  portalEthPaymentAbi,
  portalCollectionAbi,
  portalRegistryAbi,
  portalGradingAbi,
  portalRandomAdmissionAbi
} from "@protopals/yunipals-market-core/portalAbi";
import {
  portalSpellCommitment,
  portalAdmissionHash,
  portalSpellSigningData
} from "@protopals/yunipals-market-core/portals";
import { usePortalTransactions } from "@/hooks/usePortalTransactions";
import {
  quotePortalEth,
  checkPortalEth,
  preparePortalEthSend,
  type PortalEthQuote
} from "@/lib/portalEth";
import { readPortalContracts } from "@/lib/portalClaims";
import {
  preparePortalRandomness,
  preparePortalRandomnessSend,
  type PortalRandomnessFees
} from "@/lib/portalRandomness";
import { environment } from "@/environment";
import {
  fetchPortalQuote,
  portalAdmission,
  portalDeploymentMatches,
  portalRequest,
  portalSpellFee,
  portalSpellReceiptSchema,
  type ActivePortalStatus,
  type PortalQuote
} from "@/lib/portals";

import { ensureRandomPortal } from "@/lib/portalRandomSpell";

export function usePortals(status: ActivePortalStatus | null, random = false) {
  const { address, chainId, isConnected } = useAccount();
  const client = usePublicClient({
    chainId: status?.deployment.chainId ?? environment.portalChainId
  });
  const wallet = useWalletClient();
  const queries = useQueryClient();
  const { tracker } = usePortalTransactions();
  const [approvalHash, setApprovalHash] = useState<Hex>();
  const [phase, setPhase] = useState("idle");
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<{
    quote: PortalQuote;
    spell: string;
    balance: bigint;
    eth: PortalEthQuote | null;
    payment: "usdc" | "eth";
  } | null>(null);
  const [submitted, setSubmitted] = useState<{
    tokenId: string;
    requestId: string;
    hash: Hex;
  } | null>(null);
  const busy = useRef(false),
    generation = useRef(0);
  const current = useRef({ address, chainId });
  current.current = { address, chainId };
  useEffect(() => {
    generation.current++;
    setReview(null);
    setApprovalHash(undefined);
  }, [address, chainId, random, random ? undefined : status?.round.id]);
  useEffect(
    () => () => {
      generation.current++;
    },
    []
  );

  function requireWallet() {
    if (!address || !client || !wallet.data || !status)
      throw new Error("Connect your wallet to continue.");
    if (chainId !== status.deployment.chainId)
      throw new Error("Switch to the portal's network in your wallet.");
    if (!portalDeploymentMatches(status))
      throw new Error("Portal payments are being prepared.");
    return { account: address, client, signer: wallet.data, status };
  }
  async function checkedContracts() {
    const context = requireWallet();
    const { deployment } = context.status;
    const { deployment: checked } = await readPortalContracts(context.client);
    const { registry, usdc, collection } = checked;
    if (
      registry.toLowerCase() !== deployment.registry.toLowerCase() ||
      collection.toLowerCase() !== deployment.collection.toLowerCase() ||
      usdc.toLowerCase() !== deployment.usdc.toLowerCase()
    )
      throw new Error("Portal configuration changed. Please refresh.");
    return context;
  }
  async function perform<T>(action: () => Promise<T>): Promise<T | undefined> {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    setPhase("Checking the portal…");
    try {
      return await action();
    } catch (e) {
      const message =
        e instanceof BaseError
          ? e.shortMessage
          : e instanceof Error
            ? e.message
            : "The portal action could not be completed.";
      setError(
        /reject|denied/i.test(message)
          ? "The wallet request was cancelled."
          : message.slice(0, 280)
      );
    } finally {
      busy.current = false;
      setPhase("idle");
    }
  }
  const guard = (id: number, account: Address) => {
    if (
      generation.current !== id ||
      current.current.address !== account ||
      current.current.chainId !== chainId
    )
      throw new Error("Your wallet changed. Please try again.");
  };

  async function spellBalance(quote: PortalQuote, id: number) {
    const { account, client, status } = requireWallet();
    if (
      !portalDeploymentMatches(quote) ||
      quote.deployment.usdc.toLowerCase() !==
        status.deployment.usdc.toLowerCase()
    )
      throw new Error("Portal payment details changed. Please refresh.");
    setPhase("Checking your USDC balance…");
    const balance = await client
      .readContract({
        address: status.deployment.usdc as Address,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [account]
      })
      .catch(() => {
        throw new Error("Could not check your USDC balance. Please try again.");
      });
    guard(id, account);
    return balance;
  }

  async function prepare(
    tokenId: string,
    spell: string,
    preferred?: "usdc" | "eth"
  ) {
    return perform(async () => {
      if (
        !/^[1-9][0-9]*$/.test(tokenId) ||
        !spell.trim() ||
        spell.length > 6000
      )
        throw new Error(
          "Choose a card and write a spell of up to 6,000 characters."
        );
      setApprovalHash(undefined);
      setPhase("Checking your card…");
      const id = generation.current;
      const { account: expectedAccount } = requireWallet();
      const {
        account,
        client,
        signer,
        status: checkedStatus
      } = await checkedContracts();
      guard(id, expectedAccount);
      // A balance or quote refresh must never initiate another paid draw.
      if (random && !preferred) {
        if (
          checkedStatus.paused ||
          checkedStatus.indexing ||
          checkedStatus.competition?.accepting === false
        )
          throw new Error(
            "Grading is temporarily unavailable. Please try again shortly."
          );
        const coordinator = await client.readContract({
          address: checkedStatus.deployment.grading as Address,
          abi: portalGradingAbi,
          functionName: "randomAdmission"
        });
        guard(id, account);
        await ensureRandomPortal({
          read: () =>
            client.readContract({
              address: coordinator,
              abi: portalRandomAdmissionAbi,
              functionName: "assignment",
              args: [account, BigInt(tokenId)]
            }),
          now: async () => (await client.getBlock()).timestamp,
          guard: () => guard(id, account),
          wait: () => new Promise((resolve) => setTimeout(resolve, 3000)),
          onWaiting: () =>
            setPhase(
              "Preparing your random portal… Your spell is ready; waiting for Chainlink."
            ),
          request: async () => {
            if (!tracker)
              throw new Error("Transaction tracking is unavailable.");
            const actionKey = `portal-draw:${tokenId}`;
            tracker.assertAvailable(actionKey);
            const { fees, maximum } = await preparePortalRandomness(
              client,
              checkedStatus.deployment.registry as Address
            );
            const data = encodeFunctionData({
              abi: portalRandomAdmissionAbi,
              functionName: "request",
              args: [BigInt(tokenId), maximum]
            });
            const request = await preparePortalRandomnessSend(
              client,
              { account, to: coordinator, data, value: maximum },
              fees
            );
            guard(id, account);
            setPhase("Confirm the random portal fee in your wallet…");
            const hash = await signer.sendTransaction({
              ...request,
              chain: client.chain
            });
            const tracked = tracker.add(hash, {
              to: coordinator,
              data,
              value: maximum.toString(),
              actionKey,
              label: `Prepare portal for card #${tokenId}`
            });
            setPhase("Waiting for the random portal transaction…");
            const receipt = await tracker.wait(tracked.id, (value) => {
              if (generation.current === id) setPhase(value);
            });
            guard(id, account);
            if (receipt.status !== "success")
              throw new Error(
                "The random portal transaction did not complete."
              );
          }
        });
      }
      const quote = await fetchPortalQuote(
        tokenId,
        account,
        preferred ? review?.quote.round.id : random ? "0" : status?.round.id
      );
      guard(id, account);
      if (!quote.open || !quote.portal)
        throw new Error("The portal window has closed. Please check again.");
      // Optional swap support must not prevent ordinary USDC checkout.
      const [balance, eth] = await Promise.all([
        spellBalance(quote, id),
        quotePortalEth(client, quote)
      ]);
      guard(id, account);
      if (!eth && preferred === "eth")
        throw new Error("No ETH quote is available. Try again or choose USDC.");
      const payment =
        eth &&
        (preferred ? preferred === "eth" : balance < portalSpellFee(quote))
          ? "eth"
          : "usdc";
      setReview({ quote, spell, balance, eth, payment });
    });
  }

  async function confirm() {
    if (!review) return;
    return perform(async () => {
      const id = generation.current;
      const { account, client, signer } = await checkedContracts();
      guard(id, account);
      if (!tracker) throw new Error("Transaction tracking is unavailable.");
      tracker.assertAvailable(`grade:${review.quote.tokenId}`);
      const fresh = await fetchPortalQuote(
        review.quote.tokenId,
        account,
        review.quote.round.id
      );
      if (
        !portalDeploymentMatches(fresh) ||
        fresh.tokenId !== review.quote.tokenId ||
        fresh.round.id !== review.quote.round.id ||
        fresh.deployment.usdc.toLowerCase() !==
          review.quote.deployment.usdc.toLowerCase() ||
        portalSpellFee(fresh) !== portalSpellFee(review.quote) ||
        fresh.portal?.payment.version !==
          review.quote.portal?.payment.version ||
        fresh.rubricId !== review.quote.rubricId ||
        fresh.artVersion !== review.quote.artVersion ||
        fresh.input.hash !== review.quote.input.hash ||
        fresh.competition?.address !== review.quote.competition?.address ||
        fresh.competition?.admissionHash !==
          review.quote.competition?.admissionHash
      )
        throw new Error(
          "The portal, challenge theme, price or artwork changed. Please review your spell again."
        );
      guard(id, account);
      const salt = toHex(crypto.getRandomValues(new Uint8Array(32)));
      const input = {
        chainId: fresh.deployment.chainId,
        grading: fresh.deployment.grading as Address,
        submitter: account,
        tokenId: BigInt(fresh.tokenId),
        artVersion: BigInt(fresh.artVersion),
        nonce: BigInt(fresh.nonce),
        spell: review.spell,
        salt
      };
      const expires = BigInt(
        Math.min(fresh.now + 600, Number(fresh.round.endsAt))
      );
      const commitment = portalSpellCommitment(input);
      const admission = portalAdmission(fresh, commitment);
      // Wallet prompts and spell uploads can outlive the balance shown at review.
      const funded = async () => {
        const balance = await spellBalance(fresh, id);
        setReview({ ...review, balance });
        return balance >= admission.maximumFee;
      };
      const eth = review.payment === "eth" ? review.eth : null;
      if (eth) {
        setPhase("Checking your ETH quote…");
        await checkPortalEth(client, account, fresh, eth);
        guard(id, account);
      } else if (!(await funded())) return;
      setPhase("Sign your spell in your wallet…");
      const signature = await signer.signTypedData({
        ...portalSpellSigningData(input, expires),
        account
      });
      guard(id, account);
      const uploadSpell = async () => {
        setPhase("Verifying your saved spell…");
        const saved = portalSpellReceiptSchema.parse(
          await portalRequest("/spells", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              submitter: account,
              tokenId: fresh.tokenId,
              artVersion: fresh.artVersion,
              nonce: fresh.nonce,
              spell: review.spell,
              salt,
              expiresAt: expires.toString(),
              signature,
              admissionHash: portalAdmissionHash(admission)
            })
          })
        );
        guard(id, account);
        if (saved.commitment.toLowerCase() !== commitment.toLowerCase())
          throw new Error("The saved spell does not match this submission.");
        return {
          expiresAt: BigInt(saved.receipt.expiresAt),
          signature: saved.receipt.signature as Hex
        };
      };
      let intakeReceipt = await uploadSpell();
      if (!eth) {
        const allowance = await client.readContract({
          address: fresh.deployment.usdc as Address,
          abi: erc20Abi,
          functionName: "allowance",
          args: [account, fresh.deployment.grading as Address]
        });
        guard(id, account);
        if (allowance < admission.maximumFee) {
          if (!(await funded())) return;
          setPhase("Approve the USDC payment in your wallet…");
          const approval = await signer.writeContract({
            chain: client.chain,
            account,
            address: fresh.deployment.usdc as Address,
            abi: erc20Abi,
            functionName: "approve",
            args: [fresh.deployment.grading as Address, admission.maximumFee]
          });
          guard(id, account);
          setApprovalHash(approval);
          setPhase("Waiting for USDC approval…");
          let cancelled = false;
          const approved = await client.waitForTransactionReceipt({
            hash: approval,
            onReplaced({ reason, transactionReceipt }) {
              cancelled = reason !== "repriced";
              if (id === generation.current)
                setApprovalHash(transactionReceipt.transactionHash);
            }
          });
          guard(id, account);
          if (cancelled)
            throw new Error(
              "The USDC approval was replaced. Review your payment again."
            );
          setApprovalHash(undefined);
          const freshAllowance = await client.readContract({
            address: fresh.deployment.usdc as Address,
            abi: erc20Abi,
            functionName: "allowance",
            args: [account, fresh.deployment.grading as Address],
            blockNumber: approved.blockNumber
          });
          if (
            approved.status !== "success" ||
            freshAllowance < admission.maximumFee
          )
            throw new Error("The USDC approval was not completed.");
          guard(id, account);
          // A wallet delay can outlive the intake receipt.
          intakeReceipt = await uploadSpell();
        }
      }
      if (!eth && !(await funded())) return;
      const to = eth?.adapter ?? (fresh.deployment.grading as Address);
      const value = eth?.maximum ?? 0n;
      const data = eth
        ? encodeFunctionData({
            abi: portalEthPaymentAbi,
            functionName: "castSpell",
            args: [
              admission,
              intakeReceipt,
              (fresh.competition?.address ?? zeroAddress) as Address,
              (fresh.competition?.admissionHash ?? zeroHash) as Hex,
              eth.poolFee,
              BigInt(eth.deadline)
            ]
          })
        : fresh.competition
          ? encodeFunctionData({
              abi: portalGradingAbi,
              functionName: "admitCompetition",
              args: [
                admission,
                fresh.competition.address as Address,
                fresh.competition.admissionHash as Hex,
                intakeReceipt
              ]
            })
          : encodeFunctionData({
              abi: portalGradingAbi,
              functionName: "admit",
              args: [admission, intakeReceipt]
            });
      setPhase("Simulating your spell submission…");
      const transaction = eth
        ? await preparePortalEthSend(client, account, data, eth)
        : { account, to, data, value };
      if (!eth) await client.call(transaction);
      guard(id, account);
      tracker.assertAvailable(`grade:${fresh.tokenId}`);
      setPhase("Confirm your spell submission…");
      const hash = await signer.sendTransaction({
        ...transaction,
        chain: client.chain
      });
      setPhase("Waiting for confirmation…");
      const tracked = tracker.add(hash, {
        to,
        data,
        value: value.toString(),
        actionKey: `grade:${fresh.tokenId}`,
        label: `Submit card #${fresh.tokenId}`
      });
      setReview(null);
      const receipt = await tracker.wait(tracked.id, (value) => {
        if (generation.current === id) setPhase(value);
      });
      guard(id, account);
      const event = parseEventLogs({
        abi: portalGradingAbi,
        logs: receipt.logs,
        eventName: "GradingRequested"
      }).find(
        (log) =>
          log.address.toLowerCase() ===
            fresh.deployment.grading.toLowerCase() &&
          log.args.submitter?.toLowerCase() === account.toLowerCase() &&
          log.args.spellCommitment === commitment &&
          log.args.tokenId?.toString() === fresh.tokenId
      );
      if (receipt.status !== "success" || event?.args.requestId === undefined)
        throw new Error(
          "The submission was not accepted. Please check your wallet transaction."
        );
      setSubmitted({
        tokenId: fresh.tokenId,
        requestId: event.args.requestId.toString(),
        hash: receipt.transactionHash
      });
      setReview(null);
      await queries.invalidateQueries({ queryKey: ["portals"] });
    });
  }

  async function send(
    to: Address,
    data: Hex,
    value = 0n,
    intent?: {
      actionKey: string;
      validate: () => Promise<void>;
      onWalletRequest: () => void;
      onWalletRejected: () => void;
      onSubmitted: (hash: Hex) => void;
    },
    randomnessFees?: PortalRandomnessFees
  ) {
    return perform(async () => {
      const { account, client, signer, status } = await checkedContracts();
      const id = generation.current;
      if (
        ![
          status.deployment.collection,
          status.deployment.registry,
          status.deployment.grading
        ].some((a) => a.toLowerCase() === to.toLowerCase())
      )
        throw new Error("Unrecognized portal contract.");
      if (!tracker) throw new Error("Transaction tracking is unavailable.");
      const actionKey =
        intent?.actionKey ?? `${to.toLowerCase()}:${keccak256(data)}`;
      tracker.assertAvailable(actionKey);
      const decoded = decodeFunctionData({
        abi: [
          ...portalCollectionAbi,
          ...portalRegistryAbi,
          ...portalGradingAbi
        ],
        data
      });
      const labels: Record<string, string> = {
        configureKind: "Configure portal kind",
        mintBatch: "Commit portal mint",
        finishMint: "Deliver portal NFTs",
        setPaymentPolicy: "Update future portal fees",
        requestRotation: "Request next portal",
        activateNext: "Activate next portal"
      };
      const needsRandomness =
        decoded.functionName === "mintBatch" ||
        decoded.functionName === "requestRotation";
      if (needsRandomness && !randomnessFees)
        throw new Error("Refresh the randomness fee before signing.");
      const request = randomnessFees
        ? await preparePortalRandomnessSend(
            client,
            { account, to, data, value },
            randomnessFees
          )
        : { account, to, data, value };
      if (intent) await intent.validate();
      guard(id, account);
      tracker.assertAvailable(actionKey);
      setPhase("Confirm in your wallet…");
      intent?.onWalletRequest();
      let hash: Hex;
      try {
        hash = await signer.sendTransaction({
          ...request,
          chain: client.chain
        });
      } catch (error) {
        const rejected =
          error instanceof BaseError &&
          error.walk((cause) => cause instanceof UserRejectedRequestError);
        const cancelled =
          rejected instanceof UserRejectedRequestError ||
          (error as { code?: unknown })?.code === 4001;
        if (cancelled) intent?.onWalletRejected();
        else if (intent)
          throw new Error(
            "The wallet did not return a transaction hash. The batch is saved; check its status before continuing."
          );
        throw error;
      }
      setPhase("Waiting for confirmation…");
      const tracked = tracker.add(hash, {
        to,
        data,
        value: value.toString(),
        actionKey,
        label: labels[decoded.functionName] ?? "Portal administration"
      });
      intent?.onSubmitted(hash);
      const receipt = await tracker.wait(tracked.id, (value) => {
        if (generation.current === id) setPhase(value);
      });
      guard(id, account);
      if (receipt.status !== "success")
        throw new Error("The portal transaction did not complete.");
      await queries.invalidateQueries({ queryKey: ["portals"] });
      return receipt;
    });
  }
  async function rotate() {
    if (!status || !client) return;
    if (status.rotation.canActivate)
      return send(
        status.deployment.registry as Address,
        encodeFunctionData({
          abi: portalRegistryAbi,
          functionName: "activateNext"
        })
      );
    if (status.rotation.requestId !== "0") {
      setError("A portal refill is already being prepared.");
      return;
    }
    try {
      const { maximum, fees } = await preparePortalRandomness(
        client,
        status.deployment.registry as Address
      );
      return send(
        status.deployment.registry as Address,
        encodeFunctionData({
          abi: portalRegistryAbi,
          functionName: "requestRotation",
          args: [maximum]
        }),
        maximum,
        undefined,
        fees
      );
    } catch {
      setError("Could not estimate the portal refill fee.");
    }
  }
  return {
    address,
    isConnected,
    chainId,
    client,
    phase,
    busy: phase !== "idle",
    error,
    review,
    approvalHash,
    selectPayment: (payment: "usdc" | "eth") => {
      if (review && !busy.current && (payment === "usdc" || review.eth)) {
        setReview({ ...review, payment });
        setError(null);
      }
    },
    submitted,
    prepare,
    confirm,
    send,
    rotate,
    dismiss: () => {
      if (!busy.current) {
        setReview(null);
        setError(null);
      }
    },
    clearError: () => setError(null)
  };
}
