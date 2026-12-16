import { createPublicClient, http } from "viem";
import { mainnet, base, polygon, bsc } from "viem/chains";
import { pool } from "../offchain/db.js";
import { readSchemaName } from "../offchain/sql.js";
import { collections, collectionSlugs } from "../constants.js";
import { collectionAbi } from "../abi.js";
import { baseRpcUrlOf, polygonRpcUrlOf, bnbRpcUrlOf } from "../rpc.js";
import { safeErrorMessage } from "../safe-error.js";
import {
  enqueuePublications,
  enqueueNativeBasePublications,
  claimPublications,
  publishJob
} from "./publish.js";
import { replayBaseMetadata } from "./base-replay.js";
import {
  createOgScanPolicy,
  inspectOgCoverage,
  OG_AUDIT_INTERVAL_MS
} from "./og-coverage.js";
import { auditArchiveUris, boundedUriResolver } from "./uri-audit.js";
import { consumeBaseMetadataPage } from "./unified-base.js";
import {
  baseMetadataIngestionMode,
  baseMetadataPointRpc,
  unifiedBaseRuntime
} from "./unified-runtime.js";
import { refreshNativeBaseMetadata } from "./native-base.js";
import {
  startNativeApproval,
  startPeriodicTask,
  type PeriodicTask
} from "./native-approval.js";

let stopping = false,
  nextBase = 0;
const tasks: PeriodicTask[] = [];
function requestStop() {
  stopping = true;
  for (const task of tasks) task.requestStop();
}
process.on("SIGTERM", requestStop);
process.on("SIGINT", requestStop);
const role = process.env.METADATA_WORKER_ROLE ?? "full";
if (role !== "full" && role !== "publish-only")
  throw new Error("Invalid metadata worker role");
const baseIngestion = baseMetadataIngestionMode();
const unifiedBase =
  role === "full" && baseIngestion === "unified"
    ? unifiedBaseRuntime()
    : undefined;
const nativeBase =
  role === "full" && baseIngestion === "native"
    ? baseMetadataPointRpc()
    : undefined;
const concurrency = Number(process.env.METADATA_CONCURRENCY ?? 8);
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 32)
  throw new Error("Invalid metadata concurrency");
const scanBatchSize = Number(process.env.METADATA_SCAN_BATCH_SIZE ?? 5000);
if (
  !Number.isInteger(scanBatchSize) ||
  scanBatchSize < 1 ||
  scanBatchSize > 10000
)
  throw new Error("Invalid metadata scan batch size");
const enqueueIntervalMs = Number(
  process.env.METADATA_ENQUEUE_INTERVAL_MS ?? 5000
);
if (
  !Number.isInteger(enqueueIntervalMs) ||
  enqueueIntervalMs < 1000 ||
  enqueueIntervalMs > 300000
)
  throw new Error("Invalid metadata enqueue interval");
const clients = {
  ethereum: createPublicClient({
    chain: mainnet,
    transport: http(process.env.PONDER_RPC_URL_1, {
      timeout: 15000,
      retryCount: 1
    })
  }),
  base: createPublicClient({
    chain: base,
    transport: http(baseRpcUrlOf(), { timeout: 15000, retryCount: 1 })
  }),
  polygon: createPublicClient({
    chain: polygon,
    transport: http(polygonRpcUrlOf(), { timeout: 15000, retryCount: 1 })
  }),
  bnb: createPublicClient({
    chain: bsc,
    transport: http(bnbRpcUrlOf(), { timeout: 15000, retryCount: 1 })
  })
};
const resolveUri = boundedUriResolver(async (collection, tokenId) =>
  clients[collection].readContract({
    address: collections[collection].address,
    abi: collectionAbi,
    functionName: "tokenURI",
    args: [BigInt(tokenId)]
  })
);

async function checkBase(work: () => Promise<unknown>) {
  try {
    await work();
    await pool.query(
      "UPDATE metadata.publication_runtime SET base_error=NULL,base_checked_at=now() WHERE singleton"
    );
  } catch (error) {
    await pool.query(
      "UPDATE metadata.publication_runtime SET base_error='base_replay_unavailable',base_checked_at=now() WHERE singleton"
    );
    console.error("Base metadata replay deferred", safeErrorMessage(error));
  }
}

// These tasks have independent clocks. Provider delays in a sample must
// never prevent Base approval, job claims or the publication heartbeat.
const onError = (error: unknown) =>
  console.error("Metadata archive worker deferred", safeErrorMessage(error));
if (nativeBase)
  tasks.push(
    startNativeApproval(
      () => checkBase(() => refreshNativeBaseMetadata(pool, nativeBase)),
      { onError }
    )
  );

if (role === "full") {
  const shouldScan = createOgScanPolicy((collection, release) =>
    inspectOgCoverage(pool, readSchemaName, release, collection)
  );
  tasks.push(
    startPeriodicTask(
      async () => {
        if (nativeBase) {
          try {
            await enqueueNativeBasePublications(
              pool,
              readSchemaName,
              scanBatchSize
            );
          } catch (error) {
            console.error(
              "Native Base publication discovery deferred",
              safeErrorMessage(error)
            );
          }
        }
        await enqueuePublications(
          pool,
          readSchemaName,
          scanBatchSize,
          async (collection, release, readiness) =>
            !stopping &&
            (await shouldScan(collection, release, readiness)) &&
            !stopping
        );
      },
      enqueueIntervalMs,
      { onError }
    )
  );

  tasks.push(
    startPeriodicTask(
      async () => {
        for (const collection of collectionSlugs) {
          if (stopping) break;
          try {
            const sampled = await auditArchiveUris(
              pool,
              readSchemaName,
              resolveUri,
              8,
              collection
            );
            console.info("OG URI audit", collection, sampled);
          } catch (error) {
            console.error(
              "OG URI audit deferred",
              collection,
              safeErrorMessage(error)
            );
          }
        }
      },
      OG_AUDIT_INTERVAL_MS,
      { onError }
    )
  );
}

try {
  while (!stopping) {
    try {
      if (role === "full" && !nativeBase && Date.now() >= nextBase) {
        await checkBase(async () =>
          unifiedBase
            ? consumeBaseMetadataPage(
                pool,
                await unifiedBase.reader(),
                unifiedBase.rpc
              )
            : replayBaseMetadata(pool, process.env, {
                advance: true,
                maxRanges: 2,
                stopping: () => stopping
              })
        );
        nextBase = Date.now() + 15000;
      }
      const jobs = await claimPublications(pool, concurrency);
      const results = await Promise.allSettled(
        jobs.map((job) => publishJob(pool, readSchemaName, job, resolveUri))
      );
      for (const result of results)
        if (result.status === "rejected")
          console.error(
            "Local publication failed; lease will expire",
            safeErrorMessage(result.reason)
          );
      await pool.query(
        "UPDATE metadata.publication_runtime SET last_worker_at=now() WHERE singleton"
      );
      if (!jobs.length)
        await new Promise((resolve) => setTimeout(resolve, 2000));
    } catch (error) {
      console.error(
        "Metadata archive worker deferred",
        safeErrorMessage(error)
      );
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
} finally {
  try {
    requestStop();
    await Promise.all(tasks.map((task) => task.stop()));
  } finally {
    await unifiedBase?.close();
    await pool.end();
  }
}
