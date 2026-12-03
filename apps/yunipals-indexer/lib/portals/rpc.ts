import {
  createPublicClient,
  custom,
  BaseError,
  HttpRequestError,
  TimeoutError,
  fallback,
  http,
  type Address,
  type Chain,
  type Hex
} from "viem";
import { base, baseSepolia } from "viem/chains";

export function portalRpcClient(urls: readonly string[], chainId: number) {
  const chain: Chain | undefined =
    chainId === base.id
      ? base
      : chainId === baseSepolia.id
        ? baseSepolia
        : undefined;
  return createPublicClient({
    chain,
    // Viem groups only calls with the same block and no sender/value overrides.
    // Account-specific simulations remain direct calls. Local chains need no
    // extra deployment; retain direct reads there.
    batch: chain ? { multicall: { wait: 10 } } : undefined,
    transport: portalRpcTransport(urls, chainId)
  });
}

export function portalLogBlockRange(env: NodeJS.ProcessEnv) {
  const value = env.PORTALS_LOG_BLOCK_RANGE ?? "2000";
  if (!/^[1-9][0-9]{0,3}$/.test(value) || Number(value) > 2000)
    throw new Error("PORTALS_LOG_BLOCK_RANGE must be between 1 and 2000.");
  return BigInt(value);
}

export function portalRpcUrls(env: NodeJS.ProcessEnv) {
  const values = [
    env.PORTALS_RPC_URL,
    ...(env.PORTALS_RPC_FALLBACK_URLS ?? "").split(",")
  ]
    .map((value) => value?.trim())
    .filter((value): value is string => !!value);
  const urls = [...new Set(values)];
  if (!env.PORTALS_RPC_URL?.trim() || urls.length > 3)
    throw new Error(
      "Configure a portal RPC and at most two fallback endpoints."
    );
  for (const value of urls) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new Error("Invalid portal RPC configuration.");
    }
    const gateway =
      env.PORTALS_RPC_GATEWAY === "true" &&
      ["127.0.0.1", "[::1]"].includes(url.hostname) &&
      ["/", "/foreground"].includes(url.pathname) &&
      !url.search;
    const local =
      env.PORTALS_ALLOW_LOCAL_CHAIN === "true" &&
      Number(env.PORTALS_CHAIN_ID) === 31337 &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (
      (url.protocol !== "https:" &&
        !((local || gateway) && url.protocol === "http:")) ||
      url.username ||
      url.password ||
      url.hash
    )
      throw new Error(
        "Portal RPC endpoints must use HTTPS without URL user information."
      );
  }
  return urls;
}

const portalRpcTimeoutMs = 3_000;
const portalRpcCooldownMs = 30_000;

// Spread bursts from parallel quote/standings reads. Keep the queue bounded so
// overload can fall through to another endpoint instead of growing indefinitely.
function readPacer() {
  let nextStart = 0;
  let waiting = 0;
  return async () => {
    if (waiting >= 128) throw new Error("Portal RPC read queue is full.");
    const now = Date.now();
    const start = Math.max(now, nextStart);
    nextStart = start + 100;
    waiting++;
    try {
      if (start > now)
        await new Promise((resolve) => setTimeout(resolve, start - now));
    } finally {
      waiting--;
    }
  };
}

const sharedReadMethods = new Set([
  "eth_chainId",
  "eth_blockNumber",
  "eth_call",
  "eth_getCode",
  "eth_getBalance",
  "eth_getBlockByNumber",
  "eth_getBlockByHash",
  "eth_getLogs",
  "eth_getTransactionByHash",
  "eth_getTransactionReceipt"
]);

/** A startup failure caused by an RPC endpoint. Never includes endpoint URLs. */
export class PortalRpcStartupError extends Error {}

function providerFailure(error: unknown) {
  if (!(error instanceof BaseError)) return true;
  // RPC/application errors (for example a contract revert or invalid params)
  // are not evidence that the endpoint itself is unavailable.
  const transportError = error.walk(
    (cause) =>
      cause instanceof HttpRequestError || cause instanceof TimeoutError
  );
  return (
    transportError instanceof HttpRequestError ||
    transportError instanceof TimeoutError ||
    [-32603, -32005, -32016, -32090].includes(
      Number((error.walk() as { code?: number }).code)
    )
  );
}

export function portalRpcTransport(
  urls: readonly string[],
  chainId: number,
  report: (event: {
    event: "portal_rpc_unavailable" | "portal_rpc_recovered";
    endpoint: number;
    retryAfterMs?: number;
    httpStatus?: number;
    rpcCode?: number;
  }) => void = (event) => console.warn(JSON.stringify(event))
) {
  if (!urls.length) throw new Error("A portal RPC endpoint is required.");
  const pool = fallback(
    urls.map((url, index) => {
      const gateway = new URL(url).protocol === "http:" && chainId !== 31337;
      const endpoint = http(url, {
        timeout: gateway ? 30_000 : portalRpcTimeoutMs,
        retryCount: 0
      })({});
      let verified = false;
      let retryAt = 0;
      let failures = 0;
      let probing = false;
      let generation = 0;
      let wrongChain = false;
      let verification: Promise<void> | undefined;
      const pace = readPacer();
      const verifyChain = () => {
        verification ??= (async () => {
          const found = await endpoint.request({ method: "eth_chainId" });
          if (Number(found) !== chainId) {
            wrongChain = true;
            throw new PortalRpcStartupError(
              `Portal RPC ${index + 1} is on the wrong chain.`
            );
          }
          verified = true;
        })().finally(() => {
          verification = undefined;
        });
        return verification;
      };
      return custom(
        {
          async request(args) {
            // The gateway owns provider pacing, cooldowns and budgets. Do not
            // quarantine the whole gateway after one failed/denied request:
            // other methods and recovered free providers can still succeed.
            if (gateway) {
              if (wrongChain)
                throw new PortalRpcStartupError("Portal RPC chain mismatch.");
              if (!verified) await verifyChain();
              return endpoint.request(args);
            }
            if (wrongChain || retryAt > Date.now() || probing)
              throw new Error(
                `Portal RPC ${index + 1} is temporarily unavailable.`
              );
            // Recheck after waiting: another in-flight call may have ejected
            // this provider. Queued work should fail over without hitting it.
            await pace();
            if (wrongChain || retryAt > Date.now() || probing)
              throw new Error(
                `Portal RPC ${index + 1} is temporarily unavailable.`
              );
            const recovering = retryAt > 0;
            if (recovering) probing = true;
            const attemptGeneration = generation;
            try {
              if (!verified || recovering) await verifyChain();
              const result = await endpoint.request(args);
              if (attemptGeneration === generation) {
                if (recovering)
                  report({
                    event: "portal_rpc_recovered",
                    endpoint: index + 1
                  });
                retryAt = 0;
                failures = 0;
              }
              return result;
            } catch (error) {
              if (
                !wrongChain &&
                attemptGeneration === generation &&
                providerFailure(error)
              ) {
                generation++;
                retryAt =
                  Date.now() +
                  Math.min(
                    300_000,
                    portalRpcCooldownMs * 2 ** Math.min(failures++, 4)
                  );
                const transportError =
                  error instanceof BaseError
                    ? error.walk((cause) => cause instanceof HttpRequestError)
                    : undefined;
                const rpcCode =
                  error instanceof BaseError
                    ? (error.walk() as { code?: unknown }).code
                    : undefined;
                report({
                  event: "portal_rpc_unavailable",
                  endpoint: index + 1,
                  retryAfterMs: retryAt - Date.now(),
                  httpStatus:
                    transportError instanceof HttpRequestError
                      ? transportError.status
                      : undefined,
                  rpcCode: typeof rpcCode === "number" ? rpcCode : undefined
                });
              } else if (!wrongChain && attemptGeneration === generation) {
                // A legitimate RPC error still proves the provider responded.
                if (recovering)
                  report({
                    event: "portal_rpc_recovered",
                    endpoint: index + 1
                  });
                retryAt = 0;
                failures = 0;
              }
              throw error;
            } finally {
              if (recovering) probing = false;
            }
          }
        },
        { key: `portal-rpc-${index}`, retryCount: 0 }
      );
    }),
    {
      rank: false,
      retryCount: 0,
      // Some gateways misclassify missing receipts as invalid params. Try the
      // next verified endpoint; never convert an error into a missing receipt.
      shouldThrow: () => false
    }
  )({});
  // Share only concurrent identical reads. Never cache completed responses:
  // latest-state validation, reorg checks and missing receipts must stay fresh.
  const reads = new Map<string, Promise<unknown>>();
  return custom(
    {
      request(args) {
        if (!sharedReadMethods.has(args.method)) return pool.request(args);
        const key = JSON.stringify(args);
        const pending = reads.get(key);
        if (pending) return pending;
        const request = pool.request(args).finally(() => reads.delete(key));
        reads.set(key, request);
        return request;
      }
    },
    { key: "portal-rpc-pool", retryCount: 0 }
  );
}

/** At least one configured endpoint must answer on the expected chain. Failed
 * endpoints remain configured: the transport verifies their chain before it
 * lets them rejoin. An endpoint answering on another chain fails startup. */
export async function verifyPortalRpcChains(
  urls: readonly string[],
  chainId: number,
  report: (message: string) => void = (message) => console.warn(message)
) {
  const checks = await Promise.all(
    urls.map(async (url, index) => {
      try {
        const client = createPublicClient({
          transport: http(url, {
            retryCount: 0,
            timeout:
              new URL(url).protocol === "http:" && chainId !== 31337
                ? 30_000
                : portalRpcTimeoutMs
          })
        });
        return { index, chainId: await client.getChainId() };
      } catch {
        return { index, chainId: undefined };
      }
    })
  );
  for (const check of checks) {
    if (check.chainId === undefined)
      report(
        `Portal RPC ${check.index + 1} is unavailable; it will be retried automatically.`
      );
    else if (check.chainId !== chainId)
      throw new PortalRpcStartupError(
        `Portal RPC ${check.index + 1} is on the wrong chain.`
      );
  }
  if (!checks.some((check) => check.chainId === chainId))
    throw new PortalRpcStartupError("No portal RPC endpoint is available.");
  return [...urls];
}

export type PortalRpcPreflightInput = {
  chainId: number;
  grading: Address;
  startBlock: bigint;
  knownTransaction: Hex;
  absentTransaction: Hex;
  logBlockRange?: bigint;
};

/** Read-only: no database, provider inference, wallet signing or broadcast. */
export async function preflightPortalRpc(
  urls: readonly string[],
  input: PortalRpcPreflightInput
) {
  const range = input.logBlockRange ?? 2000n;
  if (
    input.startBlock < 1n ||
    input.absentTransaction === input.knownTransaction ||
    range < 1n ||
    range > 2000n
  )
    throw new Error("Invalid RPC probe inputs.");
  const reports = [];
  for (const [index, url] of urls.entries()) {
    const client = createPublicClient({
      transport: http(url, { retryCount: 0, timeout: 15_000 })
    });
    const checks: Record<string, boolean> = {};
    let blockNumber: string | null = null;
    const check = async (name: string, action: () => Promise<boolean>) => {
      try {
        checks[name] = await action();
      } catch {
        checks[name] = false;
      }
    };
    await check(
      "chain",
      async () => (await client.getChainId()) === input.chainId
    );
    if (checks.chain) {
      await check("historicalCode", async () => {
        const code = await client.getCode({
          address: input.grading,
          blockNumber: input.startBlock
        });
        return !!code && code !== "0x";
      });
      await check("knownReceipt", async () => {
        const receipt = await client.getTransactionReceipt({
          hash: input.knownTransaction
        });
        const header = await client.getBlock({
          blockNumber: receipt.blockNumber
        });
        return (
          receipt.transactionHash.toLowerCase() ===
            input.knownTransaction.toLowerCase() &&
          receipt.status === "success" &&
          header.hash === receipt.blockHash
        );
      });
      await check(
        "missingTransaction",
        async () =>
          (await client.request({
            method: "eth_getTransactionByHash",
            params: [input.absentTransaction]
          })) === null
      );
      await check(
        "missingReceipt",
        async () =>
          (await client.request({
            method: "eth_getTransactionReceipt",
            params: [input.absentTransaction]
          })) === null
      );
      await check("historicalLogs", async () => {
        const head = await client.getBlockNumber({ cacheTime: 0 });
        if (head < input.startBlock) return false;
        const end =
          head < input.startBlock + range - 1n
            ? head
            : input.startBlock + range - 1n;
        const before = await client.getBlock({ blockNumber: end });
        const logs = await client.getLogs({
          address: input.grading,
          fromBlock: input.startBlock,
          toBlock: end
        });
        const after = await client.getBlock({ blockNumber: end });
        blockNumber = end.toString();
        return (
          before.hash === after.hash &&
          logs.every(
            (log) =>
              log.blockNumber !== null &&
              log.blockNumber >= input.startBlock &&
              log.blockNumber <= end &&
              log.address.toLowerCase() === input.grading.toLowerCase()
          )
        );
      });
    }
    reports.push({
      endpoint: index + 1,
      checks,
      blockNumber,
      ready:
        Object.keys(checks).length === 6 && Object.values(checks).every(Boolean)
    });
  }
  return {
    ready: reports.length > 0 && reports.every((report) => report.ready),
    reports
  };
}
