import assert from "node:assert/strict";
import { test } from "node:test";
import { zeroHash, type PublicClient } from "viem";
import { environment } from "@/environment";
import { baseEthRoutes } from "./boosterEth";
import { checkPortalEth, quotePortalEth } from "./portalEth";
import type { PortalQuote } from "./portals";

const grading = "0x1111111111111111111111111111111111111111";
const adapter = "0x2222222222222222222222222222222222222222";
const usdc = "0x3333333333333333333333333333333333333333";
const account = "0x4444444444444444444444444444444444444444";
const quote = {
  deployment: { grading, usdc, chainId: 8453 },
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
    PAYMENT_ADAPTER_ROLE: zeroHash,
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
  const client = {
    getChainId: async () => 8453,
    getBalance: async () => 2000n,
    readContract: async ({ functionName }: { functionName: string }) =>
      values[functionName],
    simulateContract: async ({
      args: [input]
    }: {
      args: [{ fee: number; amount: bigint; tokenOut: string }];
    }) => {
      assert.equal(input.amount, 990000n);
      assert.equal(input.tokenOut, usdc);
      const price = pools.get(input.fee);
      if (!price) throw new Error("No liquidity");
      return { result: [price] };
    }
  } as unknown as PublicClient;
  return { client, values, pools };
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
  const { client, values, pools } = fixture();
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
  values.router = account;
  assert.equal(await quotePortalEth(client, quote), null);
});
