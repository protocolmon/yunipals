import {
  keccak256,
  toHex,
  multicall3Abi,
  type Address,
  type Hex,
  type PublicClient
} from "viem";
import { estimateL1Fee } from "viem/op-stack";
import {
  portalEthPaymentAbi,
  portalGradingAbi
} from "@protopals/yunipals-market-core/portalAbi";
import { environment } from "@/environment";
import { checkoutCalls, verifyCheckout } from "./portalCheckout";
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

export function portalEthAvailable(quote: PortalQuote) {
  return (
    quote.deployment.chainId === 8453 &&
    portalDeploymentMatches(quote) &&
    Boolean(boosterEthAddress(environment.portalEthAdapter)) &&
    portalSpellFee(quote) > 0n
  );
}

const paymentRole = keccak256(toHex("PAYMENT_ADAPTER_ROLE"));
// Only the non-upgradeable adapter's constant and immutable fields are cached.
// Proxy configuration, authorization, price and balances are always live.
const verifiedAdapter = new WeakMap<PublicClient, string>();

async function readEthQuote(
  client: PublicClient,
  quote: PortalQuote,
  confirmation?: { account: Address; eth: PortalEthQuote }
) {
  const adapter = boosterEthAddress(environment.portalEthAdapter);
  if (
    !adapter ||
    !portalEthAvailable(quote) ||
    (confirmation && confirmation.eth.adapter !== adapter)
  )
    throw new Error(
      "ETH checkout is unavailable. Please review your payment again."
    );
  const grading = quote.deployment.grading as Address;
  const usdc = quote.deployment.usdc as Address;
  const amount = portalSpellFee(quote);
  const key = [quote.deployment.chainId, adapter, grading, usdc]
    .join("/")
    .toLowerCase();
  const cached = verifiedAdapter.get(client) === key;
  const fixed = { address: adapter, abi: portalEthPaymentAbi };
  const proxy = { address: grading, abi: portalGradingAbi };
  const checks = checkoutCalls(client, quote);
  const multicall = { address: checks[0].address, abi: multicall3Abi };
  const pool = (fee: number) =>
    ({
      address: baseEthRoutes.quoter,
      abi: quoterAbi,
      functionName: "quoteExactOutputSingle",
      args: [
        {
          tokenIn: baseEthRoutes.weth,
          tokenOut: usdc,
          amount,
          fee,
          sqrtPriceLimitX96: 0n
        }
      ]
    }) as const;

  // Multicall3 executes the Quoter's non-view calls inside eth_call. One
  // illiquid pool can fail without hiding the other pool's valid price.
  const fee = confirmation?.eth.poolFee ?? 100;
  const contracts = [
    { ...multicall, functionName: "getCurrentBlockTimestamp" },
    { ...proxy, functionName: "PAYMENT_ADAPTER_ROLE" },
    { ...proxy, functionName: "hasRole", args: [paymentRole, adapter] },
    pool(fee),
    confirmation
      ? ({
          ...multicall,
          functionName: "getEthBalance",
          args: [confirmation.account]
        } as const)
      : pool(500),
    ...checks
  ] as const;
  const results = cached
    ? await client.multicall({ contracts })
    : await client.multicall({
        contracts: [
          ...contracts,
          { ...fixed, functionName: "VERSION" },
          { ...fixed, functionName: "grading" },
          { ...fixed, functionName: "usdc" },
          { ...fixed, functionName: "weth" },
          { ...fixed, functionName: "router" }
        ]
      });
  const [timestamp, role, granted, first, second, ...deployment] = results;
  verifyCheckout(
    quote,
    deployment.map((r) => r.result)
  );
  const expected = [
    1n,
    grading,
    usdc,
    baseEthRoutes.weth,
    baseEthRoutes.v3Router
  ];
  if (
    timestamp.result === undefined ||
    role.result !== paymentRole ||
    !granted.result ||
    (!cached &&
      expected.some(
        (value, i) =>
          deployment[checks.length + i]?.result?.toString().toLowerCase() !==
          value.toString().toLowerCase()
      ))
  )
    throw new Error(
      "ETH checkout is unavailable. Please review your payment again."
    );
  verifiedAdapter.set(client, key);

  const firstPrice = first.result?.[0];
  const secondPrice =
    typeof second.result === "bigint" ? undefined : second.result?.[0];
  const best =
    secondPrice && (!firstPrice || secondPrice < firstPrice)
      ? { price: secondPrice, poolFee: 500 }
      : { price: firstPrice, poolFee: fee };
  if (!best.price || best.price <= 0n)
    throw new Error("No ETH quote is available. Try again or choose USDC.");
  const now = Math.max(quote.now, Number(timestamp.result));
  const deadline = Math.min(now + 180, Number(quote.round.endsAt));
  if (now >= deadline)
    throw new Error("The ETH quote expired when the portal closed.");
  if (confirmation) {
    const { eth } = confirmation;
    if (
      now >= eth.deadline ||
      eth.amount !== amount ||
      best.price > eth.maximum
    )
      throw new Error("The ETH price changed or expired. Refresh your quote.");
    const balance = second.result;
    if (typeof balance !== "bigint" || balance <= eth.maximum)
      throw new Error("You need more ETH for grading and network fees.");
  }
  return {
    adapter,
    amount,
    poolFee: best.poolFee,
    price: best.price,
    maximum: ethSwapMaximum(best.price),
    deadline
  };
}

export async function quotePortalEth(
  client: PublicClient,
  quote: PortalQuote
): Promise<PortalEthQuote | null> {
  if (!portalEthAvailable(quote)) return null;
  // A slow quoter must not hold up the USDC payment screen indefinitely.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      readEthQuote(client, quote),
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

export async function checkPortalEth(
  client: PublicClient,
  account: Address,
  fresh: PortalQuote,
  eth: PortalEthQuote
) {
  await readEthQuote(client, fresh, { account, eth });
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
  const address = client.chain?.contracts?.multicall3?.address;
  if (!address) throw new Error("Portal network configuration changed.");
  const multicall = { address, abi: multicall3Abi };
  const [l1Fee, [balance, timestamp]] = await Promise.all([
    estimateL1Fee(client, { ...tx, gas, chain: client.chain }),
    client.multicall({
      allowFailure: false,
      contracts: [
        { ...multicall, functionName: "getEthBalance", args: [account] },
        { ...multicall, functionName: "getCurrentBlockTimestamp" }
      ]
    })
  ]);
  if (timestamp >= BigInt(eth.deadline))
    throw new Error("The ETH quote expired. Refresh your quote.");
  if (balance < eth.maximum + gas * fees.maxFeePerGas + l1Fee)
    throw new Error("You need more ETH for grading and network fees.");
  return { ...tx, gas };
}
