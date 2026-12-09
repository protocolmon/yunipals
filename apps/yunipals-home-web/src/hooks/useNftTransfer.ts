import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import {
  BaseError,
  erc721Abi,
  isAddressEqual,
  type Address,
  type Hex
} from "viem";

import { boosterQueryKey } from "@/lib/boosters";
import {
  confirmedNftTransfer,
  transferRecipient,
  type NftTransfer
} from "@/lib/nftTransfer";

const CHAIN_ID = 8453;
const ownerKey = (collection: string, tokenId: string) =>
  ["nft-owner", CHAIN_ID, collection.toLowerCase(), tokenId] as const;

export function useNftOwner(
  collection: string,
  tokenId: string,
  enabled: boolean
) {
  const client = usePublicClient({ chainId: CHAIN_ID });
  return useQuery({
    queryKey: ownerKey(collection, tokenId),
    enabled: enabled && Boolean(client),
    queryFn: () =>
      client!.readContract({
        address: collection as Address,
        abi: erc721Abi,
        functionName: "ownerOf",
        args: [BigInt(tokenId)]
      }),
    refetchInterval: 10_000
  });
}

type Phase = "idle" | "checking" | "review" | "signing" | "pending" | "success";

export function useNftTransfer(collection: Address, tokenId: string) {
  const { address, chainId } = useAccount();
  const client = usePublicClient({ chainId: CHAIN_ID });
  const { data: wallet } = useWalletClient();
  const queries = useQueryClient();
  const [phase, setPhase] = useState<Phase>("idle");
  const [review, setReview] = useState<NftTransfer | null>(null);
  const [hash, setHash] = useState<Hex | null>(null);
  const [error, setError] = useState<string | null>(null);
  const locked = useRef(false);
  const mounted = useRef(true);
  const latest = useRef({ address, chainId, wallet });
  latest.current = { address, chainId, wallet };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const busy =
    phase === "checking" || phase === "signing" || phase === "pending";
  const walletMatches = Boolean(
    review &&
      address &&
      chainId === CHAIN_ID &&
      isAddressEqual(address, review.sender)
  );

  function fail(cause: unknown) {
    setError(
      cause instanceof BaseError
        ? cause.shortMessage
        : cause instanceof Error
          ? cause.message
          : "Transfer unavailable. Please try again."
    );
  }

  async function checkedWallet(sender: Address) {
    const current = latest.current;
    if (
      !mounted.current ||
      !client ||
      !current.wallet ||
      current.chainId !== CHAIN_ID ||
      !current.address ||
      !isAddressEqual(current.address, sender)
    )
      throw new Error(
        "Your wallet changed. Connect the owner on Base and review again."
      );
    const [actualChain, accounts] = await Promise.all([
      current.wallet.getChainId(),
      current.wallet.getAddresses()
    ]);
    if (
      !mounted.current ||
      actualChain !== CHAIN_ID ||
      !accounts[0] ||
      !isAddressEqual(accounts[0], sender) ||
      latest.current.wallet !== current.wallet ||
      latest.current.chainId !== CHAIN_ID ||
      latest.current.address !== current.address
    )
      throw new Error(
        "Your wallet changed. Connect the owner on Base and review again."
      );
    return current.wallet;
  }

  async function simulate(transfer: NftTransfer) {
    if (!client) throw new Error("Base connection is unavailable. Try again.");
    const owner = await client.readContract({
      address: collection,
      abi: erc721Abi,
      functionName: "ownerOf",
      args: [BigInt(tokenId)]
    });
    if (!isAddressEqual(owner, transfer.sender))
      throw new Error(
        "This wallet no longer owns this Yunipal. Refresh the page to see its current owner."
      );
    return client.simulateContract({
      address: collection,
      abi: erc721Abi,
      functionName: "safeTransferFrom",
      args: [transfer.sender, transfer.recipient, BigInt(tokenId)],
      account: transfer.sender
    });
  }

  async function prepare(input: string) {
    if (locked.current || hash) return;
    locked.current = true;
    setError(null);
    setReview(null);
    setPhase("checking");
    try {
      if (!address)
        throw new Error("Connect the wallet that owns this Yunipal.");
      const transfer = {
        collection,
        tokenId,
        sender: address,
        recipient: transferRecipient(input, address, collection)
      };
      await checkedWallet(address);
      await simulate(transfer);
      await checkedWallet(address);
      setReview(transfer);
      setPhase("review");
    } catch (cause) {
      fail(cause);
      setPhase("idle");
    } finally {
      locked.current = false;
    }
  }

  async function track(submitted: Hex, transfer: NftTransfer) {
    if (!client)
      throw new Error(
        "Base connection is unavailable. Check the transaction status again."
      );
    setPhase("pending");
    const receipt = await client.waitForTransactionReceipt({
      hash: submitted,
      onReplaced: ({ transactionReceipt }) =>
        setHash(transactionReceipt.transactionHash)
    });
    setHash(receipt.transactionHash);
    if (!confirmedNftTransfer(receipt, transfer)) {
      setHash(null);
      setReview(null);
      throw new Error(
        receipt.status === "reverted"
          ? "Transfer reverted. Your Yunipal was not sent."
          : "This transaction did not transfer your Yunipal to the reviewed recipient. Review again before retrying."
      );
    }
    // Cancel older reads so a response started before confirmation cannot restore the old owner.
    await queries.cancelQueries({ queryKey: ownerKey(collection, tokenId) });
    queries.setQueryData(ownerKey(collection, tokenId), transfer.recipient);
    void queries.invalidateQueries({ queryKey: boosterQueryKey });
    void queries.invalidateQueries({ queryKey: ownerKey(collection, tokenId) });
    setPhase("success");
  }

  async function confirm() {
    if (locked.current || !review || hash) return;
    locked.current = true;
    setError(null);
    setPhase("signing");
    try {
      await checkedWallet(review.sender);
      const { request } = await simulate(review);
      const currentWallet = await checkedWallet(review.sender);
      const submitted = await currentWallet.writeContract({
        ...request,
        chain: client!.chain,
        account: review.sender
      });
      setHash(submitted);
      await track(submitted, review);
    } catch (cause) {
      fail(cause);
      setPhase("review");
    } finally {
      locked.current = false;
    }
  }

  async function refreshStatus() {
    if (locked.current || !hash || !review) return;
    locked.current = true;
    setError(null);
    try {
      await track(hash, review);
    } catch (cause) {
      fail(cause);
      setPhase("review");
    } finally {
      locked.current = false;
    }
  }

  function reset() {
    if (locked.current || (hash && phase !== "success")) return;
    setReview(null);
    setHash(null);
    setError(null);
    setPhase("idle");
  }

  return {
    phase,
    review,
    hash,
    error,
    busy,
    walletMatches,
    prepare,
    confirm,
    refreshStatus,
    reset
  };
}
