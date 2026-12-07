import { erc20Abi, type Address, type PublicClient } from "viem";
import { comicArenaAbi } from "@protopals/yunipals-market-core/comicArenaAbi";
import { ARENA_USDC } from "@protopals/yunipals-market-core/arena";
import type { PoolClient } from "pg";
import { ArenaIntake, ArenaRequestError } from "./intake";

export type ArenaWalletObservation = {
  state: "ready";
  wallet: Address;
  tournamentId: string;
  contract: Address;
  indexedBlock: string;
  blockHash: `0x${string}`;
  releaseId: string;
  expiresAt: number;
  allowance: string;
  usdcBalance: string;
  nativeBalance: string;
  firstEntry: boolean;
  value: string;
  maxFeePerGas: string;
  maxPriorityFeePerGas: string;
};
const witnessHash = `0x${"0".repeat(64)}`;

export async function migrateArenaWalletObservations(db: PoolClient) {
  await db.query(`CREATE TABLE IF NOT EXISTS yunipals_arena.wallet_observation (
    deployment text NOT NULL REFERENCES yunipals_arena.deployment(id),
    wallet text NOT NULL, tournament_id numeric(78) NOT NULL,
    requested_at timestamptz NOT NULL DEFAULT now(), checked_at timestamptz,
    snapshot jsonb, PRIMARY KEY(deployment,wallet,tournament_id))`);
}

/** HTTP only schedules work and reads stored, canonically witnessed observations. */
export async function readArenaWalletObservation(
  service: ArenaIntake,
  wallet: Address,
  id: string,
  minimumBlock = "0"
) {
  if (!/^[1-9][0-9]{0,77}$/.test(id) || !/^[0-9]{1,78}$/.test(minimumBlock))
    throw new ArenaRequestError(400, "Invalid payment observation request.");
  await service.ready();
  await service.tournamentContext(id);
  await service.pool.query(
    `INSERT INTO yunipals_arena.wallet_observation(deployment,wallet,tournament_id)
    VALUES($1,$2,$3) ON CONFLICT(deployment,wallet,tournament_id) DO UPDATE SET requested_at=now()`,
    [service.deployment, wallet.toLowerCase(), id]
  );
  const row = (
    await service.pool.query<{ snapshot: ArenaWalletObservation | null }>(
      "SELECT snapshot FROM yunipals_arena.wallet_observation WHERE deployment=$1 AND wallet=$2 AND tournament_id=$3",
      [service.deployment, wallet.toLowerCase(), id]
    )
  ).rows[0];
  const saved = row?.snapshot;
  if (
    !saved ||
    saved.expiresAt <= Date.now() ||
    BigInt(saved.indexedBlock) < BigInt(minimumBlock)
  )
    return { state: "updating" as const };
  const proof = await service.nativeSource!.transaction!(witnessHash, {
    blockNumber: BigInt(saved.indexedBlock),
    blockHash: saved.blockHash
  });
  if (proof.inclusion !== "canonical" || proof.releaseId !== saved.releaseId)
    return { state: "updating" as const };
  return saved;
}

/** Runs with the indexer-side transaction observer, never in an HTTP request. */
export async function refreshArenaWalletObservations(
  service: ArenaIntake,
  client: PublicClient
) {
  if (service.contractVersion !== 3) return;
  const rows = (
    await service.pool.query<{ wallet: Address; id: string }>(
      `SELECT wallet,tournament_id::text AS id FROM yunipals_arena.wallet_observation WHERE deployment=$1
     AND requested_at>now()-interval '2 minutes' AND (checked_at IS NULL OR checked_at<now()-interval '5 seconds')
     ORDER BY checked_at NULLS FIRST LIMIT 10`,
      [service.deployment]
    )
  ).rows;
  for (const row of rows) {
    try {
      const observed = await service.nativeSource!.read(row.id);
      if (!observed.tournament || observed.tournament.state.phase !== "open") {
        await service.pool.query(
          "UPDATE yunipals_arena.wallet_observation SET snapshot=NULL,checked_at=now() WHERE deployment=$1 AND wallet=$2 AND tournament_id=$3",
          [service.deployment, row.wallet, row.id]
        );
        continue;
      }
      const blockNumber = BigInt(observed.indexedThroughBlock);
      const block = await client.getBlock({ blockNumber });
      const proof = await service.nativeSource!.transaction!(witnessHash, {
        blockNumber,
        blockHash: block.hash
      });
      if (proof.inclusion !== "canonical") continue;
      const fees = await client.estimateFeesPerGas({
        chain: undefined,
        type: "eip1559"
      });
      const [allowance, balance, native, quote] = await Promise.all([
        client.readContract({
          address: ARENA_USDC,
          abi: erc20Abi,
          functionName: "allowance",
          args: [row.wallet, service.contract],
          blockNumber
        }),
        client.readContract({
          address: ARENA_USDC,
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [row.wallet],
          blockNumber
        }),
        client.getBalance({ address: row.wallet, blockNumber }),
        client.readContract({
          address: service.contract,
          abi: comicArenaAbi,
          functionName: "quoteJoin",
          args: [BigInt(row.id), fees.maxFeePerGas],
          blockNumber
        })
      ]);
      if ((await client.getBlock({ blockNumber })).hash !== block.hash)
        continue;
      const current = await service.nativeSource!.transaction!(witnessHash, {
        blockNumber,
        blockHash: block.hash
      });
      if (
        current.inclusion !== "canonical" ||
        current.releaseId !== proof.releaseId
      )
        continue;
      const snapshot: ArenaWalletObservation = {
        state: "ready",
        wallet: row.wallet,
        contract: service.contract,
        tournamentId: row.id,
        indexedBlock: String(blockNumber),
        blockHash: block.hash,
        releaseId: proof.releaseId,
        expiresAt: Date.now() + 20000,
        allowance: String(allowance),
        usdcBalance: String(balance),
        nativeBalance: String(native),
        firstEntry: quote[0],
        value: String(quote[1]),
        maxFeePerGas: String(fees.maxFeePerGas),
        maxPriorityFeePerGas: String(fees.maxPriorityFeePerGas)
      };
      await service.pool.query(
        "UPDATE yunipals_arena.wallet_observation SET snapshot=$4,checked_at=now() WHERE deployment=$1 AND wallet=$2 AND tournament_id=$3",
        [service.deployment, row.wallet, row.id, snapshot]
      );
    } catch {
      // Old observations expire. An unavailable source never fabricates a balance.
      await service.pool.query(
        "UPDATE yunipals_arena.wallet_observation SET snapshot=NULL,checked_at=now() WHERE deployment=$1 AND wallet=$2 AND tournament_id=$3",
        [service.deployment, row.wallet, row.id]
      );
    }
  }
}
