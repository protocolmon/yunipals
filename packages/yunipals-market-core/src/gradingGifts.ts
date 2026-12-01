import type { Address } from "viem";

export const giftLinkLifetime = 365 * 24 * 60 * 60;
export function giftClaimSigningData(input: {
  chainId: number;
  escrow: Address;
  giftId: bigint;
  version: bigint;
  recipient: Address;
  open: boolean;
  deadline: bigint;
}) {
  const { chainId, escrow, ...message } = input;
  return {
    domain: {
      name: "YunipalsGiftLinks",
      version: "1",
      chainId,
      verifyingContract: escrow
    },
    primaryType: "ClaimGift" as const,
    types: {
      ClaimGift: [
        { name: "giftId", type: "uint256" },
        { name: "version", type: "uint256" },
        { name: "recipient", type: "address" },
        { name: "open", type: "bool" },
        { name: "deadline", type: "uint64" }
      ]
    },
    message
  } as const;
}
export function giftOpenSigningData(input: {
  chainId: number;
  gifts: Address;
  giftId: bigint;
  owner: Address;
  recipient: Address;
  nonce: bigint;
  deadline: bigint;
}) {
  const { chainId, gifts, ...message } = input;
  return {
    domain: {
      name: "YunipalsGradingGifts",
      version: "1",
      chainId,
      verifyingContract: gifts
    },
    primaryType: "OpenGift" as const,
    types: {
      OpenGift: [
        { name: "giftId", type: "uint256" },
        { name: "owner", type: "address" },
        { name: "recipient", type: "address" },
        { name: "nonce", type: "uint256" },
        { name: "deadline", type: "uint64" }
      ]
    },
    message
  } as const;
}
