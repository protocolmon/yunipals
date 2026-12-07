import { createServer } from "node:http";
import { readFile, writeFile, rename } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { createPublicClient, http, type Hex } from "viem";
import { base } from "viem/chains";
import { assertPackage, sha256, type ComicDeployPackage } from "./package";
import { observeDeployment, type DeploymentObservation } from "./observer";

// Standalone operator service. It has a read-only indexer connection and no signer.
const config = JSON.parse(
  await readFile(process.env.COMIC_DEPLOY_CONFIG!, "utf8")
) as {
  directory: string;
  stateDirectory: string;
  rpcUrl: string;
  databaseUrl: string;
  releaseId: string;
  origin: string;
  port: number;
};
const raw = await readFile(join(config.directory, "deployment.json"));
const plan = JSON.parse(raw.toString()) as ComicDeployPackage;
assertPackage(plan);
const packageHash = sha256(raw);
const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: 2,
  options: "-c default_transaction_read_only=on -c statement_timeout=5000"
});
const client = createPublicClient({
  chain: base,
  transport: http(config.rpcUrl, { timeout: 15000, retryCount: 0 }),
  cacheTime: 0
});
const observations = new Map<string, DeploymentObservation>();
const tracked = new Set<Hex>();
let requestedAt = Date.now();
let persist = Promise.resolve();
const stateFile = join(config.stateDirectory, "tracked.json");
try {
  for (const hash of JSON.parse(await readFile(stateFile, "utf8")) as string[])
    if (/^0x[0-9a-f]{64}$/.test(hash) && tracked.size < 16)
      tracked.add(hash as Hex);
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}
async function tick() {
  for (const transactionHash of [undefined, ...tracked]) {
    let result: DeploymentObservation;
    try {
      result = await observeDeployment({
        client,
        pool,
        releaseId: config.releaseId,
        plan,
        packageHash,
        transactionHash
      });
    } catch {
      result = {
        state: transactionHash ? "indexing" : "waiting",
        checkedAt: Date.now(),
        packageHash,
        transactionHash,
        message:
          "Waiting for fresh canonical indexer confirmation. Nothing has been resubmitted."
      };
    }
    observations.set(transactionHash ?? "", result);
  }
  await writeFile(
    join(config.stateDirectory, "observations.tmp"),
    JSON.stringify([...observations.values()])
  );
  await rename(
    join(config.stateDirectory, "observations.tmp"),
    join(config.stateDirectory, "observations.json")
  );
}
let stopped = false;
void (async () => {
  while (!stopped) {
    try {
      if (
        Date.now() - requestedAt < 120000 ||
        [...observations.values()].some(
          (value) =>
            value.transactionHash &&
            ["submitted", "indexing"].includes(value.state)
        )
      )
        await tick();
    } catch {
      /* Retry without exposing connection details. */
    }
    await new Promise((resolve) => setTimeout(resolve, 10000));
  }
})();
const staticFiles: Record<string, string> = {
  "/": "text/html",
  "/launch.js": "text/javascript",
  "/deployment.json": "application/json",
  "/solc-standard-input.json": "application/json",
  "/rehearsal.json": "application/json",
  "/cover.webp": "image/webp"
};
const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
  );
  const reply = (code: number, body: unknown) => {
    res.writeHead(code, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  try {
    const url = new URL(req.url!, "http://localhost");
    if (req.method === "GET" && url.pathname === "/status") {
      const hash = url.searchParams.get("hash") ?? "";
      if (hash && !/^0x[0-9a-f]{64}$/.test(hash))
        return reply(400, { error: "Invalid transaction hash" });
      requestedAt = Date.now();
      const stored = observations.get(hash);
      if (!stored || Date.now() - stored.checkedAt > 30000)
        return reply(200, {
          state: "waiting",
          packageHash,
          checkedAt: 0,
          message: "Waiting for a fresh indexed observation."
        });
      return reply(200, stored);
    }
    if (req.method === "POST" && url.pathname === "/track") {
      if (req.headers.origin !== config.origin)
        return reply(403, { error: "Origin not allowed" });
      let body = "";
      for await (const chunk of req) {
        body += String(chunk);
        if (body.length > 200)
          return reply(413, { error: "Request too large" });
      }
      const { hash } = JSON.parse(body) as { hash: Hex };
      if (!/^0x[0-9a-f]{64}$/.test(hash))
        return reply(400, { error: "Invalid transaction hash" });
      if (!tracked.has(hash) && tracked.size >= 16)
        return reply(429, { error: "Deployment tracking queue full" });
      tracked.add(hash);
      requestedAt = Date.now();
      persist = persist
        .catch(() => {})
        .then(async () => {
          await writeFile(stateFile + ".tmp", JSON.stringify([...tracked]));
          await rename(stateFile + ".tmp", stateFile);
        });
      await persist;
      return reply(202, { state: "submitted", packageHash });
    }
    if (req.method === "GET" && staticFiles[url.pathname]) {
      const data = await readFile(
        join(
          config.directory,
          url.pathname === "/" ? "index.html" : url.pathname.slice(1)
        )
      );
      res.writeHead(200, { "Content-Type": staticFiles[url.pathname] });
      res.end(data);
      return;
    }
    reply(404, { error: "Not found" });
  } catch {
    reply(503, { error: "Deployment page temporarily unavailable" });
  }
});
server.listen(config.port, "127.0.0.1");
process.on("SIGTERM", () => {
  stopped = true;
  server.close();
  void pool.end().then(() => process.exit(0));
});
