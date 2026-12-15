import type { PoolClient } from "pg";
import type { Hex, TransactionReceipt } from "viem";
import type { OpenSeaChain } from "@protopals/yunipals-market-core/openseaRegistry";
import { marketplaceChains } from "@protopals/yunipals-market-core/registry";
import { parseSale } from "@protopals/yunipals-market-core/activity";
import {
  observeCollectionSales,
  type SaleBlock
} from "@protopals/yunipals-market-core/settledSale";
import {
  storeCollectionSale,
  wakeSaleOrderProjection
} from "./collectionSaleProjection";

type Position = { block_hash: Hex; transaction_hash: Hex };
type Retained = Position & {
  block_number: string;
  indices: number[];
  receipt: string;
  block: string;
};

// Run under the shared worker's checkpoint and consumer locks. The same
// qualification as the activity reader binds the receipt to the active source.
// Re-evaluate only entire excluded groups, never re-scan or advance the ledger.
export async function recoverCollectionSales(
  db: PoolClient,
  chain: OpenSeaChain,
  policy: string,
  after?: Position
): Promise<Position | null> {
  const { chainId } = marketplaceChains[chain];
  const limit = 4;
  const { rows } = await db.query<Retained>(
    `WITH candidates AS (
       SELECT x.chain_id,x.block_hash,x.transaction_hash,x.block_number,array_agg(x.log_index ORDER BY x.log_index) AS indices
       FROM yunipals_market.sale_exclusion x
       JOIN yunipals_market.checkpoint c USING(chain_id)
       WHERE x.chain_id=$1 AND x.canonical AND c.source='chain' AND c.name='seaport-sales'
         AND c.reader_mode='unified' AND c.last_error_code='unsupported_sale_events'
         AND x.block_number BETWEEN c.coverage_start AND c.block_number
         AND ($4::text IS NULL OR (x.block_hash,x.transaction_hash)>($4::text,$5::text))
       GROUP BY x.chain_id,x.block_hash,x.transaction_hash,x.block_number
     )
     SELECT x.block_hash,x.transaction_hash,x.block_number::text,x.indices,r.receipt::text,r.block::text
       FROM candidates x
       JOIN yunipals_market.sale_receipt r USING(chain_id,block_hash,transaction_hash)
       JOIN yunipals_market.sale_receipt_qualification q USING(chain_id,block_hash,transaction_hash)
       JOIN yunipals_market.shared_indexer_consumer i ON i.consumer=q.consumer
         AND i.chain_id=q.chain_id AND i.release_id=q.release_id AND i.source_id=q.source_id
       WHERE q.policy=$2 AND q.consumer=$3
         AND q.proof_hash='0x'||encode(sha256(convert_to(jsonb_build_object('receipt',r.receipt,'block',r.block)::text,'UTF8')),'hex')
       ORDER BY x.block_hash,x.transaction_hash LIMIT $6`,
    [
      chainId,
      policy,
      `collection-sales:${chain}`,
      after?.block_hash ?? null,
      after?.transaction_hash ?? null,
      limit
    ]
  );
  let changed = false;
  for (const row of rows) {
    const receipt = JSON.parse(row.receipt, (key, value: unknown) =>
      key === "blockNumber" && typeof value === "string" ? BigInt(value) : value
    ) as TransactionReceipt;
    const block = JSON.parse(row.block, (key, value: unknown) =>
      (key === "number" || key === "timestamp") && typeof value === "string"
        ? BigInt(value)
        : value
    ) as SaleBlock;
    if (
      block.hash.toLowerCase() !== row.block_hash ||
      block.number.toString() !== row.block_number ||
      receipt.transactionHash.toLowerCase() !== row.transaction_hash
    )
      throw new Error("Excluded sale differs from retained receipt.");
    const results = observeCollectionSales(chain, receipt, block, row.indices);
    if (!results.length || results.some(({ sale }) => !sale)) continue;
    for (const result of results) {
      const sale = parseSale(result.sale);
      await storeCollectionSale(db, chainId, {
        logIndex: result.logIndex,
        sale,
        receipt: row.receipt,
        block: row.block,
        blockNumber: block.number,
        blockHash: block.hash,
        transactionHash: receipt.transactionHash
      });
      await wakeSaleOrderProjection(db, chainId, sale);
    }
    const retired = await db.query(
      `UPDATE yunipals_market.sale_exclusion SET canonical=false
         WHERE chain_id=$1 AND block_hash=$2 AND transaction_hash=$3 AND canonical AND log_index=ANY($4::int[])`,
      [chainId, row.block_hash, row.transaction_hash, row.indices]
    );
    if (retired.rowCount !== row.indices.length)
      throw new Error("Excluded sale changed during recovery.");
    changed = true;
  }
  // Old activity pages now omit sales within their confirmed block range.
  // Expire only snapshots for this chain, without changing its replay cursor.
  if (changed) {
    await db.query(
      `UPDATE yunipals_market.checkpoint SET canonical_generation=canonical_generation+1
         WHERE source='chain' AND chain_id=$1 AND name='seaport-sales'`,
      [chainId]
    );
  }
  if (rows.length < limit) return null;
  const { block_hash, transaction_hash } = rows[rows.length - 1]!;
  return { block_hash, transaction_hash };
}
