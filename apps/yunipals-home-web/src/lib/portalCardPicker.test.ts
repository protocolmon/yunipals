import assert from "node:assert/strict";
import { test } from "node:test";
import type { PublicClient } from "viem";
import type { BoosterMonster } from "@protopals/yunipals-market-core/boosters";
import {
  assertGiftCardUngraded,
  loadPreferredPortalCard,
  eligiblePortalCards
} from "./portalCardPicker";

const owner = "0x1111111111111111111111111111111111111111";
const other = "0x2222222222222222222222222222222222222222";
const cards = "0x3333333333333333333333333333333333333333";
const grading = "0x4444444444444444444444444444444444444444";
const context = { owner, cards, grading, portalId: "160" } as const;
const card = (
  tokenId: string,
  fields: Partial<BoosterMonster> = {}
): BoosterMonster => ({
  id: `8453:${cards}:${tokenId}`,
  tokenId,
  owner,
  collection: cards,
  originalKey: "original",
  requestKey: "request",
  typeKey: "type",
  mintedTo: owner,
  variantId: "0",
  monsterType: "1",
  color: "1",
  horn: "1",
  glitter: "0",
  isOriginal: false,
  burned: false,
  mintBlock: "1",
  metadataUri: "fixture:card",
  ...fields
});
const success = (result: unknown) => ({ status: "success", result });

test("deep-linked gifts use current ownership and metadata without ownership indexing", async () => {
  const selected = await loadPreferredPortalCard(
    client([true, 0n, owner, 0n, "fixture:received"], (input) => {
      assert.equal(input.blockNumber, 100n);
      assert.deepEqual(
        input.contracts.map((call) => call.functionName),
        ["validCard", "pendingRequest", "ownerOf", "historyCount", "tokenURI"]
      );
      assert(input.contracts.every((call) => call.args[0] === 508n));
    }),
    context,
    "508"
  );
  assert.deepEqual(selected, {
    tokenId: "508",
    name: "Yunipal",
    metadataUri: "fixture:received"
  });
});

test("deep links cannot select transferred, pending, graded or invalid cards", async () => {
  for (const checks of [
    [true, 0n, other, 0n],
    [true, 1n, owner, 0n],
    [true, 0n, owner, 1n],
    [false, 0n, owner, 0n]
  ]) {
    await assert.rejects(
      loadPreferredPortalCard(
        client([...checks, "fixture:received"]),
        context,
        "508"
      )
    );
  }
  await assert.rejects(
    loadPreferredPortalCard(
      {
        getBlockNumber: async () => {
          throw new Error("RPC unavailable");
        },
        multicall: client([]).multicall
      },
      context,
      "508"
    ),
    /RPC unavailable/
  );
});
function client(
  results: unknown[],
  inspect?: (input: {
    blockNumber: bigint;
    contracts: { address: string; functionName: string; args: bigint[] }[];
  }) => void
) {
  return {
    getBlockNumber: async () => 100n,
    multicall: async (input: Parameters<NonNullable<typeof inspect>>[0]) => {
      inspect?.(input);
      return results;
    }
  } as unknown as Pick<PublicClient, "getBlockNumber" | "multicall">;
}

test("only matching, currently owned cards without a grade or pending spell are offered", async () => {
  const results = [
    [true, 0n, owner, 0n],
    [false, 0n, owner, 0n],
    [true, 42n, owner, 0n],
    [true, 0n, other, 0n],
    [true, 0n, owner, 1n],
    [true, 0n, owner, 3n]
  ]
    .flat()
    .map(success);
  const eligible = await eligiblePortalCards(
    client(results, (input) => {
      assert.equal(input.blockNumber, 100n);
      assert.equal(input.contracts.length, 24);
      assert.deepEqual(input.contracts[0].args, [160n, 1n]);
      assert.equal(input.contracts[0].address, grading);
      assert.equal(input.contracts[0].functionName, "matches");
      assert.equal(input.contracts[1].functionName, "pendingRequest");
      assert.equal(input.contracts[2].address, cards);
      assert.equal(input.contracts[2].functionName, "ownerOf");
      assert.equal(input.contracts[3].functionName, "historyCount");
      assert.equal(input.contracts[3].address, grading);
      assert.deepEqual(input.contracts[3].args, [1n]);
    }),
    context,
    [card("1"), card("2"), card("3"), card("4"), card("5"), card("6")]
  );
  assert.deepEqual(
    eligible.map((c) => c.tokenId),
    ["1"]
  );
});

test("foreign collections, burned cards and another wallet's cards are excluded before RPC", async () => {
  let calls = 0;
  const eligible = await eligiblePortalCards(
    client([], () => calls++),
    context,
    [
      card("1", { collection: other }),
      card("2", { burned: true }),
      card("3", { owner: other })
    ]
  );
  assert.deepEqual(eligible, []);
  assert.equal(calls, 0);
});

test("a failed eligibility read raises an error instead of showing an empty wallet", async () => {
  await assert.rejects(
    eligiblePortalCards(
      client([{ status: "failure" }, success(0n), success(owner), success(0n)]),
      context,
      [card("1")]
    ),
    /Could not check/
  );
});

test("incomplete results fail closed", async () => {
  await assert.rejects(
    eligiblePortalCards(client([success(true)]), context, [card("1")]),
    /Could not check/
  );
});

test("a confirmed nonmatch yields an empty eligible list", async () => {
  const result = await eligiblePortalCards(
    client([false, 0n, owner, 0n].map(success)),
    context,
    [card("1")]
  );
  assert.deepEqual(result, []);
});

for (const purpose of ["gift", "random"] as const) {
  test(`${purpose} excludes graded and pending cards without requiring a match`, async () => {
    const eligible = await eligiblePortalCards(
      client(
        [
          [true, 0n, owner, 0n],
          [true, 0n, owner, 1n],
          [true, 5n, owner, 0n]
        ]
          .flat()
          .map(success),
        (input) => {
          assert.equal(input.contracts[0].functionName, "validCard");
          assert.deepEqual(input.contracts[0].args, [1n]);
        }
      ),
      { ...context, purpose },
      [card("1"), card("2"), card("3")]
    );
    assert.deepEqual(
      eligible.map((card) => card.tokenId),
      ["1"]
    );
  });
}

test("gift creation fails closed on a stale graded selection or unavailable check", async () => {
  for (const count of [1n, undefined]) {
    const rpc = { readContract: async () => count } as unknown as Pick<
      PublicClient,
      "readContract"
    >;
    await assert.rejects(
      assertGiftCardUngraded(rpc, grading, "4"),
      /Already graded/
    );
  }
  await assertGiftCardUngraded(
    { readContract: async () => 0n } as unknown as Pick<
      PublicClient,
      "readContract"
    >,
    grading,
    "4"
  );
});
