import {
  BaseError,
  ContractFunctionRevertedError,
  encodeFunctionData,
  formatEther,
  parseAbi,
  type Address,
  type Hex,
  type PublicClient
} from "viem";
import { estimateL1Fee } from "viem/op-stack";
import {
  boosterPacksAbi,
  packRegistryAbi,
  yunipalMonstersAbi
} from "@protopals/yunipals-market-core/boosterAbi";
import {
  boosterBatchSize,
  type BoosterOriginal
} from "@protopals/yunipals-market-core/boosters";

// Some wallets accept at most ten calls, even when atomic batching is supported.
export const dailyWalletCallLimit = 10;

export function dailyWalletBatches<T>(calls: readonly T[]): T[][] {
  const groups: T[][] = [];
  for (let offset = 0; offset < calls.length; offset += dailyWalletCallLimit)
    groups.push(calls.slice(offset, offset + dailyWalletCallLimit));
  return groups;
}

type DailyTransaction = {
  to: Address;
  data: Hex;
  value: bigint;
  networkFee: bigint;
};

export function dailyOpeningGroups(review: {
  calls: DailyTransaction[];
  nativeTransactions: DailyTransaction[];
  atomic: boolean;
}): DailyTransaction[][] {
  if (review.nativeTransactions.length)
    return review.nativeTransactions.map((transaction) => [transaction]);
  return review.atomic
    ? dailyWalletBatches(review.calls)
    : review.calls.map((call) => [call]);
}

export function dailyOpeningRequiredBalance(
  calls: readonly Pick<DailyTransaction, "value" | "networkFee">[]
) {
  return calls.reduce(
    (total, call) => total + call.value + call.networkFee,
    0n
  );
}

export function assertDailyOpeningBalance(balance: bigint, required: bigint) {
  if (balance < required)
    throw new Error(
      `The next transaction needs an estimated ${formatEther(required)} ETH, including fee reserves. Your balance is ${formatEther(balance)} ETH. Refresh remaining cards or choose Review one at a time.`
    );
}

export function dailyClaimErrorMessage(cause: unknown): string {
  let current = cause;
  const seen = new Set<object>();
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    if (
      "message" in current &&
      typeof current.message === "string" &&
      /VRF price exceeds budget/i.test(current.message)
    )
      return "The randomness fee increased beyond your reviewed maximum. Refresh remaining cards for a new fee review, or choose Review one at a time.";
    if ("code" in current && current.code === 5740)
      return "Your wallet rejected this bundle as too large (5740). Refresh remaining cards and choose Review one at a time. Submitted openings remain saved.";
    if ("code" in current && current.code === 4001)
      return "Cancelled in your wallet. Cards already submitted remain saved.";
    current = "cause" in current ? current.cause : undefined;
  }
  const message =
    cause instanceof BaseError
      ? cause.shortMessage
      : cause instanceof Error
        ? cause.message
        : "Could not open your daily cards.";
  return /user rejected|user denied/i.test(message)
    ? "Cancelled in your wallet. Cards already submitted remain saved."
    : message.slice(0, 400);
}

// wallet_sendCalls does not accept our EIP-1559 fee caps. Wallets may use a
// higher priority fee than the RPC estimate, and VRF is priced at tx.gasprice.
// Use twice the larger of that estimate and the median recent 95th-percentile
// gas price. The median avoids reserving excessive ETH for one outlier block.
// This is a finite, reviewed reserve, not a guarantee for arbitrary wallet fees.
export async function dailyWalletGasPrice(
  client: Pick<PublicClient, "getFeeHistory">,
  estimatedMaxFeePerGas: bigint
) {
  try {
    const history = await client.getFeeHistory({
      blockCount: 20,
      blockTag: "latest",
      rewardPercentiles: [95]
    });
    const prices = (history.reward ?? []).flatMap((reward, index) => {
      const base = history.baseFeePerGas[index];
      return base !== undefined && reward[0] !== undefined
        ? [base + reward[0]]
        : [];
    });
    if (!prices.length) throw new Error("Missing recent fees");
    prices.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const recent = prices[Math.floor(prices.length / 2)];
    return (
      2n * (recent > estimatedMaxFeePerGas ? recent : estimatedMaxFeePerGas)
    );
  } catch {
    throw new Error(
      "Could not check wallet bundle fees. Refresh remaining cards or choose Review one at a time."
    );
  }
}

export const dailyClaimManyAbi = parseAbi([
  "function MAX_CLAIM_ORIGINALS() view returns(uint32)",
  "function claimMany(uint256[] originalIds,uint32[] quantities,uint256 maxTotalVrfPrice,uint256 deadline) payable returns(uint256[] requestIds)"
]);

export type DailyClaim = { original: BoosterOriginal; quantity: number };
export type DailyDeployment = {
  engine: Address;
  monsters: Address;
  registry: Address;
};

export function dailyClaimPlan(
  originals: BoosterOriginal[],
  account: string,
  deployment: DailyDeployment,
  now: bigint
): DailyClaim[] {
  const seen = new Set<string>();
  return originals.flatMap((original) => {
    if (
      original.owner.toLowerCase() !== account.toLowerCase() ||
      original.collection.toLowerCase() !== deployment.monsters.toLowerCase() ||
      original.engine.toLowerCase() !== deployment.engine.toLowerCase() ||
      seen.has(original.tokenId)
    )
      return [];
    seen.add(original.tokenId);
    const quantity = Math.min(7, boosterBatchSize(original, now));
    return quantity > 0 ? [{ original, quantity }] : [];
  });
}

// Fetch every page before showing a total. A partial response must never be
// presented as all of the wallet's originals.
export async function allDailyOriginals(
  fetchPage: (
    cursor: string | null
  ) => Promise<{ items: BoosterOriginal[]; nextCursor?: string | null }>
) {
  const items: BoosterOriginal[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  do {
    const page = await fetchPage(cursor);
    items.push(...page.items);
    cursor = page.nextCursor ?? null;
    if (cursor && seen.has(cursor))
      throw new Error("Could not load all your originals. Try again.");
    if (cursor) seen.add(cursor);
  } while (cursor);
  return items;
}

// claimable counts credits even while the collection has locked the original.
// Multicall preserves the custom revert data that some RPCs omit from eth_call.
// Only a decoded reservation may remove a card. Older collections and other
// failures still go through the full owner simulation below.
export async function reservedDailyOriginals(
  client: Pick<PublicClient, "multicall">,
  monsters: Address,
  account: Address,
  ids: string[]
) {
  const reserved = new Set<string>();
  if (!ids.length) return reserved;
  const results = await client.multicall({
    allowFailure: true,
    contracts: ids.map((id) => ({
      address: monsters,
      abi: yunipalMonstersAbi,
      functionName: "assertClaimAvailable" as const,
      args: [BigInt(id), account] as const
    }))
  });
  results.forEach((result, index) => {
    if (result.status !== "failure" || !(result.error instanceof BaseError))
      return;
    const revert = result.error.walk(
      (cause) => cause instanceof ContractFunctionRevertedError
    );
    if (
      revert instanceof ContractFunctionRevertedError &&
      revert.data?.errorName === "OriginalReserved"
    )
      reserved.add(ids[index]);
  });
  return reserved;
}

export function reservationNotice(ids: string[]) {
  const labels = ids.map((id) => `#${id}`).join(", ");
  return ids.length === 1
    ? `Original ${labels} is reserved and cannot open daily cards until released.`
    : `Originals ${labels} are reserved and cannot open daily cards until released.`;
}

export async function quoteDailyClaims(
  client: PublicClient,
  account: Address,
  deployment: DailyDeployment,
  candidates: DailyClaim[],
  walletBatch = false,
  onProgress?: (done: number, total: number) => void
) {
  const expiresAt = Date.now() + 600_000;
  const [fees, block, nativeLimit, reserved] = await Promise.all([
    client.estimateFeesPerGas(),
    client.getBlock({ blockTag: "latest" }),
    client
      .readContract({
        address: deployment.engine,
        abi: dailyClaimManyAbi,
        functionName: "MAX_CLAIM_ORIGINALS"
      })
      .catch(() => 0),
    reservedDailyOriginals(
      client,
      deployment.monsters,
      account,
      candidates.map(({ original }) => original.tokenId)
    )
  ]);
  const reservedIds = [...reserved];
  const claims = candidates.filter(
    ({ original }) => !reserved.has(original.tokenId)
  );
  if (!claims.length && reserved.size)
    throw new Error(reservationNotice(reservedIds));
  const native = nativeLimit > 0 && nativeLimit <= 20;
  const atomic = walletBatch && !native && claims.length > 1;
  const randomnessGasPrice = atomic
    ? await dailyWalletGasPrice(client, fees.maxFeePerGas)
    : fees.maxFeePerGas;
  // Simulate at the reserve's full gas price, not the lower RPC suggestion.
  const simulationFees = atomic
    ? {
        maxFeePerGas: randomnessGasPrice,
        maxPriorityFeePerGas: randomnessGasPrice
      }
    : fees;
  const deadline = block.timestamp + 600n;
  // These reads are identical for the same pack and quantity within this
  // review. Share their promises, including between concurrent originals.
  const readPack = async (packTypeId: bigint) => {
    const pack = await client.readContract({
      address: deployment.registry,
      abi: packRegistryAbi,
      functionName: "getPack",
      args: [packTypeId]
    });
    if (
      !pack.active ||
      pack.rules.engine.toLowerCase() !== deployment.engine.toLowerCase()
    )
      throw new Error(
        "One of these packs is unavailable. Refresh your daily cards."
      );
    return pack.rules.maxBatch;
  };
  const packs = new Map<bigint, Promise<number>>();
  const prices = new Map<string, Promise<bigint>>();
  async function prepareClaim(claim: DailyClaim) {
    const packTypeId = BigInt(claim.original.pack.packTypeId);
    const packLimit = packs.get(packTypeId) ?? readPack(packTypeId);
    packs.set(packTypeId, packLimit);
    const [maxBatch, available] = await Promise.all([
      packLimit,
      client.readContract({
        address: deployment.engine,
        abi: boosterPacksAbi,
        functionName: "claimable",
        args: [BigInt(claim.original.tokenId)]
      })
    ]);
    const quantity = Math.min(claim.quantity, Number(available), maxBatch);
    if (quantity < 1) return null;
    const key = `${packTypeId}:${quantity}`;
    const price =
      prices.get(key) ??
      client
        .readContract({
          address: deployment.engine,
          abi: boosterPacksAbi,
          functionName: "quote",
          args: [packTypeId, quantity, randomnessGasPrice]
        })
        .then(([amount]) => amount);
    prices.set(key, price);
    const vrfPrice = await price;
    const value = vrfPrice + vrfPrice / 10n + 1n;
    const data = encodeFunctionData({
      abi: boosterPacksAbi,
      functionName: "claim",
      args: [BigInt(claim.original.tokenId), quantity, value, deadline]
    });
    const transaction = {
      account,
      to: deployment.engine,
      data,
      value,
      ...simulationFees
    };
    await client.call(transaction);
    const gas = ((await client.estimateGas(transaction)) * 120n) / 100n;
    const networkFee =
      gas * randomnessGasPrice +
      (await estimateL1Fee(client, {
        ...transaction,
        gas,
        chain: client.chain
      }));
    return {
      ...claim,
      quantity,
      to: deployment.engine,
      data,
      value,
      gas,
      vrfPrice,
      networkFee
    };
  }
  // Limit concurrent work while retaining an owner simulation and an exact
  // fee estimate per original. Keep review and submission order stable.
  const calls = [];
  const chunkSize = 4;
  for (let offset = 0; offset < claims.length; offset += chunkSize) {
    onProgress?.(offset, claims.length);
    const chunk = claims.slice(offset, offset + chunkSize);
    const prepared = await Promise.all(chunk.map(prepareClaim));
    for (const call of prepared) if (call) calls.push(call);
  }
  if (!calls.length)
    throw new Error(
      reserved.size
        ? reservationNotice(reservedIds)
        : "No daily cards are ready to open. Pending cards must finish first."
    );
  const value = calls.reduce((total, call) => total + call.value, 0n);
  let networkFee = calls.reduce((total, call) => total + call.networkFee, 0n);
  const nativeTransactions = [];
  if (native) {
    for (let offset = 0; offset < calls.length; offset += nativeLimit) {
      const group = calls.slice(offset, offset + nativeLimit);
      const value = group.reduce((total, call) => total + call.value, 0n);
      const data = encodeFunctionData({
        abi: dailyClaimManyAbi,
        functionName: "claimMany",
        args: [
          group.map((call) => BigInt(call.original.tokenId)),
          group.map((call) => call.quantity),
          value,
          deadline
        ]
      });
      const transaction = {
        account,
        to: deployment.engine,
        data,
        value,
        ...fees
      };
      await client.call(transaction);
      const gas = ((await client.estimateGas(transaction)) * 120n) / 100n;
      const networkFee =
        gas * fees.maxFeePerGas +
        (await estimateL1Fee(client, {
          ...transaction,
          gas,
          chain: client.chain
        }));
      nativeTransactions.push({
        to: deployment.engine,
        data,
        value,
        gas,
        networkFee
      });
    }
    networkFee = nativeTransactions.reduce(
      (total, transaction) => total + transaction.networkFee,
      0n
    );
  }
  // Only the next transaction must be funded upfront. Later transactions are
  // checked again after confirmation, when unused reserves have been refunded.
  const requiredBalance = dailyOpeningRequiredBalance(
    dailyOpeningGroups({ calls, nativeTransactions, atomic })[0]
  );
  assertDailyOpeningBalance(
    await client.getBalance({ address: account }),
    requiredBalance
  );
  return {
    calls,
    reservedIds,
    value,
    networkFee,
    requiredBalance,
    fees,
    simulationFees,
    randomnessGasPrice,
    atomic,
    expiresAt,
    nativeTransactions,
    nativeLimit
  };
}
