import { parseAbi, type Address, type PublicClient } from "viem";
import type { BoosterMonster } from "@protopals/yunipals-market-core/boosters";

const pickerAbi = parseAbi([
  "function validCard(uint256 tokenId) view returns (bool)",
  "function matches(uint256 portalId, uint256 tokenId) view returns (bool)",
  "function pendingRequest(uint256 tokenId) view returns (uint256)",
  "function historyCount(uint256 tokenId) view returns (uint256)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function tokenURI(uint256 tokenId) view returns (string)"
]);

/** Select a deep-linked card from current chain state, without waiting for ownership indexing. */
export async function loadPreferredPortalCard(
  client: Pick<PublicClient, "getBlockNumber" | "multicall">,
  context: Pick<PortalCardContext, "cards" | "grading" | "owner">,
  tokenId: string
) {
  const blockNumber = await client.getBlockNumber();
  const args = [BigInt(tokenId)] as const;
  const [valid, pending, owner, grades, metadataUri] = await client.multicall({
    blockNumber,
    allowFailure: false,
    contracts: [
      {
        address: context.grading,
        abi: pickerAbi,
        functionName: "validCard",
        args
      },
      {
        address: context.grading,
        abi: pickerAbi,
        functionName: "pendingRequest",
        args
      },
      { address: context.cards, abi: pickerAbi, functionName: "ownerOf", args },
      {
        address: context.grading,
        abi: pickerAbi,
        functionName: "historyCount",
        args
      },
      { address: context.cards, abi: pickerAbi, functionName: "tokenURI", args }
    ]
  });
  if (owner.toLowerCase() !== context.owner.toLowerCase())
    throw new Error(
      "Connect the wallet that received this card, or choose another card."
    );
  if (!valid || pending !== 0n || grades !== 0n)
    throw new Error(
      "This card is already graded, busy or unavailable. Choose another card."
    );
  return { tokenId, metadataUri, name: "Yunipal" };
}

type PortalCardContext = {
  cards: Address;
  grading: Address;
  portalId: string;
  owner: Address;
  purpose?: "match" | "random" | "gift";
};

/** Use the contract's complete gate rules, including card facts and pack type. */
export async function eligiblePortalCards(
  client: Pick<PublicClient, "getBlockNumber" | "multicall">,
  context: PortalCardContext,
  cards: BoosterMonster[]
) {
  const candidates = cards.filter(
    (card) =>
      !card.burned &&
      card.collection.toLowerCase() === context.cards.toLowerCase() &&
      card.owner.toLowerCase() === context.owner.toLowerCase()
  );
  if (!candidates.length) return [];
  const blockNumber = await client.getBlockNumber();
  const checks: readonly { status: string; result?: unknown }[] =
    await client.multicall({
      blockNumber,
      allowFailure: true,
      contracts: candidates.flatMap((card) => [
        {
          address: context.grading,
          abi: pickerAbi,
          functionName:
            context.purpose && context.purpose !== "match"
              ? "validCard"
              : "matches",
          args:
            context.purpose && context.purpose !== "match"
              ? [BigInt(card.tokenId)]
              : [BigInt(context.portalId), BigInt(card.tokenId)]
        },
        {
          address: context.grading,
          abi: pickerAbi,
          functionName: "pendingRequest",
          args: [BigInt(card.tokenId)]
        },
        {
          address: context.cards,
          abi: pickerAbi,
          functionName: "ownerOf",
          args: [BigInt(card.tokenId)]
        },
        {
          address: context.grading,
          abi: pickerAbi,
          functionName: "historyCount",
          args: [BigInt(card.tokenId)]
        }
      ])
    });
  // An unavailable check must never turn into an eligible card or an empty wallet.
  if (
    checks.length !== candidates.length * 4 ||
    checks.some((check) => check.status !== "success")
  )
    throw new Error("Could not check your cards. Please try again.");
  return candidates.filter((_, index) => {
    const [matches, pending, owner, completedGrades] = checks.slice(
      index * 4,
      index * 4 + 4
    );
    return (
      matches.result === true &&
      pending.result === 0n &&
      completedGrades.result === 0n &&
      typeof owner.result === "string" &&
      owner.result.toLowerCase() === context.owner.toLowerCase()
    );
  });
}

/** Recheck immediately before approvals and again before wrapping the card. */
export async function assertGiftCardUngraded(
  client: Pick<PublicClient, "readContract">,
  grading: Address,
  tokenId: string
) {
  const count = await client.readContract({
    address: grading,
    abi: pickerAbi,
    functionName: "historyCount",
    args: [BigInt(tokenId)]
  });
  if (count !== 0n)
    throw new Error(
      "Already graded cards cannot be used to create grading gifts. Choose an ungraded card."
    );
}
