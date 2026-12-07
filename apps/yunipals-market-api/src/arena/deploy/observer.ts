import {
  comicArenaAbi,
  arenaComicsAbi
} from "@protopals/yunipals-market-core/comicArenaAbi";
import { createIndexerReader } from "@protopals/yunipals-indexer-server/readers";
import { sqlIdentifier } from "@protopals/yunipals-indexer-server/database";
import type { Pool } from "pg";
import type { Hex, PublicClient, Transport } from "viem";
import { base } from "viem/chains";
type BaseClient = PublicClient<Transport, typeof base>;
import { maskedRuntime, type ComicDeployPackage } from "./package";

export type DeploymentObservation = {
  state: "ready" | "waiting" | "submitted" | "indexing" | "indexed" | "invalid";
  checkedAt: number;
  message: string;
  packageHash: string;
  indexedBlock?: string;
  releaseId?: string;
  blockHash?: string;
  transactionHash?: Hex;
  arena?: string;
  comics?: string;
};
export async function deploymentWitness(
  pool: Pool,
  releaseId: string,
  receipt?: { blockNumber: bigint; blockHash: Hex }
) {
  const reader = await createIndexerReader(pool, { releaseId });
  return reader.snapshot(
    "ownership:base",
    { kind: "latest" },
    async (db, { status }) => {
      if (!status.readiness.ready || !status.anchor)
        throw Error("Waiting for the canonical Base indexer.");
      const number = BigInt(status.anchor.number);
      if (receipt) {
        if (number < receipt.blockNumber + 1n)
          throw Error("Waiting for indexed deployment confirmation.");
        const proof = await db.query(
          `SELECT 1 FROM ${sqlIdentifier(reader.release.schema)}.chain_block WHERE chain_id=8453 AND block_number=$1 AND block_hash=$2`,
          [String(receipt.blockNumber), receipt.blockHash]
        );
        if (proof.rowCount !== 1)
          throw Error("Deployment block is not in the canonical indexer.");
      }
      return {
        number,
        hash: status.anchor.hash as Hex,
        releaseId: reader.release.id
      };
    }
  );
}
export async function verifyDeployment(
  client: BaseClient,
  plan: ComicDeployPackage,
  hash: Hex
) {
  const receipt = await client.getTransactionReceipt({ hash });
  const tx = await client.getTransaction({ hash });
  const expected = plan.transaction;
  if (
    receipt.status !== "success" ||
    tx.from.toLowerCase() !== expected.from.toLowerCase() ||
    tx.to !== null ||
    tx.nonce !== expected.nonce ||
    tx.value !== 0n ||
    tx.input !== expected.data ||
    receipt.contractAddress?.toLowerCase() !==
      plan.addresses.arena.toLowerCase()
  )
    throw Error("Transaction differs from this deployment package.");
  const blockNumber = receipt.blockNumber;
  for (const [name, address] of Object.entries(plan.addresses) as [
    "arena" | "comics",
    Hex
  ][]) {
    const code = await client.getCode({ address, blockNumber });
    if (
      !code ||
      maskedRuntime(code, plan[name].immutableRanges) !==
        maskedRuntime(plan[name].runtime, plan[name].immutableRanges)
    )
      throw Error("Deployed code differs from this package.");
  }
  const at = { address: plan.addresses.arena, abi: comicArenaAbi, blockNumber };
  const names = [
    "owner",
    "lobbyOperator",
    "admissionSigner",
    "referee",
    "treasury",
    "islands",
    "paymentToken",
    "rulesHash",
    "joinWindow",
    "strategyWindow",
    "resolutionWindow",
    "entryFee",
    "winnerBps",
    "islandBps",
    "entriesPaused",
    "comics"
  ] as const;
  const expectedValues = [
    plan.config.admin,
    plan.config.lobbyOperator,
    plan.config.admissionSigner,
    plan.config.referee,
    plan.config.treasury,
    plan.config.islands,
    plan.config.paymentToken,
    plan.config.rulesHash,
    604800,
    86400,
    86400,
    2000000,
    7500,
    1250,
    true,
    plan.addresses.comics
  ];
  const values = await Promise.all(
    names.map((functionName) => client.readContract({ ...at, functionName }))
  );
  values.forEach((value, i) => {
    if (String(value).toLowerCase() !== String(expectedValues[i]).toLowerCase())
      throw Error(`Deployment setting differs: ${names[i]}`);
  });
  const collectionArena = await client.readContract({
    address: plan.addresses.comics,
    abi: arenaComicsAbi,
    functionName: "arena",
    blockNumber
  });
  if (collectionArena.toLowerCase() !== plan.addresses.arena.toLowerCase())
    throw Error("Comic minter differs.");
  return receipt;
}

export async function observeDeployment(options: {
  client: BaseClient;
  pool: Pool;
  releaseId: string;
  plan: ComicDeployPackage;
  packageHash: string;
  transactionHash?: Hex;
}): Promise<DeploymentObservation> {
  const { client, pool, releaseId, plan, packageHash, transactionHash } =
    options;
  const common = { packageHash, checkedAt: Date.now(), transactionHash };
  if ((await client.getChainId()) !== 8453)
    throw Error("Deployment observer must use Base.");
  if (transactionHash) {
    let receipt;
    try {
      receipt = await verifyDeployment(client, plan, transactionHash);
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      if (/NotFound/.test(name))
        return {
          ...common,
          state: "submitted",
          message: "Transaction submitted. Waiting for inclusion and indexing."
        };
      // Do not surface provider URLs, credentials or long calldata in public errors.
      return {
        ...common,
        state: "invalid",
        message:
          "The transaction could not be verified against this package. Keep its hash and check again."
      };
    }
    const proof = await deploymentWitness(pool, releaseId, receipt);
    if (
      (await client.getBlock({ blockNumber: receipt.blockNumber })).hash !==
      receipt.blockHash
    )
      throw Error("Deployment block changed.");
    return {
      ...common,
      state: "indexed",
      message:
        "Both contracts are deployed and indexed. Arena entries remain paused for service setup.",
      indexedBlock: String(proof.number),
      releaseId: proof.releaseId,
      blockHash: receipt.blockHash,
      ...plan.addresses
    };
  }
  const proof = await deploymentWitness(pool, releaseId);
  if (
    (await client.getBlock({ blockNumber: proof.number })).hash !== proof.hash
  )
    throw Error("RPC and indexer disagree.");
  const [nonce, pending, balance, fees, arenaCode] = await Promise.all([
    client.getTransactionCount({
      address: plan.transaction.from,
      blockNumber: proof.number
    }),
    client.getTransactionCount({
      address: plan.transaction.from,
      blockTag: "pending"
    }),
    client.getBalance({
      address: plan.transaction.from,
      blockNumber: proof.number
    }),
    client.estimateFeesPerGas(),
    client.getCode({ address: plan.addresses.arena, blockNumber: proof.number })
  ]);
  if (
    nonce !== plan.transaction.nonce ||
    pending !== nonce ||
    (arenaCode && arenaCode !== "0x")
  )
    return {
      ...common,
      state: "waiting",
      message:
        "This wallet has a pending transaction or its nonce changed. Recover the deployment hash, or refresh the prepared package."
    };
  if (balance < BigInt(plan.transaction.gas) * fees.maxFeePerGas)
    return {
      ...common,
      state: "waiting",
      message: "Add Base ETH to the admin wallet for deployment gas."
    };
  const after = await deploymentWitness(pool, releaseId);
  if (
    after.number < proof.number ||
    (await client.getBlock({ blockNumber: proof.number })).hash !== proof.hash
  )
    throw Error("Observation branch changed.");
  return {
    ...common,
    state: "ready",
    message:
      "Package ready. One wallet transaction deploys both contracts; entries start paused.",
    indexedBlock: String(proof.number),
    blockHash: proof.hash,
    releaseId: proof.releaseId
  };
}
