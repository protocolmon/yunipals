import { it, expect, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import {
  encodeAbiParameters,
  encodeEventTopics,
  type Address,
  type Hex
} from "viem";
import {
  gradingGiftsAbi,
  portalGradingAbi
} from "@protopals/yunipals-market-core/portalAbi";
import {
  GiftLedger,
  giftLedgerSchema,
  confirmedGiftHistory
} from "../lib/portals/gift-ledger.js";
import type { PortalChain } from "../lib/portals/chain.js";

it("indexes confirmed gift receipts once and removes orphaned history before replaying a reorg", async () => {
  const db = new PGlite();
  // PGlite exercises the actual schema and transactions; the test has one writer.
  const query = async (sql: string, args?: unknown[]) =>
    sql.includes("pg_try_advisory_lock")
      ? { rows: [{ locked: true }] }
      : sql.includes("pg_advisory_unlock")
        ? { rows: [] }
        : db.query(sql, args);
  const pool = {
    query,
    connect: async () => ({ query, release: () => {} })
  } as unknown as Pool;
  const addr = (n: number) =>
    `0x${n.toString(16).padStart(40, "0")}` as Address;
  const config = {
    cards: addr(1),
    usdc: addr(2),
    grading: addr(3),
    registry: addr(4),
    collection: addr(5),
    gifts: addr(6),
    promo: addr(7),
    escrow: addr(8),
    random: addr(9)
  };
  let fork = 1;
  const blockHash = (number: bigint) =>
    `0x${(number + BigInt(fork) * 1000n).toString(16).padStart(64, "0")}` as Hex;
  const logs = vi.fn(async () => [
    {
      address: config.gifts,
      blockNumber: 12n,
      blockHash: blockHash(12n),
      transactionHash: blockHash(999n),
      transactionIndex: 0,
      logIndex: 0,
      topics: encodeEventTopics({
        abi: gradingGiftsAbi,
        eventName: "GiftCreated",
        args: { giftId: BigInt(fork), tokenId: 44n, creator: addr(10) }
      }),
      data: encodeAbiParameters(
        [{ type: "uint256" }, { type: "uint256" }],
        [1000000n, 1000000000n]
      )
    },
    {
      address: config.grading,
      blockNumber: 12n,
      blockHash: blockHash(12n),
      transactionHash: blockHash(999n),
      transactionIndex: 0,
      logIndex: 1,
      topics: encodeEventTopics({
        abi: portalGradingAbi,
        eventName: "AdmissionRoute",
        args: { requestId: BigInt(fork) }
      }),
      data: encodeAbiParameters(
        [{ type: "bool" }, { type: "uint256" }],
        [fork === 1, fork === 1 ? 0n : 42n]
      )
    }
  ]);
  const chain = {
    deployment: { chainId: 8453, ...config },
    client: {
      getBlockNumber: async () => 30n,
      getBlock: async ({ blockNumber }: { blockNumber: bigint }) => ({
        hash: blockHash(blockNumber)
      }),
      getLogs: logs,
      readContract: async ({ functionName }: { functionName: string }) =>
        ({
          promoRegistry: config.promo,
          issuer: config.gifts,
          cards: config.cards,
          usdc: config.usdc,
          grading: config.grading,
          promo: config.promo,
          linkEscrow: config.escrow,
          creationPaused: false,
          gifts: config.gifts,
          randomAdmission: config.random
        })[functionName]
    }
  } as unknown as PortalChain;
  try {
    await db.exec(giftLedgerSchema);
    const ledger = new GiftLedger(pool, chain, 10n, 12n);
    await ledger.tick();
    expect(logs).toHaveBeenLastCalledWith({
      address: [
        config.gifts,
        config.escrow,
        config.promo,
        config.random,
        config.grading
      ],
      fromBlock: 10n,
      toBlock: 18n
    });
    expect(
      (
        await db.query(
          "SELECT args FROM gift_v1_event WHERE name='AdmissionRoute'"
        )
      ).rows
    ).toEqual([
      { args: { requestId: "1", portalMatch: "true", selectionId: "0" } }
    ]);
    const first = await confirmedGiftHistory(pool, chain, "1");
    expect(first.indexedThroughBlock).toBe("18");
    expect(first.events).toHaveLength(1);
    expect(first.events[0]).toMatchObject({
      name: "GiftCreated",
      args: { giftId: "1", tokenId: "44", usdcAmount: "1000000" }
    });
    await ledger.tick();
    expect(logs).toHaveBeenCalledTimes(1);
    fork = 2;
    expect((await confirmedGiftHistory(pool, chain, "1")).events).toEqual([]);
    await ledger.tick();
    expect((await confirmedGiftHistory(pool, chain, "1")).events).toEqual([]);
    expect((await confirmedGiftHistory(pool, chain, "2")).events).toHaveLength(
      1
    );
    expect(logs).toHaveBeenCalledTimes(2);
    expect(
      (
        await db.query(
          "SELECT args FROM gift_v1_event WHERE name='AdmissionRoute'"
        )
      ).rows
    ).toEqual([
      { args: { requestId: "2", portalMatch: "false", selectionId: "42" } }
    ]);
  } finally {
    await db.close();
  }
}, 20000);
