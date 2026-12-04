import { indexPortalStatus } from "../lib/portals/status-index.js";
import { loadEnvFile } from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { createPortalRuntime } from "../lib/portals/runtime.js";
import { indexCompetitions } from "../lib/portals/competition-index.js";

if (process.env.PORTALS_ENV_FILE) loadEnvFile(process.env.PORTALS_ENV_FILE);

async function main() {
  if (process.env.PORTALS_COMPETITION_INDEX_ENABLED !== "true")
    throw new Error(
      "Enable PORTALS_COMPETITION_INDEX_ENABLED to start the competition read-model consumer."
    );
  const runtime = await createPortalRuntime();
  const abort = new AbortController();
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, () => abort.abort());
  try {
    if (process.argv.includes("--once")) {
      console.log(
        JSON.stringify({
          competitions: await indexCompetitions(runtime, true),
          portals: await indexPortalStatus(runtime, true)
        })
      );
      return;
    }
    let metadataAt = 0;
    while (!abort.signal.aborted) {
      try {
        const refresh = Date.now() - metadataAt >= 60000;
        await indexCompetitions(runtime, refresh);
        if (refresh) metadataAt = Date.now();
      } catch {
        console.error("Competition read model could not refresh; retrying.");
      }
      try {
        await indexPortalStatus(runtime);
      } catch {
        console.error("Portal display read model could not refresh; retrying.");
      }
      await delay(5000, undefined, { signal: abort.signal }).catch((error) => {
        if (!abort.signal.aborted) throw error;
      });
    }
  } finally {
    await runtime.close();
  }
}
main().catch(() => {
  console.error(
    "Competition index could not start. Check its database and RPC configuration."
  );
  process.exitCode = 1;
});
