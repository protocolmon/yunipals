import assert from "node:assert/strict";
import { test } from "node:test";
import { keccak256, toHex, type PublicClient } from "viem";
import { base } from "viem/chains";
import { environment } from "@/environment";
import { baseEthRoutes } from "./boosterEth";
import { readPortalCheckout } from "./portalCheckout";
import { checkPortalEth, quotePortalEth } from "./portalEth";
import type { PortalQuote } from "./portals";

const grading = "0x1111111111111111111111111111111111111111";
const adapter = "0x2222222222222222222222222222222222222222";
const usdc = "0x3333333333333333333333333333333333333333";
const account = "0x4444444444444444444444444444444444444444";
const quote = {
  deployment: {
    grading,
    usdc,
    registry: account,
    collection: account,
    chainId: 8453
  },
  economicsVersion: "2",
  portalFeeMode: "accumulate_and_burn",
  now: 100,
  round: { endsAt: "250" },
  portal: { payment: { aiFee: "245000", portalFee: "245000" } },
  competition: { fee: "500000" }
} as unknown as PortalQuote;

function fixture() {
  const values: Record<string, string | bigint | boolean> = {
    VERSION: 1n,
    PAYMENT_ADAPTER_ROLE: keccak256(toHex("PAYMENT_ADAPTER_ROLE")),
    getChainId: 8453n,
    getCurrentBlockTimestamp: 100n,
    getEthBalance: 2000n,
    portalEconomicsVersion: 2n,
    registry: account,
    collection: account,
    claimController: grading,
    balanceOf: 990000n,
    hasRole: true,
    grading,
    usdc,
    weth: baseEthRoutes.weth,
    router: baseEthRoutes.v3Router
  };
  const pools = new Map([
    [100, 1100n],
    [500, 1000n]
  ]);
  const batches: string[][] = [];
  type Call = {
    functionName: string;
    args?: [{ fee: number; amount: bigint; tokenOut: string }];
  };
  const client = {
    chain: base,
    multicall: async ({
      contracts,
      allowFailure = true
    }: {
      contracts: Call[];
      allowFailure?: boolean;
    }) => {
      batches.push(contracts.map((c) => c.functionName));
      return contracts.map(({ functionName, args }) => {
        if (functionName !== "quoteExactOutputSingle")
          return allowFailure
            ? { result: values[functionName] }
            : values[functionName];
        const input = args![0];
        assert.equal(input.amount, 990000n);
        assert.equal(input.tokenOut, usdc);
        const price = pools.get(input.fee);
        return price ? { result: [price] } : { status: "failure" };
      });
    }
  } as unknown as PublicClient;
  return { client, values, pools, batches };
}

test("ETH checkout binds the deployment, full fee, reviewed cap and portal deadline", async (t) => {
  const original = { ...environment };
  t.after(() => {
    Object.assign(environment, original);
  });
  Object.assign(environment, {
    portalEthAdapter: adapter,
    portalGrading: grading,
    portalChainId: 8453
  });
  const { client, values, pools, batches } = fixture();
  assert.equal(await readPortalCheckout(client, quote, account), 990000n);
  assert.equal(batches.length, 1);
  assert(batches[0].includes("balanceOf"));
  values.registry = usdc;
  await assert.rejects(
    readPortalCheckout(client, quote, account),
    /configuration changed/
  );
  values.registry = account;
  batches.length = 0;
  const eth = await quotePortalEth(client, quote);
  assert.deepEqual(eth, {
    adapter,
    amount: 990000n,
    price: 1000n,
    maximum: 1005n,
    poolFee: 500,
    deadline: 250
  });
  assert(eth);
  await checkPortalEth(client, account, quote, eth);
  assert.equal(batches.length, 2);
  assert.equal(
    batches[0].filter((name) => name === "quoteExactOutputSingle").length,
    2
  );
  assert(batches[0].includes("VERSION"));
  assert(!batches[1].includes("VERSION"));
  assert(batches[1].includes("hasRole"));
  assert(batches[1].includes("getEthBalance"));
  assert.equal(
    batches[1].filter((name) => name === "quoteExactOutputSingle").length,
    1
  );
  await assert.rejects(
    checkPortalEth(client, account, { ...quote, now: 250 }, eth),
    /expired/
  );
  pools.set(500, 1006n);
  await assert.rejects(
    checkPortalEth(client, account, quote, eth),
    /price changed/
  );
  pools.delete(500);
  assert.equal((await quotePortalEth(client, quote))?.poolFee, 100);
  pools.clear();
  assert.equal(await quotePortalEth(client, quote), null);
  pools.set(500, 1000n);
  values.hasRole = false;
  assert.equal(await quotePortalEth(client, quote), null);
  await assert.rejects(
    checkPortalEth(client, account, quote, eth),
    /unavailable/
  );
  values.hasRole = true;
  const wrongAdapter = fixture();
  wrongAdapter.values.router = account;
  assert.equal(await quotePortalEth(wrongAdapter.client, quote), null);
  wrongAdapter.values.router = baseEthRoutes.v3Router;
  assert(
    await quotePortalEth(wrongAdapter.client, quote),
    "failed validation must not be cached"
  );
  values.getChainId = 1n;
  assert.equal(await quotePortalEth(client, quote), null);
});
