import { setTimeout as delay } from "node:timers/promises";
import { createPool } from "@/db/pool";
import { assertReady } from "@/db/readiness";
import {
  readEnvironment,
  readOpenSeaDiscoveryEnvironment,
  readOpenSeaProbeEnvironment
} from "@/environment";
import { OpenSeaClient, OpenSeaError } from "@/opensea/client";
import { createOpenSeaRequestBudget } from "@/opensea/requestBudget";
import { OpenSeaSharedPolicyResolver } from "@/opensea/sharedPolicy";
import { OpenSeaPolicyError } from "@/opensea/policy";
import {
  OpenSeaDiscoveryError,
  claimOpenSeaDiscovery,
  isOpenSeaDiscoveryDue,
  processOpenSeaDiscoveryPage,
  readOpenSeaDiscoveryStatus,
  pruneOpenSeaDiscoveryPages
} from "@/opensea/discovery";

// Only fixed codes and numbers from our own error types; never a raw error,
// which could carry a credential or a provider response.
function failureFields(error: unknown) {
  if (error instanceof OpenSeaDiscoveryError)
    return {
      code: error.code,
      detail: error.detail ?? null,
      retryMs: error.retryMs ?? null
    };
  if (error instanceof OpenSeaError)
    return {
      code: error.code,
      detail: error.detail ?? null,
      httpStatus: error.httpStatus ?? null,
      retryMs: error.retryAfterMs ?? null
    };
  if (error instanceof OpenSeaPolicyError)
    return { code: error.code, detail: null };
  return { code: "unclassified", detail: null };
}

// Explicitly bounded, resumable provider GET ingestion. This executable never
// constructs a publication-authorized client or sends an onchain transaction.
async function main() {
  const environment = readEnvironment();
  const config = readOpenSeaDiscoveryEnvironment();
  const credential = readOpenSeaProbeEnvironment();
  const coordinator = createOpenSeaRequestBudget();
  const pool = createPool(environment);
  pool.on("error", () =>
    console.error("Discovery database connection failed.")
  );
  let stopped = false;
  const stop = () => {
    stopped = true;
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  try {
    await assertReady(pool, environment.deployment);
    if (!(await isOpenSeaDiscoveryDue(pool, config.chain))) {
      console.log(
        JSON.stringify({
          ...(await readOpenSeaDiscoveryStatus(pool, config.chain)),
          pagesProcessed: 0,
          deferred: true,
          providerWritesEnabled: false
        })
      );
      return;
    }
    const provider = new OpenSeaClient({
      apiKey: credential.apiKey,
      requestBudget: coordinator.backgroundBudget(
        { allPerHour: 180, fulfillmentPerMinute: 2 },
        {
          caller: "discovery",
          workload: "discovery",
          priority: "background"
        }
      )
    });
    const policies = new OpenSeaSharedPolicyResolver(
      coordinator.pool,
      coordinator.scope,
      provider,
      {
        maxDurationSeconds: credential.maxDurationSeconds
      }
    );
    const { collectionSlug } = (await policies.resolveBrowse(config.chain))
      .policy;
    let complete = false;
    let pages = 0;
    while (!stopped && pages < config.maxPages) {
      const scan = await claimOpenSeaDiscovery(
        pool,
        config.chain,
        "listing",
        collectionSlug
      );
      if (!scan) {
        const { scans } = await readOpenSeaDiscoveryStatus(pool, config.chain);
        const state = scans[0]?.discovery_state;
        if (state === "available" || state === "unavailable") {
          complete = state === "available";
          break;
        }
        await delay(1000);
        continue;
      }
      try {
        const result = await processOpenSeaDiscoveryPage(
          pool,
          provider,
          config.chain,
          scan,
          { scanIntervalMs: config.scanIntervalMs }
        );
        pages++;
        if (result.completed) {
          complete = true;
          break;
        }
      } catch (error) {
        console.error(
          JSON.stringify({
            event: "opensea_discovery_page_failed",
            chain: config.chain,
            side: "listing",
            ...failureFields(error)
          })
        );
        break;
      }
    }
    await pruneOpenSeaDiscoveryPages(pool);
    console.log(
      JSON.stringify(
        {
          ...(await readOpenSeaDiscoveryStatus(pool, config.chain)),
          pagesProcessed: pages,
          boundedRunComplete: complete,
          providerWritesEnabled: false
        },
        null,
        2
      )
    );
    if (!complete) process.exitCode = 1;
  } finally {
    await pool.end();
    await coordinator.close();
    process.removeListener("SIGTERM", stop);
    process.removeListener("SIGINT", stop);
  }
}
try {
  await main();
} catch (error) {
  console.error(
    JSON.stringify({
      event: "opensea_discovery_failed",
      ...failureFields(error)
    })
  );
  console.error(
    "OpenSea discovery configuration or execution failed; credentials and raw errors suppressed."
  );
  process.exitCode = 1;
}
