import assert from "node:assert/strict";
import { test } from "node:test";
import {
  resolveIndexedPortalCards,
  fetchIndexedPortalCards
} from "./indexedPortalCards";
import { environment } from "@/environment";
const address = (n: number): `0x${string}` => `0x${String(n).repeat(40)}`;
const deployment = {
  chainId: 8453 as const,
  grading: address(2),
  collection: address(3),
  cards: address(4),
  registry: address(5),
  usdc: address(6)
};
const source = (
  id: string,
  packId = "1",
  known = true,
  matchingPortals = ["10"]
) => ({ tokenId: id, packId, known, matchingPortals });
const page = {
  owner: address(1),
  ...deployment,
  registry: address(7),
  indexedBlock: "100",
  referencePackId: "1",
  nextCursor: null,
  items: [
    {
      tokenId: "100",
      level: 3 as const,
      sources: [source("1"), source("2", "2")]
    }
  ]
};
test("matching needs one compatible joint source; random and gift need all sources", async () => {
  const compatible = async (pack: string) => pack === "1";
  const match = await resolveIndexedPortalCards(
    page,
    "match",
    ["10"],
    compatible
  );
  assert.equal(match[0].portalWitness, "1");
  assert.deepEqual(match[0].matchingPortals, ["10"]);
  assert.deepEqual(
    await resolveIndexedPortalCards(page, "random", [], compatible),
    []
  );
  assert.deepEqual(
    await resolveIndexedPortalCards(page, "gift", [], compatible),
    []
  );
  assert.equal(
    (await resolveIndexedPortalCards(page, "gift", [], async () => true))
      .length,
    1
  );
});
test("missing facts and empty ancestry never enable random grading or gifts", async () => {
  for (const sources of [[], [source("1", "1", false)]]) {
    assert.deepEqual(
      await resolveIndexedPortalCards(
        { ...page, items: [{ tokenId: "100", level: 0, sources }] },
        "gift",
        [],
        async () => true
      ),
      []
    );
  }
});
test("checks each distinct pack once and does not turn RPC errors into an empty wallet", async () => {
  const calls: string[] = [];
  const duplicate = {
    ...page,
    items: [...page.items, { ...page.items[0], tokenId: "101" }]
  };
  await resolveIndexedPortalCards(duplicate, "random", [], async (pack) => {
    calls.push(pack);
    return true;
  });
  assert.deepEqual(calls, ["1", "2"]);
  await assert.rejects(
    resolveIndexedPortalCards(page, "gift", [], async () => {
      throw new Error("Unavailable");
    }),
    /Unavailable/
  );
});
test("preserves canonical metadata for PROMO and evolved artwork", async () => {
  environment.portalApiUrl = "https://portal.example.test";
  const cards = await resolveIndexedPortalCards(
    page,
    "gift",
    [],
    async () => true
  );
  assert.equal(
    cards[0].metadataUri,
    "https://portal.example.test/v1/portals/cards/100.json"
  );
});
test("fetch uses indexed ownership and matches, only resolves missing cross-pack compatibility", async (t) => {
  environment.boosterRegistry = address(7);
  let body: unknown = page;
  t.mock.method(globalThis, "fetch", async () => Response.json(body));
  let calls = 0;
  const client = {
    readContract: async (args: { address: string; functionName: string }) => {
      calls++;
      assert.equal(args.address, address(7));
      assert.equal(args.functionName, "compatiblePack");
      return true;
    }
  };
  const input = { owner: address(1), deployment, purpose: "gift" as const };
  assert.equal(
    (await fetchIndexedPortalCards(input, client as never)).items.length,
    1
  );
  await fetchIndexedPortalCards(input, client as never);
  assert.equal(calls, 1, "compatibility cached; no per-card RPC");
  for (const invalid of [
    { ...page, owner: address(8) },
    { ...page, cards: address(9) },
    { ...page, registry: address(8) },
    { ...page, nextCursor: "90" }
  ]) {
    body = invalid;
    await assert.rejects(
      fetchIndexedPortalCards(input, client as never),
      /context changed/
    );
  }
});
