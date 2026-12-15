import assert from "node:assert/strict";
import { test } from "node:test";
import { collectionAbi } from "@protopals/yunipals-market-core/collectionAbi";
import { marketplaceChains } from "@protopals/yunipals-market-core/registry";
import { manifestDigest } from "@protopals/yunipals-indexer-server/identity";
import type { IndexerReader } from "@protopals/yunipals-indexer-server/readers";
import { readSaleActivityBinding } from "@/indexer/saleActivityRead";
import { sharedCollectionSaleConfiguration } from "./sharedCollectionReplay";
import { sharedBnbSaleConfiguration } from "./sharedBnbReplay";

function reader(
  chain: "base" | "bnb" | "ethereum" | "polygon",
  receiptStartBlock?: string
): Pick<IndexerReader, "release"> {
  const definition = marketplaceChains[chain];
  return {
    release: {
      id: `0x${"12".repeat(32)}`,
      schema: "receipt_history_fixture",
      buildId: "receipt-history-fixture",
      manifestHash: `0x${"34".repeat(32)}`,
      manifest: {
        version: 1,
        ponderVersion: "0.17.5",
        ordering: "multichain",
        coverage: "ponder-live-blocks-v1",
        sources: [
          {
            id: `ownership:${chain}`,
            feature: "ownership",
            chainId: definition.chainId,
            contractName: "Collection",
            address: definition.contractAddress.toLowerCase(),
            startBlock: "100",
            endBlock: null,
            enabled: true,
            abiHash: manifestDigest(collectionAbi),
            events: ["Transfer"],
            receiptRequirement: "full",
            policies: [
              { kind: "finalized" },
              { kind: "depth", subsequentBlocks: 20 }
            ],
            ...(receiptStartBlock === undefined ? {} : { receiptStartBlock })
          }
        ]
      }
    }
  };
}

test("collection sale registration rejects history earlier than its receipt floor", () => {
  const config = {
    chain: "base",
    startBlock: "119",
    confirmations: 3,
    policy: "receipt-floor-test-v1",
    confirmationPolicy: { kind: "finalized" }
  } as const;
  const legacy = sharedCollectionSaleConfiguration(reader("base"), config);
  assert.throws(
    () => sharedCollectionSaleConfiguration(reader("base", "120"), config),
    /history boundary/
  );
  const atFloor = sharedCollectionSaleConfiguration(reader("base", "120"), {
    ...config,
    startBlock: "120"
  });
  assert.notEqual(atFloor.configurationHash, legacy.configurationHash);
  assert.throws(
    () =>
      sharedCollectionSaleConfiguration(reader("base"), {
        ...config,
        startBlock: "99"
      }),
    /history boundary/,
    "Receipt floors cannot align a consumer that predates ownership history."
  );
});

test("BNB registration binds the receipt floor but preserves complete ownership start", () => {
  const config = {
    confirmationPolicy: { kind: "finalized" },
    policy: "receipt-floor-test-v1"
  } as const;
  const baseline = sharedBnbSaleConfiguration(reader("bnb"), config);
  const floored = sharedBnbSaleConfiguration(reader("bnb", "120"), config);
  assert.equal(baseline.receiptStartBlock, undefined);
  assert.equal(floored.startBlock, "100");
  assert.equal(floored.receiptStartBlock, "120");
  assert.notEqual(floored.configurationHash, baseline.configurationHash);
});

for (const chain of ["ethereum", "polygon"] as const) {
  test(`${chain} production activity verifies the registered depth and rejects mismatched proof bindings`, async () => {
    const source = reader(chain);
    const policy = { kind: "depth", subsequentBlocks: 20 } as const;
    const config = {
      chain,
      startBlock: "100",
      confirmations: 20,
      policy: "sales-depth-20",
      confirmationPolicy: policy
    };
    const registration = sharedCollectionSaleConfiguration(source, config);
    const completed = { number: "150", hash: `0x${"56".repeat(32)}` };
    const row = {
      reader_mode: "unified",
      environment: "production",
      chain_id: marketplaceChains[chain].chainId,
      start_block: config.startBlock,
      policy: config.policy,
      confirmations: config.confirmations,
      block_number: completed.number,
      block_hash: completed.hash,
      cursor: { completed },
      release_id: source.release.id,
      consumer: registration.consumer,
      source_id: registration.definition.sourceId,
      confirmation_policy: policy,
      configuration_hash: registration.configurationHash
    };
    const indexer = {
      ...source,
      async page(id: string, actual: unknown) {
        assert.equal(id, row.source_id);
        assert.deepEqual(actual, policy);
      },
      async status() {
        return { readiness: { reason: "ready" }, anchor: completed };
      }
    } as unknown as IndexerReader;
    const check = (changes: Record<string, unknown>) =>
      readSaleActivityBinding(
        {
          query: async () => ({ rows: [{ ...row, ...changes }] })
        } as unknown as Parameters<typeof readSaleActivityBinding>[0],
        chain,
        indexer
      );
    assert.equal(await check({}), true);
    for (const invalid of [
      { confirmations: 1 },
      { confirmation_policy: { kind: "latest" } },
      { confirmation_policy: { kind: "depth", subsequentBlocks: 1 } },
      { release_id: "wrong" },
      { configuration_hash: "wrong" },
      { block_hash: "wrong" }
    ])
      assert.equal(await check(invalid), false);
  });
}
