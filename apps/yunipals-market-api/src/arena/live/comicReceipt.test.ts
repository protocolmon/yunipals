import assert from "node:assert/strict";
import { test } from "node:test";
import {
  encodeEventTopics,
  encodeAbiParameters,
  type Address,
  type TransactionReceipt
} from "viem";
import { comicArenaAbi } from "@protopals/yunipals-market-core/comicArenaAbi";
import { arenaClientReceiptEvidence } from "./clientReceiptEvidence";
const contract = `0x${"1".repeat(40)}` as Address,
  wallet = `0x${"2".repeat(40)}` as Address,
  recipient = `0x${"3".repeat(40)}` as Address;
const hash = `0x${"a".repeat(64)}` as const;
for (const event of ["Claimed", "RandomnessRefundClaimed"] as const)
  test(`comic ${event} requires the exact wallet, asset and recipient`, () => {
    const receipt = {
      blockNumber: 100n,
      blockHash: hash,
      transactionHash: hash,
      transactionIndex: 0,
      logs: [
        {
          address: contract,
          topics: encodeEventTopics({
            abi: comicArenaAbi,
            eventName: event,
            args: { player: wallet, recipient }
          }),
          data: encodeAbiParameters([{ type: "uint256" }], [100n]),
          blockNumber: 100n,
          blockHash: hash,
          transactionHash: hash,
          transactionIndex: 0,
          logIndex: 0,
          removed: false
        }
      ]
    } as unknown as TransactionReceipt;
    const action = {
      kind: "claim" as const,
      recipient,
      ...(event === "RandomnessRefundClaimed"
        ? { asset: "randomness-refund" as const }
        : {})
    };
    const result = arenaClientReceiptEvidence(
      { action, wallet },
      receipt,
      contract,
      contract,
      true,
      2000000n,
      3,
      "comic"
    );
    assert.equal(result?.event, event);
    assert.equal(result?.amount, "100");
    assert.equal(
      arenaClientReceiptEvidence(
        { action: { ...action, recipient: wallet }, wallet },
        receipt,
        contract,
        contract,
        true,
        2000000n,
        3,
        "comic"
      ),
      null
    );
  });
