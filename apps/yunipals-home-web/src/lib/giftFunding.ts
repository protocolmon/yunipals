import { formatEther, formatUnits } from "viem";

// Creation fees are paid separately from the funds sent with the gift.
export const giftFunding = { usdc: 1_000_000n, eth: 500_000_000_000_000n } as const;

export function giftShortfall(
  config: { chainId: number; usdc: string },
  usdc: bigint,
  eth: bigint
) {
  const missing = [];
  if (usdc < giftFunding.usdc)
    missing.push(`${formatUnits(giftFunding.usdc - usdc, 6)} USDC`);
  if (eth < giftFunding.eth)
    missing.push(`${formatEther(giftFunding.eth - eth)} ETH`);
  if (!missing.length) return null;

  return {
    message: `You need ${missing.join(" and ")} more for this gift, plus ETH for transaction fees.`,
    // Don't direct a test deployment or a different stablecoin to native Base USDC.
    showUsdcRoutes:
      config.chainId === 8453 &&
      config.usdc.toLowerCase() ===
        "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" &&
      usdc < giftFunding.usdc &&
      eth > giftFunding.eth
  };
}
