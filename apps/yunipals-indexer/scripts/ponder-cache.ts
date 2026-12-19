import { parseArgs } from "node:util";
import { z } from "zod";

import { maintain, MaintenanceError } from "./ponder-cache/maintenance.js";

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      database: { type: "string" },
      schema: { type: "string" },
      "market-database": { type: "string" },
      "read-schema": { type: "string" },
      "available-gib": { type: "string" },
      "writers-paused": { type: "boolean" },
      "backup-verified": { type: "boolean" },
      "release-verified": { type: "boolean" }
    }
  });
  const [operation] = z
    .tuple([z.enum(["plan", "apply", "verify", "rollback", "release"])])
    .parse(positionals);
  const result = await maintain(
    {
      operation,
      database: values.database ?? "",
      schema: values.schema ?? "",
      marketDatabase: values["market-database"],
      readSchema: values["read-schema"],
      availableGiB: Number(values["available-gib"]),
      writersPaused: values["writers-paused"],
      backupVerified: values["backup-verified"],
      acceptRelease: values["release-verified"]
    },
    process.env.PONDER_MAINTENANCE_DATABASE_URL,
    process.env.PONDER_MAINTENANCE_MARKET_URL
  );
  console.log(JSON.stringify(result));
}

main().catch((error: unknown) => {
  const code =
    error && typeof error === "object" && "code" in error
      ? String(error.code)
      : "";
  console.error(
    error instanceof MaintenanceError ||
      (error instanceof Error &&
        code === "P0001" &&
        /^cache: [a-z A-Z]+$/.test(error.message))
      ? error.message
      : code === "55P03"
        ? "Cache is busy. Check writers and readers before retrying."
        : "Cache operation failed. Check PONDER_CACHE.md, the configuration and database logs."
  );
  process.exitCode = 1;
});
