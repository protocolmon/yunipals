import { loadEnvFile } from "node:process";
import { createPortalArtifactRuntime } from "../lib/portals/artifact-runtime.js";
import { backfillPortalThumbnails } from "../lib/portals/thumbnails.js";

if (process.env.PORTALS_ENV_FILE) loadEnvFile(process.env.PORTALS_ENV_FILE);
async function main() {
  const runtime = createPortalArtifactRuntime();
  try {
    console.log(JSON.stringify(await backfillPortalThumbnails(runtime)));
  } finally {
    await runtime.close();
  }
}
main().catch(() => {
  console.error(
    "Thumbnail backfill failed. Check publication files and database permissions; completed previews are retained and a rerun resumes safely."
  );
  process.exitCode = 1;
});
