import assert from "node:assert/strict";
import test from "node:test";

import {
  collectionAddress,
  collectionQueryFromAddress,
  collectionViewFromPath,
  isOldCollectionLink,
  oldCollectionLinkTarget
} from "@/lib/collectionAddress";

test("every view has its own address", () => {
  assert.equal(collectionAddress("edition=og"), "/collection");
  assert.equal(collectionAddress("edition=airdrop"), "/collection/og-base");
  assert.equal(collectionAddress("edition=tcg"), "/collection/tcg");
  assert.equal(collectionAddress("collection=islands"), "/collection/islands");
  assert.equal(collectionAddress("chain=solana"), "/collection/exomon");
});

test("filters stay in the query", () => {
  assert.equal(
    collectionAddress("edition=tcg&sort=rarity-desc"),
    "/collection/tcg?sort=rarity-desc"
  );
  assert.equal(
    collectionAddress("edition=og&chain=ethereum&chain=polygon"),
    "/collection?chain=ethereum&chain=polygon"
  );
  // Islands keep their own Genesis/Personal edition filter.
  assert.equal(
    collectionAddress("collection=islands&edition=Genesis&owner=0xabc"),
    "/collection/islands?edition=Genesis&owner=0xabc"
  );
});

test("old Base chain links open OG Base, as before", () => {
  assert.equal(
    collectionAddress("chain=base&sort=id-asc"),
    "/collection/og-base?chain=base&sort=id-asc"
  );
  // A chosen OG edition is kept even with only Base picked.
  assert.equal(
    collectionAddress("edition=og&chain=base"),
    "/collection?chain=base"
  );
});

test("Exomon is the OG view with only Solana", () => {
  assert.equal(
    collectionAddress("edition=og&chain=solana&rarityCappedMin=2"),
    "/collection/exomon?rarityCappedMin=2"
  );
  assert.equal(
    collectionAddress("chain=solana&chain=ethereum"),
    "/collection?chain=solana&chain=ethereum"
  );
});

test("an address reads back as the same query", () => {
  for (const query of [
    "edition=tcg&sort=rarity-desc",
    "edition=airdrop",
    "collection=islands&owner=0xabc",
    "chain=solana&rarityCappedMin=2",
    "edition=og&chain=ethereum"
  ]) {
    const address = new URL(collectionAddress(query), "https://example.com");
    assert.equal(
      collectionAddress(
        collectionQueryFromAddress(address.pathname, address.search)
      ),
      collectionAddress(query),
      query
    );
  }
});

test("the path's view wins over one left in the query", () => {
  assert.equal(
    collectionQueryFromAddress("/collection/tcg", "?edition=og").get("edition"),
    "tcg"
  );
  assert.deepEqual(
    collectionQueryFromAddress("/collection/exomon", "?chain=ethereum").getAll(
      "chain"
    ),
    ["solana"]
  );
});

test("only collection list addresses are views", () => {
  assert.equal(collectionViewFromPath("/collection/"), "og");
  assert.equal(collectionViewFromPath("/collection/og-base"), "airdrop");
  assert.equal(collectionViewFromPath("/collection/123"), null);
  assert.equal(collectionViewFromPath("/collection/ethereum/1"), null);
  assert.equal(collectionViewFromPath("/"), null);
});

test("old collection links on the home page still lead to the collection", () => {
  assert.equal(isOldCollectionLink(""), false);
  assert.equal(isOldCollectionLink("?utm_source=x"), false);
  for (const search of [
    "?fbclid=x",
    "?gclid=x&utm_source=y",
    "?ref=discord",
    "?unknown=1"
  ])
    assert.equal(isOldCollectionLink(search), false, search);
  for (const search of [
    "?edition=tcg",
    "?t.Type=Water",
    "?sale=listed&ref=x",
    "?sort=rarity-desc",
    "?rarityCappedMin=1",
    "?excludeChain=base"
  ])
    assert.equal(isOldCollectionLink(search), true, search);
  assert.equal(isOldCollectionLink("", "#collection"), true);
  assert.equal(
    oldCollectionLinkTarget("?edition=tcg&utm_source=x", "#collection"),
    "/collection/tcg#collection"
  );
  assert.equal(
    oldCollectionLinkTarget("?collection=islands&owner=0xabc"),
    "/collection/islands?owner=0xabc"
  );
});
