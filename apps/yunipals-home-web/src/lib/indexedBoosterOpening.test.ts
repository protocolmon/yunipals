import assert from "node:assert/strict";
import { test } from "node:test";
import {
  indexedBoosterRequest,
  indexedBoosterTransaction,
  boosterOpeningProgress
} from "./indexedBoosterOpening";
const engine = `0x${"1".repeat(40)}`,
  monsters = `0x${"2".repeat(40)}`,
  payer = `0x${"3".repeat(40)}`;
const hash = `0x${"a".repeat(64)}`,
  blockHash = `0x${"b".repeat(64)}`,
  ruleHash = `0x${"c".repeat(64)}`;
const deployment = { engine, monsters };
const snapshot = {
  chainId: 8453,
  engine,
  collection: monsters,
  enabled: true,
  indexedBlock: "100"
};
const item = {
  id: `8453:${engine}:9`,
  engine,
  requestId: "9",
  originalKey: `8453:${monsters}:7`,
  payer,
  paid: "10",
  ruleHash,
  quantity: 1,
  opening: true,
  status: "completed",
  transactionHash: hash,
  packTypeId: "2",
  blockNumber: "90",
  blockHash,
  logIndex: 0
};
test("maps indexed request states and treats missing indexing as pending, not failure", () => {
  assert.equal(indexedBoosterRequest(null, deployment, "9"), null);
  for (const [i, status] of [
    "pending",
    "seeded",
    "completed",
    "forfeited"
  ].entries()) {
    const state = indexedBoosterRequest(
      { ...snapshot, item: { ...item, status } },
      deployment,
      "9"
    );
    assert.equal(state?.status, i + 1);
    assert.equal(state?.originalId, 7n);
  }
  assert.equal(boosterOpeningProgress([null]).status, "Syncing your opening");
});
test("reconstructs indexed replay and validates receipt provenance when present", () => {
  const group = indexedBoosterTransaction(
    { ...snapshot, items: [item] },
    deployment,
    hash
  )!;
  assert.equal(group.requests[0].originalId, "7");
  assert.equal(boosterOpeningProgress(group.states).status, "Revealed");
  assert.ok(
    indexedBoosterRequest(
      { ...snapshot, item },
      deployment,
      "9",
      group.requests[0]
    )
  );
  assert.throws(() =>
    indexedBoosterRequest(
      { ...snapshot, item: { ...item, quantity: 2 } },
      deployment,
      "9",
      group.requests[0]
    )
  );
  assert.throws(() =>
    indexedBoosterRequest(
      { ...snapshot, item: { ...item, transactionHash: blockHash } },
      deployment,
      "9",
      group.requests[0]
    )
  );
});
test("rejects foreign deployments, requests, malformed state, duplicates and beyond-checkpoint groups", () => {
  for (const bad of [
    { ...item, engine: payer },
    { ...item, originalKey: `8453:${payer}:7` },
    { ...item, status: "unknown" },
    { ...item, transactionHash: blockHash },
    { ...item, blockNumber: "101" }
  ])
    assert.throws(() =>
      indexedBoosterTransaction({ ...snapshot, items: [bad] }, deployment, hash)
    );
  assert.throws(() =>
    indexedBoosterTransaction(
      { ...snapshot, items: [item, item] },
      deployment,
      hash
    )
  );
  assert.throws(() =>
    indexedBoosterTransaction(
      { ...snapshot, engine: payer, items: [item] },
      deployment,
      hash
    )
  );
  assert.throws(() =>
    indexedBoosterRequest({ ...snapshot, item }, deployment, "10")
  );
});
test("partial completion preserves recovery and forfeiture instead of claiming every card is ready", () => {
  const state = indexedBoosterRequest({ ...snapshot, item }, deployment, "9")!;
  assert.equal(
    boosterOpeningProgress([state, { ...state, status: 2 }]).status,
    "Ready for recovery"
  );
  assert.equal(
    boosterOpeningProgress([state, { ...state, status: 4 }]).status,
    "Partly revealed"
  );
});
