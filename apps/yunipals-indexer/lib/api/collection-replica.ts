import type { MiddlewareHandler } from "hono";
import type pg from "pg";

export function collectionReplicaEnabled(value: string | undefined) {
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("Invalid API_COLLECTION_REPLICA setting");
}

// Apply before registering any routes, including Solana and Discord.
export const collectionReadsOnly: MiddlewareHandler = async (c, next) => {
  if (
    !["GET", "HEAD"].includes(c.req.method) ||
    !["/health", "/ready", "/v1/tokens"].includes(c.req.path)
  )
    return c.notFound();
  await next();
  c.header("X-Collection-Replica", "1");
};

export async function assertReplicaCapacity(
  pool: Pick<pg.Pool, "query">,
  maximum: number
) {
  if (!Number.isSafeInteger(maximum) || maximum < 1 || maximum > 4)
    throw new Error("Replica requires an API pool capped at four connections");
  const { rows } = await pool.query<{ safe: boolean }>(
    `SELECT current_setting('transaction_read_only') = 'on'
      AND current_setting('default_transaction_read_only') = 'on'
      AND current_setting('max_connections')::int
        - current_setting('superuser_reserved_connections')::int
        - COUNT(*) >= $1::int + 10 AS safe
     FROM pg_stat_activity`,
    [maximum]
  );
  if (rows[0]?.safe !== true)
    throw new Error("Replica requires read-only database capacity");
}
