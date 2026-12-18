import assert from "node:assert/strict";
import test from "node:test";
import { maxUint256, zeroAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";

import { legacyOfferFixture } from "@protopals/yunipals-market-core/seaport.testFixtures";
import { bnbOfferCurrency, marketplaceChains } from "./registry";
import { seaportOrderHash } from "./seaport";
import { decodeSeaportOrder, encodeSeaportOrder } from "./seaportWire";

const buyer = privateKeyToAccount(`0x${"2".padStart(64, "0")}`).address;
const feeRecipient = privateKeyToAccount(`0x${"3".padStart(64, "0")}`).address;
const input = {
  buyer,
  collection: marketplaceChains.bnb.contractAddress,
  tokenId: maxUint256,
  paymentToken: bnbOfferCurrency.address,
  totalPrice: 10n ** 18n,
  startTime: 1_780_000_000n,
  endTime: 1_780_086_400n,
  counter: 2n,
  salt: maxUint256,
  fees: [{ recipient: feeRecipient, amount: 25_000_000_000_000_000n }]
};

test("item offer binds the NFT recipient and includes fees in the buyer total", () => {
  const order = legacyOfferFixture(input);
  assert.equal(order.offerer, buyer);
  assert.equal(order.offer[0].startAmount, input.totalPrice);
  assert.equal(order.consideration[0].recipient, buyer);
  assert.equal(order.consideration[0].identifierOrCriteria, maxUint256);
  assert.equal(order.consideration[1].token, bnbOfferCurrency.address);
});

test("item offer rejects native payment, zero price, and fees consuming the proceeds", () => {
  for (const invalid of [
    { buyer: zeroAddress },
    { paymentToken: zeroAddress },
    { totalPrice: 0n },
    { totalPrice: -1n },
    { totalPrice: maxUint256 + 1n },
    { fees: [{ recipient: feeRecipient, amount: input.totalPrice }] },
    { fees: [{ recipient: zeroAddress, amount: 1n }] }
  ])
    assert.throws(() => legacyOfferFixture({ ...input, ...invalid }));
});

test("JSON round trip preserves full uint256 precision and the exact signed hash", () => {
  const order = legacyOfferFixture(input);
  const wire = JSON.parse(JSON.stringify(encodeSeaportOrder(order)));
  const decoded = decodeSeaportOrder(wire);
  assert.equal(decoded.salt, maxUint256);
  assert.equal(decoded.consideration[0].identifierOrCriteria, maxUint256);
  assert.equal(seaportOrderHash(decoded), seaportOrderHash(order));
});

test("JSON decoding rejects ambiguous integers, extra fields, invalid bytes and unbounded arrays", () => {
  const wire = encodeSeaportOrder(legacyOfferFixture(input));
  for (const bad of [
    0,
    1.1,
    "01",
    "-1",
    "1e18",
    "0x1",
    " 1",
    (maxUint256 + 1n).toString(),
    "1".repeat(1000)
  ]) {
    assert.throws(() => decodeSeaportOrder({ ...wire, counter: bad }));
  }
  for (const changed of [
    { ...wire, counter: undefined },
    { ...wire, unknown: "field" },
    { ...wire, zoneHash: "0x0" },
    { ...wire, offerer: "0x1234" },
    { ...wire, orderType: "0" },
    { ...wire, orderType: 256 },
    { ...wire, offer: [] },
    { ...wire, offer: Array(33).fill(wire.offer[0]) },
    { ...wire, offer: [{ ...wire.offer[0], recipient: buyer }] },
    { ...wire, consideration: [{ ...wire.consideration[0], startAmount: 1 }] }
  ])
    assert.throws(() => decodeSeaportOrder(changed));
});
