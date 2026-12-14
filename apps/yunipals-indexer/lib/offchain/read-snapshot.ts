import { AsyncLocalStorage } from "node:async_hooks";
import type { Pool, PoolClient } from "pg";

type Proof = { fingerprint: string };
type Snapshot = {
  pool: Pool;
  client?: PoolClient;
  opening?: Promise<PoolClient>;
  closing?: Promise<void>;
  proof?: Proof;
  queue: Promise<void>;
  failed: boolean;
  savepoint: number;
  validate: (client: PoolClient) => Promise<Proof>;
};
const storage = new AsyncLocalStorage<Snapshot>();
const originals = new WeakMap<Pool, Pool>();
const original = (pool: Pool) => originals.get(pool) ?? pool;

// pg-pool removes its idle error listener during checkout. A disconnect
// between queries is an event on the client, not a rejected query promise.
const disconnected = new WeakMap<PoolClient, Error>();
function onDisconnect(this: PoolClient, error: Error) {
  if (disconnected.has(this)) return;
  const code = "code" in error && error.code === "25P03" ? "25P03" : "08006";
  disconnected.set(
    this,
    Object.assign(new Error("API database connection lost", { cause: error }), {
      code
    })
  );
  console.error("API database client disconnected", { code });
}
function guardClient(client: PoolClient) {
  client.on("error", onDisconnect);
}
function unguardClient(_error: unknown, client: PoolClient) {
  client.off("error", onDisconnect);
  disconnected.delete(client);
}
function assertConnected(client: PoolClient) {
  const error = disconnected.get(client);
  if (error) throw error;
}

async function finishTransaction(client: PoolClient, commit: boolean) {
  let discard = true;
  try {
    assertConnected(client);
    await client.query(commit ? "COMMIT" : "ROLLBACK");
    discard = false;
  } finally {
    client.release(discard);
  }
}

async function open(snapshot: Snapshot) {
  return (snapshot.opening ??= (async () => {
    const client = await snapshot.pool.connect();
    snapshot.client = client;
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    assertConnected(client);
    snapshot.proof = await snapshot.validate(client);
    return client;
  })());
}
function submit<T>(
  snapshot: Snapshot,
  task: (client: PoolClient) => Promise<T>
) {
  if (snapshot.closing)
    return Promise.reject(new Error("Read snapshot closed"));
  const pending = snapshot.queue.then(async () => {
    const client = await open(snapshot);
    assertConnected(client);
    return task(client);
  });
  snapshot.queue = pending.then(
    () => undefined,
    () => {
      snapshot.failed = true;
    }
  );
  return pending;
}

/** Existing promise-based API readers use this pool without changing workers. */
export function requestSnapshotPool(pool: Pool): Pool {
  if (originals.has(pool)) return pool;
  // Some in-memory adapters only implement query and connect.
  if (pool.on && !pool.listeners("acquire").includes(guardClient)) {
    pool.on("acquire", guardClient);
    pool.on("release", unguardClient);
  }
  const wrapped = new Proxy(pool, {
    get(target, key) {
      if (key === "query")
        return (...args: unknown[]) => {
          const snapshot = storage.getStore();
          if (!snapshot || snapshot.pool !== pool)
            return Reflect.apply(target.query, target, args);
          if (typeof args.at(-1) === "function")
            throw new Error("Request snapshots require promise queries.");
          return submit(snapshot, (client) =>
            Reflect.apply(client.query, client, args)
          );
        };
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
  originals.set(wrapped, pool);
  return wrapped;
}

function closeSnapshot(snapshot: Snapshot, succeeded: boolean) {
  return (snapshot.closing ??= snapshot.queue.then(() => {
    if (snapshot.client)
      return finishTransaction(snapshot.client, succeeded && !snapshot.failed);
  }));
}

/** Drain local reads before waiting for work owned by another request. */
export async function finishRequestReads(pool: Pool) {
  const snapshot = storage.getStore();
  if (snapshot?.pool === original(pool)) await closeSnapshot(snapshot, true);
}

/** Opening is lazy: parsing and ENS resolution happen before a database lease. */
export async function withOwnershipRequest<T>(
  pool: Pool,
  validate: Snapshot["validate"],
  task: () => Promise<T>
): Promise<T> {
  const snapshot: Snapshot = {
    pool: original(pool),
    validate,
    queue: Promise.resolve(),
    failed: false,
    savepoint: 0
  };
  let succeeded = false;
  try {
    const result = await storage.run(snapshot, task);
    succeeded = true;
    return result;
  } finally {
    await closeSnapshot(snapshot, succeeded);
  }
}

export function ownershipRequestFingerprint() {
  return storage.getStore()?.proof?.fingerprint ?? null;
}

/** Callbacks use only the provided client. Local planner settings are scoped
 * to a savepoint so count settings cannot leak into later point enrichment. */
export async function apiReadTransaction<T>(
  pool: Pick<Pool, "connect">,
  task: (client: PoolClient) => Promise<T>
): Promise<T> {
  const snapshot = storage.getStore();
  if (snapshot && snapshot.pool === original(pool as Pool)) {
    return submit(snapshot, async (client) => {
      const savepoint = `api_read_${++snapshot.savepoint}`;
      await client.query(`SAVEPOINT ${savepoint}`);
      try {
        return await task(client);
      } finally {
        await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
        await client.query(`RELEASE SAVEPOINT ${savepoint}`);
      }
    });
  }
  const client = await pool.connect();
  let succeeded = false;
  try {
    await client.query("BEGIN READ ONLY");
    assertConnected(client);
    const result = await task(client);
    succeeded = true;
    return result;
  } finally {
    await finishTransaction(client, succeeded);
  }
}

/** General read-only request snapshot for adapters without an ownership-policy proof. */
export function withDatabaseReadSnapshot<T>(
  pool: Pool,
  task: () => Promise<T>
): Promise<T> {
  return withOwnershipRequest(
    pool,
    async () => ({ fingerprint: "database-snapshot" }),
    task
  );
}
