import { parseArgs } from "node:util";
import pg from "pg";

import { retainCheckpointCache } from "../lib/offchain/checkpoint-retention.js";

const { values } = parseArgs({
  options: {
    chain: { type: "string" },
    batch: { type: "string", default: "1000" },
    apply: { type: "string" }
  }
});
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const result = await retainCheckpointCache(client, {
    chain: Number(values.chain),
    batch: Number(values.batch),
    apply: values.apply
  });
  console.log(JSON.stringify(result));
} finally {
  await client.end();
}
