import { type Address, type Hex, type PublicClient } from "viem";
import { estimateL1Fee } from "viem/op-stack";
import {
  portalEthPaymentAbi,
  portalGradingAbi
} from "@protopals/yunipals-market-core/portalAbi";
import { environment } from "@/environment";
import {
  baseEthRoutes,
  boosterEthAddress,
  ethSwapMaximum,
  quoterAbi
} from "./boosterEth";
import {
  portalDeploymentMatches,
  portalSpellFee,
  type PortalQuote
} from "./portals";

export type PortalEthQuote = {
  adapter: Address;
  amount: bigint;
  poolFee: number;
  price: bigint;
  maximum: bigint;
  deadline: number;
};

async function checkAdapter(
  client: PublicClient,
  quote: PortalQuote,
  adapter: Address
) {
  const grading = quote.deployment.grading as Address;
  const expected = {
    grading,
    usdc: quote.deployment.usdc,
    weth: baseEthRoutes.weth,
    router: baseEthRoutes.v3Router
  };
  const keys = ["grading", "usdc", "weth", "router"] as const;
  const [chain, version, role, token, ...values] = await Promise.all([
    client.getChainId(),
    client.readContract({
      address: adapter,
      abi: portalEthPaymentAbi,
      functionName: "VERSION"
    }),
    client.readContract({
      address: grading,
      abi: portalGradingAbi,
      functionName: "PAYMENT_ADAPTER_ROLE"
    }),
    client.readContract({
      address: grading,
      abi: portalGradingAbi,
      functionName: "usdc"
    }),
    ...keys.map((functionName) =>
      client.readContract({
        address: adapter,
        abi: portalEthPaymentAbi,
        functionName
      })
    )
  ]);
  if (
    chain !== 8453 ||
    !portalDeploymentMatches(quote) ||
    quote.deployment.chainId !== chain ||
    adapter !== boosterEthAddress(environment.portalEthAdapter) ||
    version !== 1n ||
    token.toLowerCase() !== expected.usdc.toLowerCase() ||
    keys.some(
      (key, i) => values[i].toLowerCase() !== expected[key].toLowerCase()
    ) ||
    !(await client.readContract({
      address: grading,
      abi: portalGradingAbi,
      functionName: "hasRole",
      args: [role, adapter]
    }))
  )
    throw new Error(
      "ETH checkout is unavailable. Please review your payment again."
    );
}

async function poolPrice(
  client: PublicClient,
  tokenOut: Address,
  amount: bigint,
  fee: number
) {
  const { result } = await client.simulateContract({
    address: baseEthRoutes.quoter,
    abi: quoterAbi,
    functionName: "quoteExactOutputSingle",
    args: [
      {
        tokenIn: baseEthRoutes.weth,
        tokenOut,
        amount,
        fee,
        sqrtPriceLimitX96: 0n
      }
    ]
  });
  return result[0];
}

export async function quotePortalEth(
  client: PublicClient,
  quote: PortalQuote
): Promise<PortalEthQuote | null> {
  const adapter = boosterEthAddress(environment.portalEthAdapter);
  const amount = portalSpellFee(quote);
  if (!adapter || quote.deployment.chainId !== 8453 || !amount) return null;
  // A slow quoter must not hold up the USDC payment screen indefinitely.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      bestQuote(client, quote, adapter, amount),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 6000);
      })
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function bestQuote(
  client: PublicClient,
  quote: PortalQuote,
  adapter: Address,
  amount: bigint
) {
  await checkAdapter(client, quote, adapter);
  const deadline = Math.min(quote.now + 180, Number(quote.round.endsAt));
  const results = await Promise.allSettled(
    [100, 500].map(async (poolFee) => {
      const price = await poolPrice(
        client,
        quote.deployment.usdc as Address,
        amount,
        poolFee
      );
      return {
        adapter,
        amount,
        poolFee,
        price,
        maximum: ethSwapMaximum(price),
        deadline
      };
    })
  );
  const quotes = results.flatMap((r) =>
    r.status === "fulfilled" ? [r.value] : []
  );
  return (
    quotes.sort((a, b) =>
      a.price < b.price ? -1 : a.price > b.price ? 1 : 0
    )[0] ?? null
  );
}

export async function checkPortalEth(
  client: PublicClient,
  account: Address,
  fresh: PortalQuote,
  eth: PortalEthQuote
) {
  const [balance, price] = await Promise.all([
    client.getBalance({ address: account }),
    poolPrice(
      client,
      fresh.deployment.usdc as Address,
      eth.amount,
      eth.poolFee
    ),
    checkAdapter(client, fresh, eth.adapter)
  ]);
  if (
    fresh.now >= eth.deadline ||
    eth.amount !== portalSpellFee(fresh) ||
    price <= 0n ||
    price > eth.maximum
  )
    throw new Error("The ETH price changed or expired. Refresh your quote.");
  if (balance <= eth.maximum)
    throw new Error("You need more ETH for grading and network fees.");
}

// Only a signed spell with a stored intake receipt can simulate the full swap and admission.
export async function preparePortalEthSend(
  client: PublicClient,
  account: Address,
  data: Hex,
  eth: PortalEthQuote
) {
  const fees = await client.estimateFeesPerGas({
    chain: client.chain,
    type: "eip1559"
  });
  const tx = { account, to: eth.adapter, data, value: eth.maximum, ...fees };
  await client.call(tx);
  const gas = ((await client.estimateGas(tx)) * 120n) / 100n;
  const [l1Fee, balance, block] = await Promise.all([
    estimateL1Fee(client, { ...tx, gas, chain: client.chain }),
    client.getBalance({ address: account }),
    client.getBlock()
  ]);
  if (block.timestamp >= BigInt(eth.deadline))
    throw new Error("The ETH quote expired. Refresh your quote.");
  if (balance < eth.maximum + gas * fees.maxFeePerGas + l1Fee)
    throw new Error("You need more ETH for grading and network fees.");
  return { ...tx, gas };
}
