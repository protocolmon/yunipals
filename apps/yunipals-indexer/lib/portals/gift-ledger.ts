import type { Pool } from "pg";
import { decodeEventLog, type Abi, type Address } from "viem";
import {
  gradingGiftsAbi,
  giftLinkEscrowAbi,
  cardPromoRegistryAbi,
  portalRandomAdmissionAbi,
  portalGradingAbi
} from "@protopals/yunipals-market-core/portalAbi";
import type { PortalChain } from "./chain.js";
import { giftContracts } from "./gifts.js";

export const giftLedgerSchema = `
CREATE TABLE IF NOT EXISTS gift_v1_cursor (scope text PRIMARY KEY, block numeric(20,0) NOT NULL, hash text NOT NULL);
CREATE TABLE IF NOT EXISTS gift_v1_event (
 scope text NOT NULL, block numeric(20,0) NOT NULL, block_hash text NOT NULL, transaction_hash text NOT NULL,
 log_index integer NOT NULL, source text NOT NULL, name text NOT NULL, gift_id numeric(78,0), token_id numeric(78,0), args jsonb NOT NULL,
 PRIMARY KEY(scope,transaction_hash,log_index));
CREATE INDEX IF NOT EXISTS gift_v1_event_gift ON gift_v1_event(scope,gift_id,block,log_index);
CREATE INDEX IF NOT EXISTS gift_v1_event_token ON gift_v1_event(scope,token_id,block,log_index);
`;
export const giftLedgerScope = (chain: PortalChain) =>
  `${chain.deployment.chainId}:${chain.deployment.grading.toLowerCase()}:gifts-v1`;

/** Confirmed companion ledger. Independent of the four-source portal projection, with its own replay cursor. */
export class GiftLedger {
  constructor(
    readonly pool: Pool,
    readonly chain: PortalChain,
    readonly startBlock: bigint,
    readonly confirmations: bigint
  ) {
    if (startBlock < 1n || confirmations < 1n)
      throw new Error(
        "Explicit gift start block and positive confirmations required."
      );
  }
  async tick() {
    const db = await this.pool.connect(),
      scope = giftLedgerScope(this.chain);
    let locked = false;
    try {
      locked = (
        await db.query<{ locked: boolean }>(
          "SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked",
          [scope]
        )
      ).rows[0].locked;
      if (!locked) return;
      const config = await giftContracts(this.chain),
        { client } = this.chain;
      const random = await client.readContract({
        address: config.grading,
        abi: portalGradingAbi,
        functionName: "randomAdmission"
      });
      const sources: [Address, Abi][] = [
        [config.gifts, gradingGiftsAbi],
        [config.escrow, giftLinkEscrowAbi],
        [config.promo, cardPromoRegistryAbi],
        [random, portalRandomAdmissionAbi],
        [config.grading, portalGradingAbi]
      ];
      const head = await client.getBlockNumber(),
        safe = head - this.confirmations;
      if (safe < this.startBlock) return;
      let cursor: { block: string; hash: string } | undefined = (
        await db.query<{ block: string; hash: string }>(
          "SELECT block::text,hash FROM gift_v1_cursor WHERE scope=$1",
          [scope]
        )
      ).rows[0];
      if (
        cursor &&
        (await client.getBlock({ blockNumber: BigInt(cursor.block) })).hash !==
          cursor.hash
      ) {
        await db.query("BEGIN");
        try {
          await db.query("DELETE FROM gift_v1_event WHERE scope=$1", [scope]);
          await db.query("DELETE FROM gift_v1_cursor WHERE scope=$1", [scope]);
          await db.query("COMMIT");
        } catch (error) {
          await db.query("ROLLBACK");
          throw error;
        }
        cursor = undefined;
      }
      const from = cursor ? BigInt(cursor.block) + 1n : this.startBlock;
      if (from > safe) return;
      const to = from + 999n < safe ? from + 999n : safe;
      const anchor = await client.getBlock({ blockNumber: to });
      const logs = await client.getLogs({
        address: sources.map(([address]) => address),
        fromBlock: from,
        toBlock: to
      });
      const events = [];
      for (const log of logs) {
        if (
          log.blockNumber === null ||
          log.logIndex === null ||
          !log.blockHash ||
          !log.transactionHash
        )
          throw new Error("Unmined gift event.");
        if (log.blockNumber < from || log.blockNumber > to)
          throw new Error("Gift event outside confirmed range.");
        const abi = sources.find(
          ([address]) => address.toLowerCase() === log.address.toLowerCase()
        )![1];
        let event;
        try {
          event = decodeEventLog({
            abi,
            data: log.data,
            topics: log.topics,
            strict: true
          });
        } catch {
          continue;
        }
        const args = Object.fromEntries(
          Object.entries(event.args ?? {}).map(([key, value]) => [
            key,
            String(value)
          ])
        );
        events.push({ log, name: event.eventName!, args });
      }
      for (const [number, hash] of new Map(
        logs.map((log) => [log.blockNumber!, log.blockHash])
      )) {
        if ((await client.getBlock({ blockNumber: number })).hash !== hash)
          throw new Error("Gift events changed during replay.");
      }
      if (
        (await client.getBlock({ blockNumber: to })).hash !== anchor.hash ||
        (cursor &&
          (await client.getBlock({ blockNumber: BigInt(cursor.block) }))
            .hash !== cursor.hash)
      )
        throw new Error("Gift cursor changed during replay.");
      await db.query("BEGIN");
      try {
        for (const { log, name, args } of events) {
          const isGift =
            log.address.toLowerCase() === config.gifts.toLowerCase();
          await db.query(
            "INSERT INTO gift_v1_event(scope,block,block_hash,transaction_hash,log_index,source,name,gift_id,token_id,args) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING",
            [
              scope,
              log.blockNumber!.toString(),
              log.blockHash,
              log.transactionHash,
              log.logIndex,
              log.address.toLowerCase(),
              name,
              args.giftId ??
                (isGift && name === "Transfer" ? args.tokenId : null),
              isGift && name === "Transfer" ? null : (args.tokenId ?? null),
              JSON.stringify(args)
            ]
          );
        }
        await db.query(
          "INSERT INTO gift_v1_cursor(scope,block,hash) VALUES($1,$2,$3) ON CONFLICT(scope) DO UPDATE SET block=excluded.block,hash=excluded.hash",
          [scope, to.toString(), anchor.hash]
        );
        await db.query("COMMIT");
      } catch (error) {
        await db.query("ROLLBACK");
        throw error;
      }
    } finally {
      let damaged = false;
      if (locked)
        try {
          await db.query("SELECT pg_advisory_unlock(hashtextextended($1,0))", [
            scope
          ]);
        } catch {
          damaged = true;
        }
      db.release(damaged);
    }
  }
}

export async function confirmedGiftHistory(
  db: Pick<Pool, "query">,
  chain: PortalChain,
  giftId: string
) {
  const scope = giftLedgerScope(chain);
  const cursor = (
    await db.query<{ block: string; hash: string }>(
      "SELECT block::text,hash FROM gift_v1_cursor WHERE scope=$1",
      [scope]
    )
  ).rows[0];
  if (
    !cursor ||
    (await chain.client.getBlock({ blockNumber: BigInt(cursor.block) }))
      .hash !== cursor.hash
  )
    return { indexedThroughBlock: null, events: [] };
  const { rows } = await db.query(
    "SELECT name,args,block::text,transaction_hash AS hash FROM gift_v1_event WHERE scope=$1 AND gift_id=$2 ORDER BY block DESC,log_index DESC LIMIT 50",
    [scope, giftId]
  );
  const current = (
    await db.query<{ hash: string }>(
      "SELECT hash FROM gift_v1_cursor WHERE scope=$1",
      [scope]
    )
  ).rows[0];
  if (
    current?.hash !== cursor.hash ||
    (await chain.client.getBlock({ blockNumber: BigInt(cursor.block) }))
      .hash !== cursor.hash
  )
    return { indexedThroughBlock: null, events: [] };
  return { indexedThroughBlock: cursor.block, events: rows };
}
