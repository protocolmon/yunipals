import { parseArgs } from "node:util";
import { prune } from "./ponder-cache/incremental.js";
import { MaintenanceError } from "./ponder-cache/maintenance.js";

async function main() {
  const { values } = parseArgs({
    options: {
      database: { type: "string" },
      "market-database": { type: "string" },
      schema: { type: "string" },
      "read-schema": { type: "string" },
      release: { type: "string" },
      oid: { type: "string" },
      file: { type: "string" },
      "batch-size": { type: "string" },
      rounds: { type: "string" },
      apply: { type: "boolean" }
    }
  });
  const result = await prune(
    {
      database: values.database ?? "",
      marketDatabase: values["market-database"] ?? "",
      schema: values.schema ?? "",
      readSchema: values["read-schema"] ?? "",
      release: values.release ?? "",
      oid: Number(values.oid),
      file: Number(values.file),
      batchSize: values["batch-size"]
        ? Number(values["batch-size"])
        : undefined,
      rounds: values.rounds ? Number(values.rounds) : undefined,
      apply: values.apply
    },
    process.env.PONDER_MAINTENANCE_DATABASE_URL,
    process.env.PONDER_MAINTENANCE_MARKET_URL
  );
  console.log(JSON.stringify(result));
  if (result.stats.some((s) => s.batches === 0)) process.exitCode = 2;
}
main().catch((error: unknown) => {
  // Never report connection strings, SQL parameters or raw server diagnostics.
  console.error(
    error instanceof MaintenanceError
      ? error.message
      : error instanceof Error && /^cache: [a-z A-Z]+$/.test(error.message)
        ? error.message
        : "Pruning stopped. Check timeouts, inputs and the guards in PONDER_CACHE.md."
  );
  process.exitCode = 1;
});
