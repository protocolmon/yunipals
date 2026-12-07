import type { ArenaConfig } from "./arenaLive";

type PaymentObservation = {
  state: "ready" | "updating";
  contract: string;
  tournamentId: string;
  indexedBlock: string;
  expiresAt: number;
  allowance: string;
  usdcBalance: string;
  nativeBalance: string;
  firstEntry: boolean;
  value: string;
  maxFeePerGas: string;
  maxPriorityFeePerGas: string;
};

/** No RPC fallback. The server asynchronously observes prerequisites through the indexer. */
export async function readArenaJoinPayment(
  request: <T>(path: string, body?: unknown) => Promise<T>,
  config: ArenaConfig,
  id: string,
  minimumBlock = "0"
) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const value = await request<PaymentObservation>("/payment", {
      tournamentId: id,
      minimumBlock
    });
    if (value.state === "ready" && value.expiresAt > Date.now()) {
      if (
        value.contract.toLowerCase() !== config.contract.toLowerCase() ||
        value.tournamentId !== id ||
        BigInt(value.indexedBlock) < BigInt(minimumBlock)
      )
        throw new Error("Payment observation belongs to another action.");
      const numbers = [
        value.allowance,
        value.usdcBalance,
        value.nativeBalance,
        value.value,
        value.maxFeePerGas,
        value.maxPriorityFeePerGas
      ];
      if (numbers.some((number) => !/^(0|[1-9][0-9]*)$/.test(number)))
        throw new Error("Invalid indexed payment observation.");
      return {
        firstEntry: value.firstEntry,
        value: BigInt(value.value),
        allowance: BigInt(value.allowance),
        usdcBalance: BigInt(value.usdcBalance),
        nativeBalance: BigInt(value.nativeBalance),
        fees: {
          maxFeePerGas: BigInt(value.maxFeePerGas),
          maxPriorityFeePerGas: BigInt(value.maxPriorityFeePerGas)
        }
      };
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(
    "The indexer is updating your payment details. Please try again; no new payment was submitted."
  );
}
