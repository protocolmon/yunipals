import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import pg from "pg";
import type { Address, PublicClient } from "viem";
import { migrateArena } from "./schema";
import type { ArenaIntake } from "./intake";
import {
  readArenaWalletObservation,
  refreshArenaWalletObservations
} from "./walletObservations";

test("payment reads wait for indexed block, fresh allowance and canonical observation", async () => {
  const url =
    process.env.ARENA_TEST_DATABASE_URL ??
    "postgres://postgres@127.0.0.1:55441/arena";
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(url).hostname));
  const pool = new pg.Pool({ connectionString: url });
  const contract = `0x${randomBytes(20).toString("hex")}` as Address;
  const wallet = `0x${"2".repeat(40)}` as Address;
  const deployment = `8453:${contract}:comic`;
  let canonical = true,
    allowance = 0n,
    rpc = 0;
  try {
    await migrateArena(pool);
    await pool.query(
      "INSERT INTO yunipals_arena.deployment(id,contract,start_block,indexer_mode) VALUES($1,$2,1,'unified')",
      [deployment, contract]
    );
    const service = {
      pool,
      deployment,
      contract,
      contractVersion: 3,
      ready: async () => {},
      tournamentContext: async () => ({}),
      nativeSource: {
        read: async () => ({
          indexedThroughBlock: "100",
          tournament: { state: { phase: "open" } }
        }),
        transaction: async () => ({
          inclusion: canonical ? "canonical" : "reorged",
          releaseId: "release-1"
        })
      }
    } as unknown as ArenaIntake;
    const client = {
      getBlock: async () => {
        rpc++;
        return { hash: `0x${"a".repeat(64)}` };
      },
      estimateFeesPerGas: async () => ({
        maxFeePerGas: 100n,
        maxPriorityFeePerGas: 2n
      }),
      readContract: async ({
        functionName,
        blockNumber
      }: {
        functionName: string;
        blockNumber: bigint;
      }) => {
        rpc++;
        assert.equal(blockNumber, 100n);
        return functionName === "allowance"
          ? allowance
          : functionName === "balanceOf"
            ? 4000000n
            : [true, 123n];
      },
      getBalance: async () => 500000n
    } as unknown as PublicClient;
    assert.equal(
      (await readArenaWalletObservation(service, wallet, "1")).state,
      "updating"
    );
    assert.equal(rpc, 0);
    await refreshArenaWalletObservations(service, client);
    const count = rpc;
    const observed = await readArenaWalletObservation(service, wallet, "1");
    assert.equal(observed.state, "ready");
    if (observed.state === "ready") assert.equal(observed.allowance, "0");
    assert.equal(rpc, count, "HTTP read must never call RPC");
    assert.equal(
      (await readArenaWalletObservation(service, wallet, "1", "101")).state,
      "updating"
    );
    canonical = false;
    assert.equal(
      (await readArenaWalletObservation(service, wallet, "1")).state,
      "updating"
    );
    canonical = true;
    allowance = 2000000n;
    await pool.query(
      "UPDATE yunipals_arena.wallet_observation SET checked_at=NULL WHERE deployment=$1",
      [deployment]
    );
    await refreshArenaWalletObservations(service, client);
    const updated = await readArenaWalletObservation(
      service,
      wallet,
      "1",
      "100"
    );
    assert.equal(updated.state, "ready");
    if (updated.state === "ready") assert.equal(updated.allowance, "2000000");
    await pool.query(
      "UPDATE yunipals_arena.wallet_observation SET snapshot=jsonb_set(snapshot,'{expiresAt}','0') WHERE deployment=$1",
      [deployment]
    );
    assert.equal(
      (await readArenaWalletObservation(service, wallet, "1")).state,
      "updating"
    );
  } finally {
    await pool.query(
      "DELETE FROM yunipals_arena.wallet_observation WHERE deployment=$1",
      [deployment]
    );
    await pool.query("DELETE FROM yunipals_arena.deployment WHERE id=$1", [
      deployment
    ]);
    await pool.end();
  }
});
