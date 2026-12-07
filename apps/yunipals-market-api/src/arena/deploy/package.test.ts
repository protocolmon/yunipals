import assert from "node:assert/strict";
import { test } from "node:test";
import {
  encodeDeployData,
  getContractAddress,
  type Address,
  type Hex
} from "viem";
import { comicArenaAbi } from "@protopals/yunipals-market-core/comicArenaAbi";
import {
  assertPackage,
  maskedRuntime,
  type ComicDeployPackage
} from "./package";
import { verifyDeployment } from "./observer";
const address = (n: number) => `0x${String(n).padStart(40, "0")}` as Address;
const hash = (n: number) => `0x${String(n).padStart(64, "0")}` as Hex;
function fixture() {
  const config = {
    admin: address(1),
    lobbyOperator: address(2),
    admissionSigner: address(3),
    referee: address(4),
    treasury: address(5),
    islands: address(6),
    vrfWrapper: address(7),
    paymentToken: address(8),
    rulesHash: hash(1),
    joinWindow: 604800,
    strategyWindow: 86400,
    resolutionWindow: 86400
  };
  const arena = getContractAddress({ from: config.admin, nonce: 12n });
  const plan: ComicDeployPackage = {
    version: "comic-arena-deployment/v1",
    chainId: 8453,
    preparedAt: "test",
    config,
    rules: {},
    sourceSha256: "a".repeat(64),
    arena: {
      creation: "0x6060",
      runtime: "0x60006000",
      immutableRanges: [{ start: 1, length: 1 }]
    },
    comics: {
      creation: "0x6061",
      runtime: "0x60006001",
      immutableRanges: [{ start: 1, length: 1 }]
    },
    transaction: {
      from: config.admin,
      nonce: 12,
      data: encodeDeployData({
        abi: comicArenaAbi,
        bytecode: "0x6060",
        args: [config]
      }),
      value: "0",
      gas: "6000000"
    },
    addresses: { arena, comics: getContractAddress({ from: arena, nonce: 1n }) }
  };
  const receipt = {
    status: "success",
    contractAddress: arena,
    blockNumber: 123n,
    blockHash: hash(2)
  };
  const transaction = {
    from: config.admin,
    to: null,
    nonce: 12,
    input: plan.transaction.data,
    value: 0n
  };
  const values: Record<string, unknown> = {
    ...config,
    owner: config.admin,
    comics: plan.addresses.comics,
    entryFee: 2000000n,
    winnerBps: 7500,
    islandBps: 1250,
    entriesPaused: true,
    arena
  };
  const client = {
    getTransactionReceipt: async () => receipt,
    getTransaction: async () => transaction,
    getCode: async ({ address: a }: { address: string }) =>
      a === arena ? plan.arena.runtime : plan.comics.runtime,
    readContract: async ({ functionName }: { functionName: string }) =>
      values[functionName]
  } as unknown as Parameters<typeof verifyDeployment>[0];
  return { plan, client, receipt, transaction, values };
}
test("deployment package binds constructor, nonce and both CREATE addresses", () => {
  const { plan } = fixture();
  assertPackage(plan);
  assert.throws(() =>
    assertPackage({
      ...plan,
      transaction: { ...plan.transaction, data: "0x00" }
    })
  );
  assert.throws(() =>
    assertPackage({ ...plan, transaction: { ...plan.transaction, nonce: 13 } })
  );
  assert.throws(() =>
    assertPackage({
      ...plan,
      addresses: { ...plan.addresses, comics: address(9) }
    })
  );
});
test("runtime masking permits only known nonoverlapping immutable ranges", () => {
  assert.equal(
    maskedRuntime("0x60006000", [{ start: 1, length: 1 }]),
    maskedRuntime("0x60ff6000", [{ start: 1, length: 1 }])
  );
  assert.notEqual(
    maskedRuntime("0x60006000", [{ start: 1, length: 1 }]),
    maskedRuntime("0x60ff6001", [{ start: 1, length: 1 }])
  );
  assert.throws(() => maskedRuntime("0x6000", [{ start: 1, length: 2 }]));
  assert.throws(() =>
    maskedRuntime("0x6000", [
      { start: 1, length: 1 },
      { start: 1, length: 1 }
    ])
  );
});
test("deployment confirmation verifies the exact transaction, runtimes, roles, split and paused state", async () => {
  const good = fixture();
  assert.equal(
    await verifyDeployment(good.client, good.plan, hash(3)),
    good.receipt
  );
  for (const [field, value] of [
    ["from", address(9)],
    ["nonce", 13],
    ["input", "0x00"],
    ["value", 1n],
    ["to", address(9)]
  ]) {
    const f = fixture();
    Object.assign(f.transaction, { [field as string]: value });
    await assert.rejects(verifyDeployment(f.client, f.plan, hash(3)));
  }
  for (const [field, value] of [
    ["owner", address(9)],
    ["arena", address(9)],
    ["winnerBps", 8000],
    ["islandBps", 500],
    ["entriesPaused", false]
  ]) {
    const f = fixture();
    f.values[field as string] = value;
    await assert.rejects(verifyDeployment(f.client, f.plan, hash(3)));
  }
  const f = fixture();
  f.client.getCode = async () => "0x60006002";
  await assert.rejects(verifyDeployment(f.client, f.plan, hash(3)));
});
