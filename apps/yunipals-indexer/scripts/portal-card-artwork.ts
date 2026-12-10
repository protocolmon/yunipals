import { loadEnvFile } from "node:process";
import { createPortalArtifactRuntime } from "../lib/portals/artifact-runtime.js";
import { connectPortalChain } from "../lib/portals/chain.js";
import { backfillPublishedCardArtwork } from "../lib/portals/published-card.js";

if (process.env.PORTALS_ENV_FILE) loadEnvFile(process.env.PORTALS_ENV_FILE);
async function main() {
  const runtime = createPortalArtifactRuntime();
  try {
    const chain = await connectPortalChain();
    console.log(
      JSON.stringify(await backfillPublishedCardArtwork({ ...runtime, chain }))
    );
  } finally {
    await runtime.close();
  }
}
main().catch(() => {
  console.error(
    "Card artwork backfill failed. Completed rows are retained; rerun after restoring database and RPC access."
  );
  process.exitCode = 1;
});
