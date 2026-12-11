import assert from "node:assert/strict";
import { test } from "node:test";
import type { BoosterOriginal } from "@protopals/yunipals-market-core/boosters";
import { BaseError } from "viem";
import {
  allDailyOriginals,
  assertDailyOpeningBalance,
  dailyClaimErrorMessage,
  dailyClaimPlan,
  dailyOpeningGroups,
  dailyOpeningRequiredBalance,
  dailyWalletBatches,
  dailyWalletGasPrice
} from "./boosterDailyClaims";

test("wallet bundles preserve every call once, in order, within the ten-call limit", () => {
  for (const count of [0, 1, 10, 11, 99]) {
    const calls = Array.from({ length: count }, (_, id) => ({ id }));
    const groups = dailyWalletBatches(calls);
    assert.deepEqual(groups.flat(), calls);
    assert.equal(groups.length, Math.ceil(count / 10));
    assert(groups.every((group) => group.length > 0 && group.length <= 10));
  }
});

test("funding follows the next wallet, native or individual transaction, not the full collection", () => {
  const call = {
    to: "0x1111111111111111111111111111111111111111" as const,
    data: "0x" as const,
    value: 100n,
    networkFee: 20n
  };
  const calls = Array.from({ length: 111 }, () => ({ ...call }));
  const bundles = dailyOpeningGroups({
    calls,
    nativeTransactions: [],
    atomic: true
  });
  assert.deepEqual(
    bundles.map((group) => group.length),
    [...Array(11).fill(10), 1]
  );
  assert.equal(dailyOpeningRequiredBalance(bundles[0]), 1200n);
  assert.equal(dailyOpeningRequiredBalance(bundles.at(-1)!), 120n);
  assert.doesNotThrow(() =>
    assertDailyOpeningBalance(1200n, dailyOpeningRequiredBalance(bundles[0]))
  );
  assert.throws(
    () =>
      assertDailyOpeningBalance(1199n, dailyOpeningRequiredBalance(bundles[0])),
    /next transaction.*0\.0000000000000012 ETH.*0\.000000000000001199 ETH/
  );
  const individual = dailyOpeningGroups({
    calls,
    nativeTransactions: [],
    atomic: false
  });
  assert.equal(dailyOpeningRequiredBalance(individual[0]), 120n);
  const native = dailyOpeningGroups({
    calls,
    nativeTransactions: [{ ...call, value: 2000n, networkFee: 50n }, call],
    atomic: false
  });
  assert.equal(dailyOpeningRequiredBalance(native[0]), 2050n);
  assert.equal(native.length, 2);
});

test("nested wallet size errors explain explicit recovery without hiding cancellations", () => {
  const nested = new BaseError("Wallet request failed", {
    cause: Object.assign(new Error("Batch size cannot exceed 10. got: 99"), {
      code: 5740
    })
  });
  assert.match(dailyClaimErrorMessage(nested), /too large \(5740\)/);
  assert.match(dailyClaimErrorMessage(nested), /Review one at a time/);
  assert.match(
    dailyClaimErrorMessage(
      new Error("Request failed", { cause: { code: 4001 } })
    ),
    /Cancelled in your wallet/
  );
  assert.equal(dailyClaimErrorMessage(new Error("Timed out")), "Timed out");
  const cyclic = new Error("Unrecognized wallet error");
  cyclic.cause = cyclic;
  assert.equal(dailyClaimErrorMessage(cyclic), cyclic.message);
  assert.match(
    dailyClaimErrorMessage(
      new BaseError("Execution reverted", {
        cause: new Error("VRF price exceeds budget")
      })
    ),
    /randomness fee increased beyond your reviewed maximum/
  );
});

test("wallet randomness reserve covers observed wallet pricing without following an outlier", async () => {
  const client = {
    async getFeeHistory() {
      return {
        oldestBlock: 1n,
        gasUsedRatio: [0.5, 0.5, 0.5, 0.5, 0.5],
        baseFeePerGas: [2n, 2n, 2n, 2n, 2n, 2n],
        reward: [[7n], [8n], [9n], [10n], [10000n]]
      };
    }
  };
  assert.equal(await dailyWalletGasPrice(client, 3n), 22n);
  assert.equal(await dailyWalletGasPrice(client, 40n), 80n);
});

test("unavailable wallet fee history requires a new review instead of a low fallback", async () => {
  const unavailable = {
    async getFeeHistory(): Promise<never> {
      throw new Error("RPC unavailable");
    }
  };
  await assert.rejects(
    dailyWalletGasPrice(unavailable, 1n),
    /Could not check wallet bundle fees.*Review one at a time/
  );
  const empty = {
    async getFeeHistory() {
      return { oldestBlock: 1n, gasUsedRatio: [], baseFeePerGas: [] };
    }
  };
  await assert.rejects(dailyWalletGasPrice(empty, 1n), /bundle fees/);
});

const account = "0x1111111111111111111111111111111111111111";
const deployment = {
  engine: "0x2222222222222222222222222222222222222222",
  monsters: "0x3333333333333333333333333333333333333333",
  registry: "0x4444444444444444444444444444444444444444"
} as const;
function original(
  tokenId: string,
  overrides: Partial<BoosterOriginal> = {}
): BoosterOriginal {
  return {
    id: tokenId,
    tokenId,
    collection: deployment.monsters,
    typeKey: "2",
    engine: deployment.engine,
    owner: account,
    revealedAt: "100",
    dailyCommitted: "0",
    minted: "1",
    remaining: "263",
    pendingRequest: null,
    burned: false,
    pack: {
      id: "2",
      packTypeId: "2",
      registry: deployment.registry,
      engine: deployment.engine,
      paymentToken: account,
      price: "0",
      intervalSeconds: "10",
      mintsPerInterval: 1,
      totalVariants: "264",
      maxBatch: 7,
      catalogHash: "0x",
      ruleHash: "0x",
      manifestUri: "",
      metadataBaseUri: "",
      salesPaused: false,
      openings: "1"
    },
    ...overrides
  };
}
test("all pages are loaded; cycles and incomplete loads never become a partial open-all", async () => {
  const cursors: (string | null)[] = [];
  const items = await allDailyOriginals(async (cursor) => {
    cursors.push(cursor);
    return {
      items: [original(cursor ? "8" : "7")],
      nextCursor: cursor ? null : "next"
    };
  });
  assert.deepEqual(cursors, [null, "next"]);
  assert.deepEqual(
    items.map((item) => item.tokenId),
    ["7", "8"]
  );
  await assert.rejects(
    allDailyOriginals(async () => ({ items: [], nextCursor: "cycle" })),
    /Could not load all/
  );
  await assert.rejects(
    allDailyOriginals(async (cursor) => {
      if (cursor) throw Error("offline");
      return { items: [original("7")], nextCursor: "next" };
    }),
    /offline/
  );
});
test("claim plan deduplicates originals and excludes foreign, burned, pending and unrevealed cards", () => {
  const items = [
    original("7"),
    original("7"),
    original("8", { pendingRequest: "9" }),
    original("9", { burned: true }),
    original("10", { owner: deployment.engine }),
    original("11", { engine: account }),
    original("12", { collection: account }),
    original("13", { revealedAt: null }),
    original("14", { dailyCommitted: "20" })
  ];
  assert.deepEqual(
    dailyClaimPlan(items, account, deployment, 300n).map(
      ({ original, quantity }) => [original.tokenId, quantity]
    ),
    [["7", 7]]
  );
  assert.equal(
    dailyClaimPlan([original("7")], account, deployment, 120n)[0].quantity,
    2
  );
  const smaller = original("15");
  smaller.pack.maxBatch = 3;
  assert.equal(
    dailyClaimPlan([smaller], account, deployment, 300n)[0].quantity,
    3
  );
});

test("new pack claims expire at fixed boundaries while legacy claims remain banked", async () => {
  const { accruedBoosterCredits } = await import(
    "@protopals/yunipals-market-core/boosters"
  );
  const legacy = original("7");
  const fresh = {
    ...legacy,
    pack: { ...legacy.pack, dailyClaimsExpire: true }
  };
  assert.equal(accruedBoosterCredits(fresh, 109n).claimable, 0n);
  assert.equal(accruedBoosterCredits(fresh, 110n).claimable, 1n);
  assert.equal(accruedBoosterCredits(fresh, 140n).claimable, 1n);
  assert.equal(accruedBoosterCredits(legacy, 140n).claimable, 4n);
  const claimed = { ...fresh, dailyCommitted: "4", minted: "2" };
  assert.equal(accruedBoosterCredits(claimed, 149n).claimable, 0n);
  assert.equal(accruedBoosterCredits(claimed, 150n).claimable, 1n);
  assert.equal(accruedBoosterCredits(fresh, 2739n).claimable, 1n);
  assert.equal(accruedBoosterCredits(fresh, 2740n).claimable, 0n);
  assert.equal(accruedBoosterCredits(legacy, 2740n).claimable, 263n);
});
