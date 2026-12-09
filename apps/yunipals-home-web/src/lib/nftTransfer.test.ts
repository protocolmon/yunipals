import assert from "node:assert/strict";
import { test } from "node:test";
import {
  encodeEventTopics,
  erc721Abi,
  getAddress,
  type TransactionReceipt
} from "viem";
import {
  confirmedNftTransfer,
  transferRecipient,
  type NftTransfer
} from "./nftTransfer";

const transfer: NftTransfer = {
  collection: "0x1111111111111111111111111111111111111111",
  tokenId: "503",
  sender: "0x2222222222222222222222222222222222222222",
  recipient: "0x3333333333333333333333333333333333333333"
};

test("validates recipient addresses without silently correcting bad checksums", () => {
  const recipient = "0x52908400098527886E0F7030069857D2E4169EE7";
  assert.equal(
    transferRecipient(` ${recipient} `, transfer.sender, transfer.collection),
    getAddress(recipient)
  );
  for (const invalid of [
    "",
    "alice.eth",
    "0x123",
    "0x52908400098527886E0F7030069857D2E4169Ee7",
    "0x0000000000000000000000000000000000000000",
    "0x000000000000000000000000000000000000dEaD",
    transfer.sender,
    transfer.collection
  ]) {
    assert.throws(() =>
      transferRecipient(invalid, transfer.sender, transfer.collection)
    );
  }
});

function receipt(
  overrides: Partial<NftTransfer> = {},
  status: "success" | "reverted" = "success"
) {
  const value = { ...transfer, ...overrides };
  return {
    status,
    logs: [
      {
        address: value.collection,
        data: "0x",
        blockHash: "0x",
        blockNumber: 1n,
        transactionHash: "0x",
        transactionIndex: 0,
        logIndex: 0,
        removed: false,
        topics: encodeEventTopics({
          abi: erc721Abi,
          eventName: "Transfer",
          args: {
            from: value.sender,
            to: value.recipient,
            tokenId: BigInt(value.tokenId)
          }
        })
      }
    ]
  } as Pick<TransactionReceipt, "status" | "logs">;
}

test("confirmation requires the exact collection, token, sender, and recipient event", () => {
  assert.equal(confirmedNftTransfer(receipt(), transfer), true);
  assert.equal(confirmedNftTransfer(receipt({}, "reverted"), transfer), false);
  assert.equal(
    confirmedNftTransfer({ status: "success", logs: [] }, transfer),
    false
  );
  for (const change of [
    { collection: transfer.sender },
    { tokenId: "504" },
    { sender: transfer.recipient },
    { recipient: transfer.sender }
  ]) {
    assert.equal(confirmedNftTransfer(receipt(change), transfer), false);
  }
});
