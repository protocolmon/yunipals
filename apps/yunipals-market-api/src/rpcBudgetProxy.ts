import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse
} from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { seaportDeployment } from "@protopals/yunipals-market-core/registry";
import {
  isUnifiedRpcWorkload,
  unifiedRpcProfileHeader,
  unifiedRpcPath,
  unifiedRpcPermitHeader,
  unifiedRpcProfileId,
  unifiedRpcManifestId,
  unifiedRpcPaidRange,
  validateUnifiedRpcCalls,
  UnifiedRpcRangeError,
  type UnifiedRpcProfile,
  type UnifiedRpcWorkload
} from "../../../packages/yunipals-indexer-server/src/rpc-policy";

import { createOpenSeaRequestBudget } from "@/opensea/requestBudget";
import {
  rpcComputeBudgetError,
  type RpcComputeBudget
} from "@/opensea/rpcComputeBudget";
import {
  isDelegatedRpcComputeWorkload,
  rpcBudgetWorkloadHeader,
  type DelegatedRpcComputeWorkload
} from "@/rpcBudgetProxyRegistry";
import {
  createUnifiedRpcPolicyGate,
  readUnifiedRpcPolicyEnvironment,
  UnifiedRpcPolicyUnavailable,
  type UnifiedRpcPolicyGate
} from "@/unifiedRpcPolicy";

const maximumRequestBytes = 2 * 1024 * 1024;
const maximumResponseBytes = 32 * 1024 * 1024;
const defaultFreeRecentBlocks = 4096n;
const defaultFreeRequestTimeoutMs = 10000;
const defaultFreeOrderRequestTimeoutMs = 3000;
// Leave room for another provider within the indexer's 10-second deadline.
const maximumFreeFailoverAttemptMs = 2000;
const defaultFreeFailureCooldownMs = 30000;
const defaultFreeRateLimitCooldownMs = 2000;
const defaultFreeSourceMinimumIntervalMs = 400;
const defaultFreeMinimumIntervalMs = 1000;
const defaultMaximumConcurrentUpstreamRequests = 8;
const maximumQueuedSourceRequests = 64;
const maximumQueuedSourceBytes = 8 * 1024 * 1024;
const blockedMethods =
  /^(?:admin_|debug_|engine_|miner_|personal_|txpool_|wallet_)|(?:send|sign|submit)/i;
const freeAlwaysMethods = new Set([
  "eth_blockNumber",
  "eth_chainId",
  "eth_protocolVersion",
  "eth_syncing",
  "net_listening",
  "net_peerCount",
  "net_version"
]);
const freeHashMethods = new Set([
  "eth_getBlockByHash",
  "eth_getBlockByNumber",
  "eth_getTransactionByHash",
  "eth_getTransactionReceipt"
]);
// Response usability is separate from free-call admission: block/index lookups
// must still pass their canonical numeric parameter checks below.
const freeNonNullResultMethods = new Set([
  ...freeHashMethods,
  "eth_getTransactionByBlockNumberAndIndex"
]);
const freeCurrentStateBlockParameter = new Map<string, number>([
  ["eth_getBalance", 1],
  ["eth_getCode", 1],
  ["eth_getTransactionCount", 1],
  ["eth_getStorageAt", 2],
  ["eth_call", 1]
]);
const currentBlockTags = new Set(["latest", "safe", "finalized", "pending"]);

type JsonRpcRequest = {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
};

export type RpcBudgetProxyOptions = {
  upstream: URL;
  // Steady-state policy: free first for every admitted call, then daily-budgeted paid.
  freeFirstPaidFallback?: boolean;
  freeUpstream?: URL;
  freeLogUpstream?: URL;
  freeUpstreams?: URL[];
  freeLogUpstreams?: URL[];
  freeOrderUpstreams?: URL[];
  bnbArchiveUpstreams?: Array<{ url: URL; minimumIntervalMs: number }>;
  freeRecentBlocks?: bigint;
  freeRequestTimeoutMs?: number;
  freeOrderRequestTimeoutMs?: number;
  freeFailureCooldownMs?: number;
  freeRateLimitCooldownMs?: number;
  freeSourceMinimumIntervalMs?: number;
  freeOrderMinimumIntervalMs?: number;
  freeMinimumIntervalMs?: number;
  maximumConcurrentUpstreamRequests?: number;
  paidFallbackOnFreeFailure?: boolean;
  foregroundPaidFallbackOnFreeFailure?: boolean;
  orderPaidFallbackOnFreeFailure?: boolean;
  sourcePaidFallbackOnFreeFailure?: boolean;
  salePaidFallbackOnFreeFailure?: boolean;
  unifiedSourcePaidPrimary?: boolean;
  unifiedSourcePaidLogs?: boolean;
  unifiedSourceQueue?: boolean;
  bnbSelectivePrimaryIndices?: number[];
  bnbSelectivePoolSha256?: string;
  bnbSelectiveTransactionPrimaryIndices?: number[];
  bnbSelectiveHeaderMinimumIntervalMs?: 200 | 400;
  budget: RpcComputeBudget;
  workloadBudgets?: Partial<
    Record<DelegatedRpcComputeWorkload | UnifiedRpcWorkload, RpcComputeBudget>
  >;
  unifiedPolicy?: UnifiedRpcPolicyGate;
  fetch?: typeof globalThis.fetch;
};

function endpointList(value: string | undefined) {
  if (!value) return [];
  return value.split(",").map((item) => {
    if (!item || item.trim() !== item)
      throw new Error("Invalid RPC budget proxy configuration.");
    try {
      return new URL(item);
    } catch {
      throw new Error("Invalid RPC budget proxy configuration.");
    }
  });
}

// Bind public indices to the ordered private endpoint configuration without
// returning provider URLs or credentials in diagnostics.
export function rpcPrimaryPoolSha256(urls: URL[]) {
  return createHash("sha256")
    .update(JSON.stringify(urls.map((url) => url.href)))
    .digest("hex");
}

function selectiveIndices(value: string | undefined) {
  if (value === undefined) return undefined;
  if (!/^(?:0|[1-9][0-9]*)(?:,(?:0|[1-9][0-9]*))*$/.test(value))
    throw new Error("Invalid BNB selective endpoint configuration.");
  return value.split(",").map(Number);
}

export function readRpcBudgetProxyEnvironment(
  input: NodeJS.ProcessEnv = process.env
) {
  const host = input.MARKET_RPC_PROXY_HOST ?? "127.0.0.1";
  const port = Number(input.MARKET_RPC_PROXY_PORT);
  let upstream: URL;
  try {
    upstream = new URL(input.MARKET_RPC_PROXY_UPSTREAM ?? "");
  } catch {
    throw new Error("Configure the RPC budget proxy upstream.");
  }
  let freeUpstream: URL | undefined;
  if (input.MARKET_RPC_PROXY_FREE_UPSTREAM) {
    try {
      freeUpstream = new URL(input.MARKET_RPC_PROXY_FREE_UPSTREAM);
    } catch {
      throw new Error("Invalid RPC budget proxy configuration.");
    }
  }
  let freeLogUpstream: URL | undefined;
  if (input.MARKET_RPC_PROXY_FREE_LOG_UPSTREAM) {
    try {
      freeLogUpstream = new URL(input.MARKET_RPC_PROXY_FREE_LOG_UPSTREAM);
    } catch {
      throw new Error("Invalid RPC budget proxy configuration.");
    }
  }
  const freeUpstreams = [
    ...(freeUpstream ? [freeUpstream] : []),
    ...endpointList(input.MARKET_RPC_PROXY_FREE_FAILOVER_UPSTREAMS)
  ];
  const freeLogUpstreams = [
    ...(freeLogUpstream ? [freeLogUpstream] : freeUpstreams),
    ...endpointList(input.MARKET_RPC_PROXY_FREE_LOG_FAILOVER_UPSTREAMS)
  ];
  const freeOrderUpstreams = endpointList(
    input.MARKET_RPC_PROXY_FREE_ORDER_UPSTREAMS
  );
  const archiveUrls = endpointList(
    input.MARKET_RPC_PROXY_BNB_ARCHIVE_UPSTREAMS
  );
  const intervals =
    input.MARKET_RPC_PROXY_BNB_ARCHIVE_MINIMUM_INTERVALS_MS?.split(",") ?? [];
  if (
    archiveUrls.length !== intervals.length ||
    archiveUrls.length > 2 ||
    intervals.some(
      (value) => !/^[1-9][0-9]*$/.test(value) || Number(value) > 60000
    )
  )
    throw new Error("Invalid BNB archive endpoint pacing.");
  const bnbArchiveUpstreams = archiveUrls.map((url, index) => ({
    url,
    minimumIntervalMs: Number(intervals[index])
  }));
  const bnbSelectivePrimaryIndices = selectiveIndices(
    input.MARKET_RPC_PROXY_BNB_SELECTIVE_PRIMARY_INDICES
  );
  const bnbSelectivePoolSha256 =
    input.MARKET_RPC_PROXY_BNB_SELECTIVE_POOL_SHA256;
  const bnbSelectiveTransactionPrimaryIndices = selectiveIndices(
    input.MARKET_RPC_PROXY_BNB_SELECTIVE_TRANSACTION_PRIMARY_INDICES
  );
  const selectiveHeaderInterval =
    input.MARKET_RPC_PROXY_BNB_SELECTIVE_HEADER_MINIMUM_INTERVAL_MS;
  if (
    selectiveHeaderInterval !== undefined &&
    selectiveHeaderInterval !== "200" &&
    selectiveHeaderInterval !== "400"
  )
    throw new Error("Invalid BNB selective header pacing configuration.");
  const bnbSelectiveHeaderMinimumIntervalMs =
    selectiveHeaderInterval === undefined
      ? undefined
      : (Number(selectiveHeaderInterval) as 200 | 400);
  const freeRecentBlocks = BigInt(
    input.MARKET_RPC_PROXY_FREE_RECENT_BLOCKS ?? defaultFreeRecentBlocks
  );
  const freeRequestTimeoutMs = Number(
    input.MARKET_RPC_PROXY_FREE_TIMEOUT_MS ?? defaultFreeRequestTimeoutMs
  );
  const freeOrderRequestTimeoutMs = Number(
    input.MARKET_RPC_PROXY_FREE_ORDER_TIMEOUT_MS ??
      Math.min(freeRequestTimeoutMs, defaultFreeOrderRequestTimeoutMs)
  );
  const maximumConcurrentUpstreamRequests = Number(
    input.MARKET_RPC_PROXY_MAX_IN_FLIGHT ??
      defaultMaximumConcurrentUpstreamRequests
  );
  const freeOrderMinimumIntervalMs = Number(
    input.MARKET_RPC_PROXY_FREE_ORDER_MINIMUM_INTERVAL_MS ??
      defaultFreeMinimumIntervalMs
  );
  const freeFirstPaidFallbackValue =
    input.MARKET_RPC_PROXY_FREE_FIRST_PAID_FALLBACK ?? "false";
  const paidFallbackValue =
    input.MARKET_RPC_PROXY_PAID_FALLBACK_ON_FREE_FAILURE ?? "false";
  const foregroundPaidFallbackValue =
    input.MARKET_RPC_PROXY_FOREGROUND_PAID_FALLBACK_ON_FREE_FAILURE ?? "false";
  const orderPaidFallbackValue =
    input.MARKET_RPC_PROXY_ORDER_PAID_FALLBACK_ON_FREE_FAILURE ?? "false";
  const sourcePaidFallbackValue =
    input.MARKET_RPC_PROXY_SOURCE_PAID_FALLBACK_ON_FREE_FAILURE ?? "false";
  const salePaidFallbackValue =
    input.MARKET_RPC_PROXY_SALE_PAID_FALLBACK_ON_FREE_FAILURE ?? "false";
  const unifiedSourcePaidPrimaryValue =
    input.MARKET_RPC_PROXY_UNIFIED_SOURCE_PAID_PRIMARY ?? "false";
  const unifiedSourcePaidLogsValue =
    input.MARKET_RPC_PROXY_UNIFIED_SOURCE_PAID_LOGS ?? "false";
  const unifiedSourceQueueValue =
    input.MARKET_RPC_PROXY_UNIFIED_SOURCE_QUEUE ?? "false";
  if (
    !new Set(["true", "false"]).has(freeFirstPaidFallbackValue) ||
    (freeFirstPaidFallbackValue === "true" &&
      (unifiedSourcePaidPrimaryValue === "true" ||
        unifiedSourcePaidLogsValue === "true")) ||
    !new Set(["true", "false"]).has(paidFallbackValue) ||
    !new Set(["true", "false"]).has(foregroundPaidFallbackValue) ||
    !new Set(["true", "false"]).has(orderPaidFallbackValue) ||
    !new Set(["true", "false"]).has(sourcePaidFallbackValue) ||
    !new Set(["true", "false"]).has(salePaidFallbackValue) ||
    !new Set(["true", "false"]).has(unifiedSourcePaidPrimaryValue) ||
    !new Set(["true", "false"]).has(unifiedSourcePaidLogsValue) ||
    !new Set(["true", "false"]).has(unifiedSourceQueueValue) ||
    (unifiedSourcePaidPrimaryValue === "true" &&
      unifiedSourcePaidLogsValue === "true")
  )
    throw new Error("Invalid RPC budget proxy configuration.");
  const paidFallbackOnFreeFailure = paidFallbackValue === "true";
  const foregroundPaidFallbackOnFreeFailure =
    foregroundPaidFallbackValue === "true";
  const orderPaidFallbackOnFreeFailure = orderPaidFallbackValue === "true";
  const sourcePaidFallbackOnFreeFailure = sourcePaidFallbackValue === "true";
  const salePaidFallbackOnFreeFailure = salePaidFallbackValue === "true";
  const unifiedSourcePaidPrimary = unifiedSourcePaidPrimaryValue === "true";
  const unifiedSourcePaidLogs = unifiedSourcePaidLogsValue === "true";
  const unifiedSourceQueue = unifiedSourceQueueValue === "true";
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(
    upstream.hostname
  );
  if (
    !["127.0.0.1", "::1"].includes(host) ||
    !Number.isSafeInteger(port) ||
    port < 1024 ||
    port > 65535 ||
    upstream.username ||
    upstream.password ||
    upstream.search ||
    upstream.hash ||
    (upstream.protocol !== "https:" &&
      !(input.NODE_ENV === "test" && loopback && upstream.protocol === "http:"))
  )
    throw new Error("Invalid RPC budget proxy configuration.");
  for (const candidate of [
    ...freeUpstreams,
    ...freeLogUpstreams,
    ...freeOrderUpstreams,
    ...archiveUrls
  ])
    if (
      candidate &&
      (candidate.protocol !== "https:" ||
        !candidate.hostname ||
        candidate.username ||
        candidate.password ||
        candidate.search ||
        candidate.hash)
    )
      throw new Error("Invalid RPC budget proxy configuration.");
  if (freeLogUpstream && !freeUpstream)
    throw new Error("Invalid RPC budget proxy configuration.");
  if (freeRecentBlocks < 128n || freeRecentBlocks > 100_000n)
    throw new Error("Invalid RPC budget proxy configuration.");
  if (
    !Number.isSafeInteger(freeRequestTimeoutMs) ||
    freeRequestTimeoutMs < 1000 ||
    freeRequestTimeoutMs > 30000 ||
    !Number.isSafeInteger(freeOrderRequestTimeoutMs) ||
    freeOrderRequestTimeoutMs < 1000 ||
    freeOrderRequestTimeoutMs > freeRequestTimeoutMs
  )
    throw new Error("Invalid RPC budget proxy configuration.");
  if (
    !Number.isSafeInteger(freeOrderMinimumIntervalMs) ||
    freeOrderMinimumIntervalMs < 0 ||
    freeOrderMinimumIntervalMs > 2000 ||
    !Number.isSafeInteger(maximumConcurrentUpstreamRequests) ||
    maximumConcurrentUpstreamRequests < 1 ||
    maximumConcurrentUpstreamRequests > 64
  )
    throw new Error("Invalid RPC budget proxy configuration.");
  if (
    new Set(freeUpstreams.map((candidate) => candidate.href)).size !==
      freeUpstreams.length ||
    new Set(freeLogUpstreams.map((candidate) => candidate.href)).size !==
      freeLogUpstreams.length ||
    new Set(freeOrderUpstreams.map((candidate) => candidate.href)).size !==
      freeOrderUpstreams.length
  )
    throw new Error("Invalid RPC budget proxy configuration.");
  return {
    host,
    port,
    upstream,
    freeUpstream,
    freeLogUpstream,
    freeUpstreams,
    freeLogUpstreams,
    freeOrderUpstreams,
    bnbArchiveUpstreams,
    freeRecentBlocks,
    freeRequestTimeoutMs,
    freeOrderRequestTimeoutMs,
    freeOrderMinimumIntervalMs,
    maximumConcurrentUpstreamRequests,
    freeFirstPaidFallback: freeFirstPaidFallbackValue === "true",
    paidFallbackOnFreeFailure,
    foregroundPaidFallbackOnFreeFailure,
    orderPaidFallbackOnFreeFailure,
    sourcePaidFallbackOnFreeFailure,
    salePaidFallbackOnFreeFailure,
    unifiedSourcePaidPrimary,
    unifiedSourcePaidLogs,
    unifiedSourceQueue,
    ...(bnbSelectivePrimaryIndices !== undefined ||
    bnbSelectivePoolSha256 !== undefined
      ? { bnbSelectivePrimaryIndices, bnbSelectivePoolSha256 }
      : {}),
    ...(bnbSelectiveTransactionPrimaryIndices !== undefined
      ? { bnbSelectiveTransactionPrimaryIndices }
      : {}),
    ...(bnbSelectiveHeaderMinimumIntervalMs !== undefined
      ? { bnbSelectiveHeaderMinimumIntervalMs }
      : {})
  };
}

function response(
  output: ServerResponse,
  status: number,
  body: Record<string, unknown> | readonly Record<string, unknown>[]
) {
  const encoded = JSON.stringify(body);
  output.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(encoded),
    "cache-control": "no-store"
  });
  output.end(encoded);
}

async function bodyOf(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maximumRequestBytes) throw new Error("request_too_large");
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

function parseRequests(body: Buffer, allowSignedBroadcast = false) {
  const parsed = JSON.parse(body.toString("utf8")) as unknown;
  const requests = Array.isArray(parsed) ? parsed : [parsed];
  if (
    requests.length < 1 ||
    requests.length > 1000 ||
    requests.some(
      (item) =>
        !item ||
        typeof item !== "object" ||
        Array.isArray(item) ||
        typeof (item as JsonRpcRequest).method !== "string" ||
        !(item as JsonRpcRequest).method ||
        (blockedMethods.test((item as JsonRpcRequest).method as string) &&
          !(
            allowSignedBroadcast &&
            (item as JsonRpcRequest).method === "eth_sendRawTransaction" &&
            Array.isArray((item as JsonRpcRequest).params) &&
            ((item as JsonRpcRequest).params as unknown[]).length === 1 &&
            typeof ((item as JsonRpcRequest).params as unknown[])[0] ===
              "string" &&
            /^0x(?:[0-9a-f]{2})+$/i.test(
              ((item as JsonRpcRequest).params as string[])[0]!
            )
          ))
    )
  )
    throw new Error("invalid_request");
  return requests as Array<JsonRpcRequest & { method: string }>;
}

function blockNumber(value: unknown) {
  if (typeof value !== "string" || !/^0x[0-9a-f]+$/i.test(value)) return;
  return BigInt(value);
}

function isCanonicalBlockHash(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const reference = value as Record<string, unknown>;
  return (
    Object.keys(reference).length === 2 &&
    typeof reference.blockHash === "string" &&
    /^0x[0-9a-f]{64}$/i.test(reference.blockHash) &&
    reference.requireCanonical === true
  );
}

function isCurrentBlock(
  value: unknown,
  observedHead: bigint | undefined,
  recentBlocks: bigint
) {
  if (typeof value === "string" && currentBlockTags.has(value)) return true;
  // Reconciliation pins current-state reads to the freshly observed canonical
  // block hash with EIP-1898. Public routing is safe for this exact read-only
  // reference; unsupported archival hashes still fail closed for market work.
  if (isCanonicalBlockHash(value)) return true;
  const number = blockNumber(value);
  return (
    number !== undefined &&
    observedHead !== undefined &&
    number <= observedHead + 32n &&
    number + recentBlocks >= observedHead
  );
}

export function isFreeRpcCall(
  call: JsonRpcRequest & { method: string },
  observedHead: bigint | undefined,
  recentBlocks = defaultFreeRecentBlocks
) {
  if (freeAlwaysMethods.has(call.method)) return true;
  if (freeHashMethods.has(call.method)) return true;
  if (call.method === "eth_getTransactionByBlockNumberAndIndex")
    return (
      Array.isArray(call.params) &&
      call.params.length === 2 &&
      call.params.every(
        (value) =>
          typeof value === "string" && /^0x(?:0|[1-9a-f][0-9a-f]*)$/.test(value)
      ) &&
      BigInt(call.params[1]) <= 2147483647n
    );
  if (call.method === "eth_getBlockByNumber")
    return (
      Array.isArray(call.params) &&
      (isCurrentBlock(call.params[0], observedHead, recentBlocks) ||
        call.params[0] === "earliest" ||
        blockNumber(call.params[0]) !== undefined)
    );
  const stateBlockParameter = freeCurrentStateBlockParameter.get(call.method);
  if (stateBlockParameter !== undefined) {
    if (!Array.isArray(call.params) || call.params.length < stateBlockParameter)
      return false;
    return isCurrentBlock(
      call.params[stateBlockParameter] ?? "latest",
      observedHead,
      recentBlocks
    );
  }
  if (call.method === "eth_getLogs") {
    if (!Array.isArray(call.params)) return false;
    const filter = call.params[0];
    if (!filter || typeof filter !== "object" || Array.isArray(filter))
      return false;
    const value = filter as Record<string, unknown>;
    if (value.blockHash !== undefined) return true;
    return (
      isCurrentBlock(value.fromBlock ?? "latest", observedHead, recentBlocks) &&
      isCurrentBlock(value.toBlock ?? "latest", observedHead, recentBlocks)
    );
  }
  return false;
}

type DispatchedResponse = {
  status: number;
  contentType: string;
  payload: Buffer;
};

class RpcProxyBusyError extends Error {}
class RpcResponseTooLargeError extends Error {}
class RpcProxyCancelledError extends Error {}
class RpcPaidPermitRefusedError extends Error {}

type FreeEndpointState = {
  url: URL;
  retryAt: number;
  nextDispatchAt: number;
  failures: number;
  consecutiveFailures: number;
  successes: number;
  probeInFlight: boolean;
  cooldowns: number;
};

async function dispatchRpc(
  dispatch: typeof globalThis.fetch,
  upstream: URL,
  body: Buffer,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<DispatchedResponse> {
  const result = await dispatch(upstream, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": "Yunipals-RPC-Proxy/1"
    },
    body,
    redirect: "error",
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
      : AbortSignal.timeout(timeoutMs)
  });
  const length = Number(result.headers.get("content-length"));
  if (Number.isFinite(length) && length > maximumResponseBytes)
    throw new RpcResponseTooLargeError("response_too_large");
  const payload = Buffer.from(await result.arrayBuffer());
  if (payload.length > maximumResponseBytes)
    throw new RpcResponseTooLargeError("response_too_large");
  return {
    status: result.status,
    contentType: result.headers.get("content-type") ?? "application/json",
    payload
  };
}

function adaptiveLogSizeResponse(
  error: unknown,
  calls: Array<JsonRpcRequest & { method: string }>,
  workload: UnifiedRpcWorkload | undefined,
  batch: boolean
): DispatchedResponse | undefined {
  const call = calls[0];
  if (
    !(error instanceof RpcResponseTooLargeError) ||
    workload !== "unified_source" ||
    calls.length !== 1 ||
    call?.method !== "eth_getLogs" ||
    call.jsonrpc !== "2.0" ||
    !(
      (typeof call.id === "number" && Number.isSafeInteger(call.id)) ||
      (typeof call.id === "string" && call.id.length <= 128)
    ) ||
    !Array.isArray(call.params)
  )
    return;
  // Called only after complete source/profile validation. Ponder0.17 stores
  // retry chunk end-start; keep spans1–3 fail-closed to avoid a zero-width retry.
  const filter = call.params[0] as Record<string, unknown>;
  const from = blockNumber(filter.fromBlock),
    to = blockNumber(filter.toBlock);
  if (from === undefined || to === undefined || to - from < 3n) return;
  const maximumBlockRange = Number((to - from + 2n) / 2n);
  const reply = {
    jsonrpc: "2.0",
    id: call.id,
    error: {
      code: -32005,
      message: `Max range: ${maximumBlockRange}`,
      data: {
        maximumResponseBytes,
        maximumBlockRange
      }
    }
  };
  return {
    status: 200,
    contentType: "application/json",
    payload: Buffer.from(JSON.stringify(batch ? [reply] : reply))
  };
}

function responseItems(result: DispatchedResponse) {
  if (result.status < 200 || result.status >= 300) return;
  try {
    const parsed = JSON.parse(result.payload.toString("utf8")) as unknown;
    const values = Array.isArray(parsed) ? parsed : [parsed];
    if (
      values.length < 1 ||
      values.some(
        (value) =>
          !value ||
          typeof value !== "object" ||
          Array.isArray(value) ||
          "error" in value
      )
    )
      return;
    return values as Array<Record<string, unknown>>;
  } catch {
    return;
  }
}

function usableFreeResponse(
  result: DispatchedResponse,
  calls: Array<JsonRpcRequest & { method: string }>,
  archiveRead: boolean
) {
  const items = responseItems(result);
  if (!items || items.length !== calls.length) return false;
  const callsById = new Map(
    calls.map((call) => [JSON.stringify(call.id), call])
  );
  return items.every((item) => {
    const call = callsById.get(JSON.stringify(item.id));
    if (!call) return false;
    // Empty code is a legitimate response for some addresses, but cannot
    // verify a Seaport event. Try the next archive on a missing code read.
    if (archiveRead)
      return (
        item.jsonrpc === "2.0" &&
        typeof item.result === "string" &&
        /^0x(?:[a-f0-9]{2})+$/i.test(item.result)
      );
    return !(
      freeNonNullResultMethods.has(call.method) &&
      (item.result === null || item.result === undefined)
    );
  });
}

function isRangeOnlyUnifiedRejection(
  profile: UnifiedRpcProfile,
  chainId: number,
  calls: Array<JsonRpcRequest & { method: string }>
) {
  // Range validation runs before address/topic checks and later batch calls.
  // Revalidate every other constraint using shortened copies only; the actual
  // oversized request is still rejected and is never sent to any upstream.
  const quantity = /^0x(?:0|[1-9a-f][0-9a-f]*)$/;
  const shortened = calls.map((call) => {
    if (call.method !== "eth_getLogs" || !Array.isArray(call.params))
      return call;
    const filter = call.params[0];
    if (!filter || typeof filter !== "object" || Array.isArray(filter))
      return call;
    const value = filter as Record<string, unknown>;
    if (
      typeof value.fromBlock !== "string" ||
      !quantity.test(value.fromBlock) ||
      typeof value.toBlock !== "string" ||
      !quantity.test(value.toBlock)
    )
      return call;
    const from = BigInt(value.fromBlock),
      to = BigInt(value.toBlock),
      maximum = BigInt(profile.limits.logRange);
    if (to - from + 1n <= maximum) return call;
    return {
      ...call,
      params: [
        { ...value, toBlock: `0x${(from + maximum - 1n).toString(16)}` },
        ...call.params.slice(1)
      ]
    };
  });
  try {
    validateUnifiedRpcCalls(profile, chainId, shortened);
    return true;
  } catch {
    return false;
  }
}

function adaptiveUnifiedLogResponse(
  result: DispatchedResponse,
  calls: Array<JsonRpcRequest & { method: string }>,
  profile: UnifiedRpcProfile,
  batch: boolean
): DispatchedResponse | undefined {
  if (result.status !== 200) return;
  try {
    const parsed = JSON.parse(result.payload.toString("utf8")) as unknown;
    if (Array.isArray(parsed) !== batch) return;
    const items = Array.isArray(parsed) ? parsed : [parsed];
    if (items.length !== calls.length) return;
    const byId = new Map<string, (typeof calls)[number]>();
    for (const call of calls) {
      if (
        call.jsonrpc !== "2.0" ||
        !(
          (typeof call.id === "number" && Number.isSafeInteger(call.id)) ||
          (typeof call.id === "string" && call.id.length <= 128)
        )
      )
        return;
      const key = JSON.stringify(call.id);
      if (byId.has(key)) return;
      byId.set(key, call);
    }
    const seen = new Set<string>();
    let changed = false;
    const normalized: Array<Record<string, unknown>> = [];
    for (const value of items) {
      if (!value || typeof value !== "object" || Array.isArray(value)) return;
      const item = value as Record<string, unknown>;
      if (item.jsonrpc !== "2.0") return;
      if (
        !(
          (typeof item.id === "number" && Number.isSafeInteger(item.id)) ||
          (typeof item.id === "string" && item.id.length <= 128)
        )
      )
        return;
      const key = JSON.stringify(item.id);
      const call = byId.get(key);
      if (!call || seen.has(key)) return;
      seen.add(key);
      if (!("error" in item)) {
        if (
          !("result" in item) ||
          (call.method === "eth_getLogs" && !Array.isArray(item.result)) ||
          (freeNonNullResultMethods.has(call.method) && item.result == null)
        )
          return;
        normalized.push(item);
        continue;
      }
      if (
        "result" in item ||
        call.method !== "eth_getLogs" ||
        !item.error ||
        typeof item.error !== "object" ||
        Array.isArray(item.error)
      )
        return;
      const error = item.error as Record<string, unknown>;
      // Exact public-access error observed in the bounded Base witness. No
      // result-count/byte/authorization error is interpreted as a block limit.
      if (
        error.code !== -32602 ||
        error.message !== "invalid params" ||
        typeof error.data !== "string" ||
        error.data.length > 512
      )
        return;
      const match = error.data.match(
        /^Block range too large for public access: maximum ([1-9][0-9]{0,4}) blocks\. Try with this block range \[0x[0-9a-f]+, 0x[0-9a-f]+\], or use an access key for larger ranges\.$/
      );
      if (!match) return;
      const maximum = Number(match[1]);
      // Ponder's subsequent interval width is end-start. A one-block hint
      // would produce zero-width chunks in its current historical sync.
      if (
        maximum < 2 ||
        maximum > profile.limits.logRange ||
        !Array.isArray(call.params)
      )
        return;
      const filter = call.params[0] as Record<string, unknown>;
      const from = blockNumber(filter.fromBlock),
        to = blockNumber(filter.toBlock);
      if (
        from === undefined ||
        to === undefined ||
        to - from + 1n <= BigInt(maximum)
      )
        return;
      normalized.push({
        ...item,
        error: { ...error, code: -32005, message: `Max range: ${maximum}` }
      });
      changed = true;
    }
    if (!changed || seen.size !== calls.length) return;
    const payload = Buffer.from(
      JSON.stringify(batch ? normalized : normalized[0])
    );
    if (payload.length > maximumResponseBytes) return;
    return { ...result, payload };
  } catch {
    return;
  }
}

type FreeFailureDisposition =
  | "adaptive"
  | "cooldown"
  | "rate_limit"
  | "request"
  | "transient";

function freeFailureDisposition(
  result: DispatchedResponse
): FreeFailureDisposition {
  if (result.status === 413) return "adaptive";
  if (result.status === 429) return "rate_limit";
  if ([401, 403].includes(result.status)) return "cooldown";
  if (result.status >= 400 && result.status < 500) return "request";
  if (result.status >= 500) return "transient";
  try {
    const parsed = JSON.parse(result.payload.toString("utf8")) as unknown;
    const items = Array.isArray(parsed) ? parsed : [parsed];
    const messages = items.flatMap((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return [];
      const error = (item as Record<string, unknown>).error;
      if (!error || typeof error !== "object" || Array.isArray(error))
        return [];
      const message = (error as Record<string, unknown>).message;
      return typeof message === "string" ? [message.slice(0, 512)] : [];
    });
    return messages.some((message) =>
      /rate.?limit|too many requests|request limit/i.test(message)
    )
      ? "rate_limit"
      : "request";
  } catch {
    return "request";
  }
}

// A provider outage, missing response, unsupported method or stale null lookup
// may benefit from failover. Caller errors and contract reverts do not.
function terminalRpcResponse(
  result: DispatchedResponse,
  calls: Array<JsonRpcRequest & { method: string }>,
  archiveRead: boolean
) {
  if (result.status !== 200) return false;
  try {
    const parsed = JSON.parse(result.payload.toString("utf8"));
    const items = Array.isArray(parsed) ? parsed : [parsed];
    return (
      items.length === calls.length &&
      items.every((item: Record<string, unknown>) => {
        if (
          !item ||
          item.jsonrpc !== "2.0" ||
          !calls.some((call) => call.id === item.id)
        )
          return false;
        if ("result" in item) return !archiveRead && item.result !== null;
        const error = item.error as
          | { code?: number; message?: string }
          | undefined;
        return (
          error &&
          ([3, -32600, -32602].includes(error.code ?? 0) ||
            /execution reverted|nonce too low|already known/i.test(
              error.message ?? ""
            ))
        );
      })
    );
  } catch {
    return false;
  }
}

function updateObservedHead(
  items: Array<Record<string, unknown>>,
  calls: Array<JsonRpcRequest & { method: string }>,
  current: bigint | undefined
) {
  const callsById = new Map(
    calls.map((call) => [JSON.stringify(call.id), call])
  );
  let head = current;
  for (const item of items) {
    const call = callsById.get(JSON.stringify(item.id));
    if (!call) continue;
    let candidate: bigint | undefined;
    if (call.method === "eth_blockNumber") candidate = blockNumber(item.result);
    if (
      call.method === "eth_getBlockByNumber" &&
      Array.isArray(call.params) &&
      typeof call.params[0] === "string" &&
      currentBlockTags.has(call.params[0]) &&
      item.result &&
      typeof item.result === "object" &&
      !Array.isArray(item.result)
    )
      candidate = blockNumber((item.result as Record<string, unknown>).number);
    if (candidate !== undefined && (head === undefined || candidate > head))
      head = candidate;
  }
  return head;
}

function methodBucket(method: string) {
  return Object.hasOwn(
    {
      eth_blockNumber: true,
      eth_chainId: true,
      eth_getBlockByHash: true,
      eth_getBlockByNumber: true,
      eth_getBalance: true,
      eth_call: true,
      eth_getCode: true,
      eth_getLogs: true,
      eth_getStorageAt: true,
      eth_getTransactionByHash: true,
      eth_getTransactionByBlockNumberAndIndex: true,
      eth_getTransactionCount: true,
      eth_getTransactionReceipt: true,
      eth_syncing: true,
      net_version: true
    },
    method
  )
    ? method
    : "other";
}

function increment(target: Record<string, number>, calls: JsonRpcRequest[]) {
  for (const call of calls) {
    const key = methodBucket(String(call.method));
    target[key] = (target[key] ?? 0) + 1;
  }
}

export function createRpcBudgetProxy(options: RpcBudgetProxyOptions) {
  const freeFirstPaidFallback = options.freeFirstPaidFallback ?? false;
  if (
    freeFirstPaidFallback &&
    (options.unifiedSourcePaidPrimary || options.unifiedSourcePaidLogs)
  )
    throw new Error(
      "Free-first routing cannot be combined with paid-primary routing."
    );
  if (
    freeFirstPaidFallback &&
    !(options.freeUpstreams?.length || options.freeUpstream)
  )
    throw new Error("Free-first routing requires a free provider pool.");
  const dispatch = options.fetch ?? globalThis.fetch;
  const shutdown = new AbortController();
  const checkCancelled = (signal?: AbortSignal) => {
    if (shutdown.signal.aborted || signal?.aborted)
      throw new RpcProxyCancelledError();
  };
  const pause = (ms: number) =>
    new Promise<void>((resolve, reject) => {
      checkCancelled();
      const timeout = setTimeout(() => {
        shutdown.signal.removeEventListener("abort", cancel);
        resolve();
      }, ms);
      const cancel = () => {
        clearTimeout(timeout);
        reject(new RpcProxyCancelledError());
      };
      shutdown.signal.addEventListener("abort", cancel, { once: true });
    });
  const recentBlocks = options.freeRecentBlocks ?? defaultFreeRecentBlocks;
  const freeTimeoutMs =
    options.freeRequestTimeoutMs ?? defaultFreeRequestTimeoutMs;
  const freeOrderTimeoutMs =
    options.freeOrderRequestTimeoutMs ??
    Math.min(freeTimeoutMs, defaultFreeOrderRequestTimeoutMs);
  const paidFallbackOnFreeFailure = options.paidFallbackOnFreeFailure ?? false;
  const foregroundPaidFallbackOnFreeFailure =
    options.foregroundPaidFallbackOnFreeFailure ?? false;
  const orderPaidFallbackOnFreeFailure =
    options.orderPaidFallbackOnFreeFailure ?? false;
  const sourcePaidFallbackOnFreeFailure =
    options.sourcePaidFallbackOnFreeFailure ?? false;
  const salePaidFallbackOnFreeFailure =
    options.salePaidFallbackOnFreeFailure ?? false;
  const unifiedSourcePaidPrimary = options.unifiedSourcePaidPrimary ?? false;
  const unifiedSourcePaidLogs = options.unifiedSourcePaidLogs ?? false;
  if (
    typeof unifiedSourcePaidPrimary !== "boolean" ||
    typeof unifiedSourcePaidLogs !== "boolean" ||
    (options.unifiedSourceQueue !== undefined &&
      typeof options.unifiedSourceQueue !== "boolean") ||
    (unifiedSourcePaidPrimary && unifiedSourcePaidLogs) ||
    ((unifiedSourcePaidPrimary ||
      unifiedSourcePaidLogs ||
      options.unifiedSourceQueue) &&
      !options.unifiedPolicy)
  )
    throw new Error("Unified source modes require an explicit RPC policy.");
  const freeFailureCooldownMs =
    options.freeFailureCooldownMs ?? defaultFreeFailureCooldownMs;
  const freeRateLimitCooldownMs =
    options.freeRateLimitCooldownMs ?? defaultFreeRateLimitCooldownMs;
  const freeMinimumIntervalMs =
    options.freeMinimumIntervalMs ?? defaultFreeMinimumIntervalMs;
  const freeSourceMinimumIntervalMs =
    options.freeSourceMinimumIntervalMs ??
    (options.freeMinimumIntervalMs === undefined
      ? defaultFreeSourceMinimumIntervalMs
      : freeMinimumIntervalMs);
  const freeOrderMinimumIntervalMs =
    options.freeOrderMinimumIntervalMs ?? freeMinimumIntervalMs;
  const maximumConcurrentUpstreamRequests =
    options.maximumConcurrentUpstreamRequests ??
    defaultMaximumConcurrentUpstreamRequests;
  if (
    !Number.isSafeInteger(freeFailureCooldownMs) ||
    freeFailureCooldownMs < 1 ||
    freeFailureCooldownMs > 300000 ||
    !Number.isSafeInteger(freeOrderTimeoutMs) ||
    freeOrderTimeoutMs < 1000 ||
    freeOrderTimeoutMs > freeTimeoutMs ||
    !Number.isSafeInteger(freeRateLimitCooldownMs) ||
    freeRateLimitCooldownMs < 1 ||
    freeRateLimitCooldownMs > 5000 ||
    !Number.isSafeInteger(freeMinimumIntervalMs) ||
    freeMinimumIntervalMs < 0 ||
    freeMinimumIntervalMs > 2000 ||
    !Number.isSafeInteger(freeSourceMinimumIntervalMs) ||
    freeSourceMinimumIntervalMs < 0 ||
    freeSourceMinimumIntervalMs > 2000 ||
    !Number.isSafeInteger(freeOrderMinimumIntervalMs) ||
    freeOrderMinimumIntervalMs < 0 ||
    freeOrderMinimumIntervalMs > 2000 ||
    !Number.isSafeInteger(maximumConcurrentUpstreamRequests) ||
    maximumConcurrentUpstreamRequests < 1 ||
    maximumConcurrentUpstreamRequests > 64
  )
    throw new Error("Invalid RPC budget proxy configuration.");
  const endpointStates = (urls: URL[]) =>
    urls.map((url) => ({
      url,
      retryAt: 0,
      nextDispatchAt: 0,
      failures: 0,
      consecutiveFailures: 0,
      successes: 0,
      probeInFlight: false,
      cooldowns: 0
    }));
  const primaryUrls =
    options.freeUpstreams ??
    (options.freeUpstream ? [options.freeUpstream] : []);
  const primaryPool = endpointStates(primaryUrls);
  // Bound sequential attempts within the receipt worker's RPC deadline.
  const archives = options.bnbArchiveUpstreams ?? [];
  const archiveUrls = archives.map(({ url }) => url);
  const otherUrls = [
    options.upstream,
    ...primaryUrls,
    ...(options.freeLogUpstreams ??
      (options.freeLogUpstream ? [options.freeLogUpstream] : [])),
    ...(options.freeOrderUpstreams ?? [])
  ];
  if (
    archives.length &&
    (!freeFirstPaidFallback ||
      options.unifiedPolicy?.chainId !== 56 ||
      archives.length > 2 ||
      new Set(archiveUrls.map((url) => url.href)).size !== archives.length ||
      archives.some(
        ({ url, minimumIntervalMs }) =>
          otherUrls.some((other) => other.href === url.href) ||
          !Number.isSafeInteger(minimumIntervalMs) ||
          minimumIntervalMs < 1 ||
          minimumIntervalMs > 60000
      ))
  )
    throw new Error("Invalid BNB archive endpoint configuration.");
  const archivePool = endpointStates(archiveUrls);
  const selectiveConfigured =
    options.bnbSelectivePrimaryIndices !== undefined ||
    options.bnbSelectivePoolSha256 !== undefined;
  const selectiveIndices = options.bnbSelectivePrimaryIndices;
  if (
    selectiveConfigured &&
    (options.unifiedPolicy?.chainId !== 56 ||
      !Array.isArray(selectiveIndices) ||
      selectiveIndices.length === 0 ||
      new Set(selectiveIndices).size !== selectiveIndices.length ||
      selectiveIndices.some(
        (index) =>
          !Number.isSafeInteger(index) ||
          index < 0 ||
          index >= primaryUrls.length
      ) ||
      options.bnbSelectivePoolSha256 !== rpcPrimaryPoolSha256(primaryUrls))
  )
    throw new Error("Invalid BNB selective endpoint configuration.");
  const selectiveTransactionIndices =
    options.bnbSelectiveTransactionPrimaryIndices;
  const selectiveHeaderMinimumIntervalMs =
    options.bnbSelectiveHeaderMinimumIntervalMs;
  if (
    selectiveHeaderMinimumIntervalMs !== undefined &&
    (!selectiveConfigured ||
      ![200, 400].includes(selectiveHeaderMinimumIntervalMs))
  )
    throw new Error("Invalid BNB selective header pacing configuration.");
  const selectiveTransactionsConfigured =
    selectiveTransactionIndices !== undefined;
  if (
    selectiveTransactionsConfigured &&
    (!selectiveConfigured ||
      !Array.isArray(selectiveTransactionIndices) ||
      selectiveTransactionIndices.length === 0 ||
      new Set(selectiveTransactionIndices).size !==
        selectiveTransactionIndices.length ||
      selectiveTransactionIndices.some(
        (index) =>
          !Number.isSafeInteger(index) ||
          index < 0 ||
          index >= primaryUrls.length
      ))
  )
    throw new Error(
      "Invalid BNB selective transaction endpoint configuration."
    );
  const configuredLogPool =
    options.freeLogUpstreams ??
    (options.freeLogUpstream ? [options.freeLogUpstream] : []);
  const logUrls = configuredLogPool.length ? configuredLogPool : primaryUrls;
  const logPool = configuredLogPool.length
    ? endpointStates(configuredLogPool)
    : primaryPool;
  const configuredOrderPool = options.freeOrderUpstreams ?? [];
  // Keep pacing and circuit state independent across workloads, even when the
  // configured URLs are the same. A busy replay or projection must not push
  // source-indexer reads behind its own pacing queue.
  const orderPool = endpointStates(
    configuredOrderPool.length ? configuredOrderPool : primaryUrls
  );
  const salePool = endpointStates(
    configuredLogPool.length ? configuredLogPool : primaryUrls
  );
  const unifiedPools = {
    unified_source: endpointStates(primaryUrls),
    unified_evidence: endpointStates(primaryUrls)
  };
  // Share pacing/circuit state with ordinary source reads of the same endpoint.
  const selectivePool = (selectiveIndices ?? []).map(
    (index) => unifiedPools.unified_source[index]!
  );
  const selectiveTransactionPool = (selectiveTransactionIndices ?? []).map(
    (index) => unifiedPools.unified_source[index]!
  );
  // Prefer configured log endpoints, then the existing free primaries. Keep
  // independent pacing/circuits and never try a duplicate URL twice.
  const sourceLogPool = endpointStates([
    ...new Map(
      [...logUrls, ...primaryUrls].map((url) => [url.href, url])
    ).values()
  ]);
  const dedicatedSourceLogUrls = new Set(logUrls.map((url) => url.href));
  const unifiedTraffic = {
    unified_source: { freeCalls: 0, paidCalls: 0, refused: 0 },
    unified_evidence: { freeCalls: 0, paidCalls: 0, refused: 0 }
  };
  const adaptiveRangeRejected = {
    unified_source: 0,
    unified_evidence: 0
  };
  let preferredSourcePrimary = 0;
  let preferredSelective = 0;
  let preferredSelectiveTransactions = 0;
  let preferredSourceLogs = 0;
  let preferredLogs = 0;
  let preferredOrder = 0;
  let preferredSale = 0;
  let activeUpstreamRequests = 0;
  let maximumObservedUpstreamRequests = 0;
  let maximumQueuedPriorityRequests = 0;
  let maximumObservedQueuedSourceRequests = 0;
  let queuedSourceBytes = 0;
  let observedHead: bigint | undefined;
  type PriorityWaiter = {
    resolve: () => void;
    reject: (error: Error) => void;
    detach?: () => void;
    timer: ReturnType<typeof setTimeout>;
  };
  const priorityQueue: Record<DelegatedRpcComputeWorkload, PriorityWaiter[]> = {
    order_projection: [],
    sale: [],
    foreground: []
  };
  type SourceWaiter = {
    resolve: () => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
    bytes: number;
    detach: () => void;
  };
  const sourceQueue: SourceWaiter[] = [];
  const priorityQueueLimit = maximumConcurrentUpstreamRequests * 32;
  const priorityQueueWaitMs = Math.min(2000, freeTimeoutMs / 3);
  const sourcePacingQueueWaitMs = Math.min(
    8000,
    Math.max(2000, freeTimeoutMs - 2000)
  );
  const sourceQueueWaitMs = sourcePacingQueueWaitMs;
  const orderRouteQueueWaitMs = Math.min(4500, freeTimeoutMs / 2);
  const maximumConcurrentOrderFreeRoutes = Math.min(
    4,
    maximumConcurrentUpstreamRequests
  );
  let activeOrderFreeRoutes = 0;
  const orderFreeRouteQueue: PriorityWaiter[] = [];
  const traffic = {
    freeBatches: 0,
    freeCalls: 0,
    paidBatches: 0,
    paidCalls: 0,
    fallbackBatches: 0,
    freeFailures: 0,
    freeOnlyFailures: 0,
    freeCircuitOpenBatches: 0,
    overloadedBatches: 0,
    queuedPriorityBatches: 0,
    priorityQueueTimeouts: 0,
    queuedOrderRouteBatches: 0,
    orderRouteTimeouts: 0,
    freeRateLimitRetries: 0,
    freeRateLimitWaitMs: 0,
    freePacingWaitMs: 0,
    sourcePacingTimeouts: 0,
    queuedSourceBatches: 0,
    sourceQueueTimeouts: 0,
    sourceQueueCancellations: 0,
    methods: {
      free: {} as Record<string, number>,
      paid: {} as Record<string, number>
    },
    workloads: {
      source: { freeCalls: 0, paidCalls: 0 },
      order_projection: { freeCalls: 0, paidCalls: 0 },
      sale: { freeCalls: 0, paidCalls: 0 },
      foreground: { freeCalls: 0, paidCalls: 0 }
    }
  };
  const availableFreeEndpoints = (
    pool: FreeEndpointState[],
    preferred: number
  ) => {
    const now = Date.now();
    const available: Array<{ state: FreeEndpointState; index: number }> = [];
    for (let offset = 0; offset < pool.length; offset++) {
      const index = (preferred + offset) % pool.length;
      if (pool[index]!.retryAt <= now && !pool[index]!.probeInFlight)
        available.push({ state: pool[index]!, index });
    }
    return available;
  };
  const coolDown = (state: FreeEndpointState, durationMs: number) => {
    state.retryAt =
      Date.now() +
      Math.min(300_000, durationMs * 2 ** Math.min(state.cooldowns++, 8));
  };
  const endpointMetrics = (state: FreeEndpointState, index: number) => ({
    index,
    coolingDown: state.retryAt > Date.now(),
    retryAfterMs: Math.max(0, state.retryAt - Date.now()),
    probeInFlight: state.probeInFlight,
    failures: state.failures,
    consecutiveFailures: state.consecutiveFailures,
    successes: state.successes
  });
  const boundedDispatch = async (
    upstream: URL,
    body: Buffer,
    timeoutMs: number,
    workload: "source" | DelegatedRpcComputeWorkload,
    sourceRequest?: {
      signal: AbortSignal;
      beforeDispatch?: () => Promise<void>;
    }
  ) => {
    checkCancelled(sourceRequest?.signal);
    const start = () => {
      activeUpstreamRequests++;
      maximumObservedUpstreamRequests = Math.max(
        maximumObservedUpstreamRequests,
        activeUpstreamRequests
      );
    };
    if (activeUpstreamRequests < maximumConcurrentUpstreamRequests) start();
    else if (workload === "source" && sourceRequest) {
      if (
        sourceQueue.length >= maximumQueuedSourceRequests ||
        queuedSourceBytes + body.length > maximumQueuedSourceBytes
      ) {
        traffic.overloadedBatches++;
        throw new RpcProxyBusyError();
      }
      traffic.queuedSourceBatches++;
      await new Promise<void>((resolve, reject) => {
        const remove = (error: Error) => {
          const index = sourceQueue.indexOf(waiter);
          if (index < 0) return;
          sourceQueue.splice(index, 1);
          queuedSourceBytes -= waiter.bytes;
          clearTimeout(waiter.timer);
          waiter.detach();
          reject(error);
        };
        const cancelled = () => {
          traffic.sourceQueueCancellations++;
          remove(new RpcProxyCancelledError());
        };
        const waiter: SourceWaiter = {
          resolve,
          reject,
          bytes: body.length,
          detach: () =>
            sourceRequest.signal.removeEventListener("abort", cancelled),
          timer: setTimeout(() => {
            traffic.sourceQueueTimeouts++;
            traffic.overloadedBatches++;
            remove(new RpcProxyBusyError());
          }, sourceQueueWaitMs)
        };
        sourceQueue.push(waiter);
        queuedSourceBytes += body.length;
        maximumObservedQueuedSourceRequests = Math.max(
          maximumObservedQueuedSourceRequests,
          sourceQueue.length
        );
        sourceRequest.signal.addEventListener("abort", cancelled, {
          once: true
        });
        if (sourceRequest.signal.aborted) cancelled();
      });
    } else {
      if (
        workload === "source" ||
        priorityQueue.order_projection.length +
          priorityQueue.sale.length +
          priorityQueue.foreground.length >=
          priorityQueueLimit
      ) {
        traffic.overloadedBatches++;
        throw new RpcProxyBusyError();
      }
      traffic.queuedPriorityBatches++;
      await new Promise<void>((resolve, reject) => {
        const queue = priorityQueue[workload];
        const waiter: PriorityWaiter = {
          resolve,
          reject,
          timer: setTimeout(() => {
            const index = queue.indexOf(waiter);
            if (index >= 0) queue.splice(index, 1);
            traffic.priorityQueueTimeouts++;
            traffic.overloadedBatches++;
            reject(new RpcProxyBusyError());
          }, priorityQueueWaitMs)
        };
        queue.push(waiter);
        maximumQueuedPriorityRequests = Math.max(
          maximumQueuedPriorityRequests,
          priorityQueue.order_projection.length +
            priorityQueue.sale.length +
            priorityQueue.foreground.length
        );
      });
    }
    try {
      checkCancelled(sourceRequest?.signal);
      await sourceRequest?.beforeDispatch?.();
      checkCancelled(sourceRequest?.signal);
      try {
        return await dispatchRpc(
          dispatch,
          upstream,
          body,
          timeoutMs,
          sourceRequest
            ? AbortSignal.any([sourceRequest.signal, shutdown.signal])
            : shutdown.signal
        );
      } catch (error) {
        checkCancelled(sourceRequest?.signal);
        throw error;
      }
    } finally {
      const waiter =
        priorityQueue.foreground.shift() ??
        priorityQueue.sale.shift() ??
        priorityQueue.order_projection.shift();
      if (waiter) {
        clearTimeout(waiter.timer);
        waiter.resolve();
      } else {
        const sourceWaiter = sourceQueue.shift();
        if (sourceWaiter) {
          clearTimeout(sourceWaiter.timer);
          queuedSourceBytes -= sourceWaiter.bytes;
          sourceWaiter.detach();
          sourceWaiter.resolve();
        } else activeUpstreamRequests--;
      }
    }
  };
  const acquireOrderFreeRoute = async () => {
    checkCancelled();
    const release = () => {
      const waiter = orderFreeRouteQueue.shift();
      if (waiter) {
        clearTimeout(waiter.timer);
        waiter.resolve();
      } else activeOrderFreeRoutes--;
    };
    if (activeOrderFreeRoutes < maximumConcurrentOrderFreeRoutes) {
      activeOrderFreeRoutes++;
      return release;
    }
    if (orderFreeRouteQueue.length >= priorityQueueLimit) {
      traffic.overloadedBatches++;
      throw new RpcProxyBusyError();
    }
    traffic.queuedOrderRouteBatches++;
    await new Promise<void>((resolve, reject) => {
      const waiter: PriorityWaiter = {
        resolve,
        reject,
        timer: setTimeout(() => {
          const index = orderFreeRouteQueue.indexOf(waiter);
          if (index >= 0) orderFreeRouteQueue.splice(index, 1);
          traffic.orderRouteTimeouts++;
          traffic.overloadedBatches++;
          reject(new RpcProxyBusyError());
        }, orderRouteQueueWaitMs)
      };
      orderFreeRouteQueue.push(waiter);
    });
    return release;
  };
  const waitForRateLimitRecovery = async (pool: FreeEndpointState[]) => {
    const now = Date.now();
    let delay = Math.max(
      0,
      Math.min(...pool.map((item) => item.retryAt)) - now
    );
    if (delay > freeRateLimitCooldownMs + 50) return false;
    while (delay > 0) {
      traffic.freeRateLimitWaitMs += delay;
      await pause(delay);
      // Timers can wake before the wall-clock deadline. Do not spend the last
      // retry sweep while every endpoint is still cooling down.
      delay = Math.max(
        0,
        Math.min(...pool.map((item) => item.retryAt)) - Date.now()
      );
    }
    return true;
  };
  const paceFreeDispatch = async (
    endpoint: FreeEndpointState,
    workload: "source" | DelegatedRpcComputeWorkload,
    selectiveHeader = false
  ) => {
    const minimumIntervalMs =
      workload === "source"
        ? selectiveHeader
          ? (selectiveHeaderMinimumIntervalMs ?? freeSourceMinimumIntervalMs)
          : freeSourceMinimumIntervalMs
        : workload === "order_projection" || workload === "foreground"
          ? freeOrderMinimumIntervalMs
          : freeMinimumIntervalMs;
    if (!minimumIntervalMs) return;
    const now = Date.now();
    const scheduledAt = Math.max(now, endpoint.nextDispatchAt);
    const delay = scheduledAt - now;
    // A fresh trade cannot accumulate seconds of background pacing at every
    // validation step. Prefer a ready free endpoint, then the configured,
    // budget-enforced foreground fallback instead of aging its observation.
    if (
      workload === "foreground" &&
      (foregroundPaidFallbackOnFreeFailure || paidFallbackOnFreeFailure) &&
      delay > 250
    )
      throw new RpcProxyBusyError();
    if (workload === "source" && delay > sourcePacingQueueWaitMs) {
      traffic.sourcePacingTimeouts++;
      traffic.overloadedBatches++;
      throw new RpcProxyBusyError();
    }
    endpoint.nextDispatchAt = scheduledAt + minimumIntervalMs;
    if (delay) {
      traffic.freePacingWaitMs += delay;
      await pause(delay);
    }
  };
  let closing = false;
  let handlers = 0;
  let onIdle: (() => void) | undefined;
  const server = createServer(async (request, output) => {
    if (closing) {
      output.setHeader("connection", "close");
      return response(output, 503, { error: "rpc_draining" });
    }
    handlers++;
    // A socket busy at close() can become idle after its final response.
    output.once("finish", () => {
      if (closing) setImmediate(() => server.closeIdleConnections());
    });
    let requestWorkload: "source" | DelegatedRpcComputeWorkload = "source";
    let unifiedWorkload: UnifiedRpcWorkload | undefined;
    let cancelSourceRequest: (() => void) | undefined;
    try {
      if (request.method === "GET" && request.url === "/health") {
        response(output, 200, { status: "ready" });
        return;
      }
      if (request.method === "GET" && request.url === "/unified/preflight") {
        const gate = options.unifiedPolicy;
        const workload = request.headers[rpcBudgetWorkloadHeader];
        if (
          !gate ||
          request.headers[unifiedRpcProfileHeader] !==
            unifiedRpcProfileId(gate.profile) ||
          !isUnifiedRpcWorkload(workload) ||
          !options.workloadBudgets?.[workload] ||
          !primaryPool.length
        ) {
          response(output, 403, { error: "unified_rpc_profile_unavailable" });
          return;
        }
        await gate.ready(workload);
        await options.workloadBudgets[workload]!.authorizeFreeDispatch();
        const permit = request.headers[unifiedRpcPermitHeader];
        const status = await gate.inspect(
          workload,
          typeof permit === "string" ? permit : undefined
        );
        response(output, 200, {
          profileId: unifiedRpcProfileId(gate.profile),
          manifestHash: unifiedRpcManifestId(gate.profile),
          chainId: gate.chainId,
          coordinatorId: gate.profile.coordinatorId,
          scope: gate.profile.scope,
          workload,
          limits: gate.profile.limits,
          // Legacy clients use `paid` to check direct replay admission.
          // Report steady-state fallback separately without breaking their
          // profile handshake or changing the indexed source identity.
          paid: "explicit_bounded_permit_only",
          paidFallback: freeFirstPaidFallback
            ? "daily_workload_budget"
            : "explicit_bounded_permit_only",
          ...status
        });
        return;
      }
      if (request.method === "GET" && request.url === "/metrics") {
        response(output, 200, {
          status: "ready",
          freeRouting: primaryPool.length > 0,
          freeLogRouting: logPool.length > 0,
          dedicatedFreeOrderRouting: configuredOrderPool.length > 0,
          paidFallbackOnFreeFailure,
          foregroundPaidFallbackOnFreeFailure,
          orderPaidFallbackOnFreeFailure,
          sourcePaidFallbackOnFreeFailure,
          salePaidFallbackOnFreeFailure,
          freeRequestTimeoutMs: freeTimeoutMs,
          freeOrderRequestTimeoutMs: freeOrderTimeoutMs,
          freeFirstPaidFallback,
          freeFailureCooldownMs,
          freeRateLimitCooldownMs,
          freeSourceMinimumIntervalMs,
          ...(selectiveHeaderMinimumIntervalMs !== undefined
            ? {
                bnbSelectiveHeaderMinimumIntervalMs:
                  selectiveHeaderMinimumIntervalMs
              }
            : {}),
          freeOrderMinimumIntervalMs,
          freeMinimumIntervalMs,
          sourcePacingQueueWaitMs,
          unifiedSourceQueue: options.unifiedSourceQueue ?? false,
          sourceQueueLimit: maximumQueuedSourceRequests,
          sourceQueueByteLimit: maximumQueuedSourceBytes,
          sourceQueueWaitMs,
          maximumConcurrentUpstreamRequests,
          maximumConcurrentOrderFreeRoutes,
          activeUpstreamRequests,
          activeOrderFreeRoutes,
          maximumObservedUpstreamRequests,
          queuedPriorityRequests:
            priorityQueue.order_projection.length +
            priorityQueue.sale.length +
            priorityQueue.foreground.length,
          queuedOrderRouteRequests: orderFreeRouteQueue.length,
          maximumQueuedPriorityRequests,
          queuedSourceRequests: sourceQueue.length,
          queuedSourceBytes,
          maximumQueuedSourceRequests: maximumObservedQueuedSourceRequests,
          preferredFreeEndpoints: {
            source: preferredSourcePrimary,
            logs: preferredLogs,
            orderProjection: preferredOrder,
            saleReplay: preferredSale
          },
          freeEndpoints: {
            primary: primaryPool.map(endpointMetrics),
            logs: logPool.map(endpointMetrics),
            orderProjection: orderPool.map(endpointMetrics),
            saleReplay: salePool.map(endpointMetrics),
            unifiedSource: unifiedPools.unified_source.map(endpointMetrics),
            unifiedEvidence: unifiedPools.unified_evidence.map(endpointMetrics),
            bnbArchive: archivePool.map(endpointMetrics),
            unifiedSourceLogs: sourceLogPool.map(endpointMetrics)
          },
          observedHead: observedHead?.toString() ?? null,
          traffic,
          unified: options.unifiedPolicy
            ? {
                profileId: unifiedRpcProfileId(options.unifiedPolicy.profile),
                chainId: options.unifiedPolicy.chainId,
                sourceRouting: unifiedSourcePaidPrimary
                  ? "paid_primary"
                  : unifiedSourcePaidLogs
                    ? "paid_logs_free_blocks"
                    : "free_first",
                traffic: unifiedTraffic,
                adaptiveRangeRejected,
                ...(selectiveConfigured
                  ? {
                      selective: {
                        primaryIndices: selectiveIndices,
                        poolSha256: options.bnbSelectivePoolSha256,
                        preferred: preferredSelective,
                        endpoints: selectivePool.map((state, index) => ({
                          primaryIndex: selectiveIndices![index],
                          coolingDown: state.retryAt > Date.now(),
                          failures: state.failures,
                          successes: state.successes
                        }))
                      }
                    }
                  : {}),
                ...(selectiveTransactionsConfigured
                  ? {
                      selectiveTransactions: {
                        primaryIndices: selectiveTransactionIndices,
                        poolSha256: options.bnbSelectivePoolSha256,
                        preferred: preferredSelectiveTransactions,
                        endpoints: selectiveTransactionPool.map(
                          (state, index) => ({
                            primaryIndex: selectiveTransactionIndices![index],
                            coolingDown: state.retryAt > Date.now(),
                            failures: state.failures,
                            successes: state.successes
                          })
                        )
                      }
                    }
                  : {})
              }
            : null,
          budget: options.budget.snapshot(),
          workloadBudgets: {
            source: options.budget.snapshot(),
            ...Object.fromEntries(
              Object.entries(options.workloadBudgets ?? {}).map(
                ([workload, budget]) => [workload, budget.snapshot()]
              )
            )
          }
        });
        return;
      }
      if (
        request.method !== "POST" ||
        !["/", "/foreground", unifiedRpcPath].includes(request.url ?? "") ||
        !/^application\/json(?:\s*;|$)/i.test(
          String(request.headers["content-type"] ?? "")
        )
      ) {
        response(output, 404, { error: "not_found" });
        return;
      }
      const rawWorkload =
        request.url === "/foreground"
          ? "foreground"
          : request.headers[rpcBudgetWorkloadHeader];
      if (
        request.url === "/foreground" &&
        request.headers[rpcBudgetWorkloadHeader] !== undefined &&
        request.headers[rpcBudgetWorkloadHeader] !== "foreground"
      ) {
        response(output, 400, { error: "invalid_rpc_workload" });
        return;
      }
      let workload: "source" | DelegatedRpcComputeWorkload = "source";
      let budget = options.budget;
      const profileHeader = request.headers[unifiedRpcProfileHeader];
      if (
        (request.url === unifiedRpcPath &&
          (profileHeader === undefined ||
            !isUnifiedRpcWorkload(rawWorkload))) ||
        (request.url !== unifiedRpcPath &&
          (profileHeader !== undefined || isUnifiedRpcWorkload(rawWorkload)))
      ) {
        response(output, 403, { error: "unified_rpc_path_or_headers_refused" });
        return;
      }
      if (isUnifiedRpcWorkload(rawWorkload) || profileHeader !== undefined) {
        const gate = options.unifiedPolicy;
        if (
          !gate ||
          profileHeader !== unifiedRpcProfileId(gate.profile) ||
          !isUnifiedRpcWorkload(rawWorkload) ||
          !options.workloadBudgets?.[rawWorkload]
        ) {
          response(output, 403, { error: "unified_rpc_profile_unavailable" });
          return;
        }
        unifiedWorkload = rawWorkload;
        await gate.ready(unifiedWorkload);
        budget = options.workloadBudgets[unifiedWorkload]!;
        // Evidence gets the bounded low-priority queue, independently paced
        // from replay; it never borrows the foreground monetary allocation.
        workload =
          unifiedWorkload === "unified_evidence"
            ? "order_projection"
            : "source";
      } else if (rawWorkload !== undefined) {
        if (
          !isDelegatedRpcComputeWorkload(rawWorkload) ||
          !options.workloadBudgets?.[rawWorkload]
        ) {
          response(output, 400, { error: "invalid_rpc_workload" });
          return;
        }
        workload = rawWorkload;
        budget = options.workloadBudgets[rawWorkload];
      }
      requestWorkload = workload;
      const configuredPaidFallbackAllowed =
        freeFirstPaidFallback ||
        paidFallbackOnFreeFailure ||
        (workload === "foreground" && foregroundPaidFallbackOnFreeFailure) ||
        (workload === "order_projection" && orderPaidFallbackOnFreeFailure) ||
        (workload === "source" && sourcePaidFallbackOnFreeFailure) ||
        (workload === "sale" && salePaidFallbackOnFreeFailure);
      const body = await bodyOf(request);
      const calls = parseRequests(
        body,
        freeFirstPaidFallback && !unifiedWorkload
      );
      if (unifiedWorkload) {
        try {
          validateUnifiedRpcCalls(
            options.unifiedPolicy!.profile,
            options.unifiedPolicy!.chainId,
            calls
          );
        } catch (error) {
          const rangeOnly =
            error instanceof UnifiedRpcRangeError &&
            isRangeOnlyUnifiedRejection(
              options.unifiedPolicy!.profile,
              options.unifiedPolicy!.chainId,
              calls
            );
          if (
            rangeOnly &&
            error.maximum >= 2 &&
            unifiedWorkload === "unified_source"
          )
            adaptiveRangeRejected.unified_source++;
          else unifiedTraffic[unifiedWorkload].refused++;
          if (error instanceof UnifiedRpcRangeError && rangeOnly) {
            const errors = calls.map((call) => ({
              jsonrpc: "2.0",
              id: call.id,
              error: {
                code: -32005,
                message:
                  error.maximum >= 2
                    ? `Max range: ${error.maximum}`
                    : error.message
              }
            }));
            response(
              output,
              200,
              Array.isArray(JSON.parse(body.toString())) ? errors : errors[0]!
            );
          } else
            response(output, 400, {
              error: {
                code: -32602,
                message: "Unified RPC source/method policy refused."
              }
            });
          return;
        }
      }
      let result: DispatchedResponse | undefined;
      let rejectedFreeResponse: DispatchedResponse | undefined;
      const logsOnly = calls.every((call) => call.method === "eth_getLogs");
      // A mixed batch must not send even one selective call to an unqualified
      // endpoint. Preserve the entire batch and all existing policy gates.
      const unifiedSourceSelective =
        selectiveConfigured &&
        unifiedWorkload === "unified_source" &&
        calls.some(
          (call) =>
            call.method === "eth_getTransactionByHash" ||
            call.method === "eth_getTransactionByBlockNumberAndIndex" ||
            (call.method === "eth_getBlockByNumber" &&
              Array.isArray(call.params) &&
              call.params[1] === false)
        );
      const unifiedSourceSelectiveTransactions =
        unifiedSourceSelective &&
        selectiveTransactionsConfigured &&
        calls.every(
          (call) => call.method === "eth_getTransactionByBlockNumberAndIndex"
        );
      // Only complete numeric-header batches use the optional faster pace.
      // Mixed batches, full blocks, transactions and other workloads retain
      // their existing intervals and the same endpoint reservation/circuit.
      const unifiedSourceSelectiveHeaders =
        unifiedSourceSelective &&
        calls.every(
          (call) =>
            call.method === "eth_getBlockByNumber" &&
            Array.isArray(call.params) &&
            call.params[1] === false &&
            blockNumber(call.params[0]) !== undefined
        );
      const unifiedSourceLogs =
        !unifiedSourceSelective &&
        unifiedWorkload === "unified_source" &&
        calls.some((call) => call.method === "eth_getLogs");
      // Only a single, policy-admitted Seaport code read may leave the
      // ordinary evidence pool. The worker verifies the chain-specific hash.
      const call = calls[0];
      const archiveRead =
        archivePool.length > 0 &&
        unifiedWorkload === "unified_evidence" &&
        calls.length === 1 &&
        call?.method === "eth_getCode" &&
        Array.isArray(call.params) &&
        typeof call.params[0] === "string" &&
        call.params[0].toLowerCase() ===
          seaportDeployment.address.toLowerCase() &&
        (observedHead === undefined ||
          BigInt(call.params[1]) + recentBlocks < observedHead);
      const orderRoute =
        workload === "order_projection" || workload === "foreground";
      const saleRoute = workload === "sale";
      const freePool = archiveRead
        ? archivePool
        : unifiedSourceSelective
          ? unifiedSourceSelectiveTransactions
            ? selectiveTransactionPool
            : selectivePool
          : unifiedSourceLogs
            ? sourceLogPool
            : unifiedWorkload
              ? unifiedPools[unifiedWorkload]
              : orderRoute
                ? orderPool
                : saleRoute
                  ? salePool
                  : logsOnly
                    ? logPool
                    : primaryPool;
      const boundedUnifiedSource =
        unifiedWorkload === "unified_source" &&
        calls.every((call) => {
          try {
            unifiedRpcPaidRange(call);
            return true;
          } catch {
            return false;
          }
        });
      // Keep log-containing batches intact. A pure numeric block batch can
      // use the existing free pool, then the same permit/budget admission if
      // that pool fails. No other workload or unbounded method gains fallback.
      const useUnifiedPaidPrimary =
        !unifiedSourceSelective &&
        boundedUnifiedSource &&
        (unifiedSourcePaidPrimary ||
          (unifiedSourcePaidLogs &&
            calls.some((call) => call.method === "eth_getLogs")));
      const useUnifiedFreeBlocks =
        unifiedSourcePaidLogs &&
        boundedUnifiedSource &&
        calls.every((call) => call.method === "eth_getBlockByNumber");
      const paidFallbackAllowed =
        (freeFirstPaidFallback || !unifiedSourceSelective) &&
        (configuredPaidFallbackAllowed || useUnifiedFreeBlocks);
      if (
        unifiedSourceSelective &&
        !calls.every(
          (call) =>
            isFreeRpcCall(call, observedHead, recentBlocks) ||
            call.method === "eth_getLogs"
        )
      ) {
        unifiedTraffic.unified_source.refused++;
        response(output, 400, { error: "selective_free_batch_unavailable" });
        return;
      }
      // Buffer explicitly selected source modes, after full request validation.
      // Free source queuing is opt-in and never grants paid fallback or permits.
      // Normal/legacy callers retain their existing backpressure.
      const sourceRequest =
        (unifiedSourcePaidPrimary ||
          unifiedSourcePaidLogs ||
          options.unifiedSourceQueue) &&
        unifiedWorkload === "unified_source"
          ? new AbortController()
          : undefined;
      if (sourceRequest) {
        cancelSourceRequest = () => {
          if (!output.writableEnded) sourceRequest.abort();
        };
        output.once("close", cancelSourceRequest);
        if (output.destroyed) sourceRequest.abort();
      }
      // This explicit source-only mode still reaches the normal bounded permit
      // and per-method budget admission below. Unbounded identity/tag/hash
      // reads and mixed batches retain their existing free-first behavior.
      if (
        !useUnifiedPaidPrimary &&
        freePool.length &&
        calls.every(
          (call) =>
            freeFirstPaidFallback ||
            isFreeRpcCall(call, observedHead, recentBlocks) ||
            // Unified calls have already passed the reviewed source/address,
            // deployment and range limits above. Permit those bounded source
            // scans and block-pinned contract reads (for example historical
            // portal competition rules) on the existing paced pool. Legacy reads
            // and the separate paid-fallback/permit admission remain unchanged.
            (unifiedWorkload === "unified_source" &&
              (call.method === "eth_getLogs" || call.method === "eth_call")) ||
            // Complete historical receipts require bytecode at that exact
            // block. The policy above already restricts code reads to reviewed
            // addresses and deployment bounds. Keep this exception within the
            // evidence workload; legacy historical state reads are unchanged.
            (unifiedWorkload === "unified_evidence" &&
              call.method === "eth_getCode")
        )
      ) {
        let releaseOrderRoute: (() => void) | undefined;
        try {
          releaseOrderRoute = orderRoute
            ? await acquireOrderFreeRoute()
            : undefined;
          // The policy gate runs before public-provider work and never consumes
          // the monetary Alchemy allowance.
          await budget.authorizeFreeDispatch();
          const maximumSweeps = orderRoute ? 2 : 1;
          for (let sweep = 0; sweep < maximumSweeps && !result; sweep++) {
            const preferred = unifiedSourceSelective
              ? unifiedSourceSelectiveTransactions
                ? preferredSelectiveTransactions
                : preferredSelective
              : unifiedSourceLogs
                ? preferredSourceLogs
                : orderRoute
                  ? preferredOrder
                  : saleRoute
                    ? preferredSale
                    : logsOnly
                      ? preferredLogs
                      : preferredSourcePrimary;
            // Archive providers are ordered and never change other workloads' preferences.
            const available = availableFreeEndpoints(
              freePool,
              archiveRead ? 0 : preferred
            );
            if (workload === "foreground")
              available.sort(
                (left, right) =>
                  left.state.nextDispatchAt - right.state.nextDispatchAt
              );
            else if (unifiedSourceLogs)
              available.sort((left, right) => {
                const leftDedicated = dedicatedSourceLogUrls.has(
                  left.state.url.href
                );
                const rightDedicated = dedicatedSourceLogUrls.has(
                  right.state.url.href
                );
                // Reserve capacity across configured log endpoints before
                // waiting. Otherwise a concurrent burst queues against the
                // same preference until its first response arrives. Primaries
                // remain ordered fallbacks; their log support can differ.
                if (leftDedicated !== rightDedicated)
                  return leftDedicated ? -1 : 1;
                return leftDedicated
                  ? left.state.nextDispatchAt - right.state.nextDispatchAt
                  : 0;
              });
            if (!available.length) {
              if (
                sweep + 1 < maximumSweeps &&
                (await waitForRateLimitRecovery(freePool))
              ) {
                traffic.freeRateLimitRetries++;
                continue;
              }
              traffic.freeCircuitOpenBatches++;
              break;
            }
            if (unifiedSourceSelectiveTransactions)
              preferredSelectiveTransactions =
                (available[0]!.index + 1) % freePool.length;
            else if (unifiedSourceSelective)
              preferredSelective = (available[0]!.index + 1) % freePool.length;
            else if (!unifiedSourceLogs && !logsOnly && workload === "source")
              preferredSourcePrimary =
                (available[0]!.index + 1) % freePool.length;
            let rateLimited = false;
            // The operator kill switch remains fail-closed, but public-provider
            // requests do not consume the monetary Alchemy CU allowance.
            for (const selected of available) {
              // Reserve a single recovery attempt before yielding to pacing or
              // the concurrency queue. Other requests use healthy providers.
              if (
                selected.state.retryAt > Date.now() ||
                selected.state.probeInFlight
              )
                continue;
              // Reserve before yielding. Concurrent requests skip this archive
              // until the response and its configured interval have elapsed.
              const archive = archiveRead
                ? archives[selected.index]
                : undefined;
              if (archive) {
                if (selected.state.nextDispatchAt > Date.now()) continue;
                selected.state.nextDispatchAt = Infinity;
              }
              const probing = selected.state.retryAt > 0;
              if (probing) selected.state.probeInFlight = true;
              const failuresBefore = selected.state.failures;
              try {
                if (!archive)
                  await paceFreeDispatch(
                    selected.state,
                    workload,
                    unifiedSourceSelectiveHeaders
                  );
                if (selected.state.retryAt > Date.now()) continue;
                const free = await boundedDispatch(
                  selected.state.url,
                  body,
                  Math.min(
                    orderRoute ? freeOrderTimeoutMs : freeTimeoutMs,
                    freePool.length > 1
                      ? maximumFreeFailoverAttemptMs
                      : Infinity
                  ),
                  workload,
                  sourceRequest ? { signal: sourceRequest.signal } : undefined
                );
                if (usableFreeResponse(free, calls, archiveRead)) {
                  result = free;
                  // A response from an older concurrent request must not clear
                  // a circuit opened by a more recent failure.
                  if (selected.state.failures === failuresBefore) {
                    selected.state.retryAt = 0;
                    selected.state.consecutiveFailures = 0;
                    selected.state.cooldowns = 0;
                  }
                  selected.state.successes++;
                  if (unifiedSourceLogs)
                    preferredSourceLogs =
                      (selected.index + 1) % freePool.length;
                  else if (orderRoute && !archive)
                    preferredOrder = selected.index;
                  else if (saleRoute)
                    preferredSale = (selected.index + 1) % freePool.length;
                  else if (logsOnly)
                    preferredLogs = (selected.index + 1) % freePool.length;
                  traffic.freeBatches++;
                  traffic.freeCalls += calls.length;
                  if (unifiedWorkload)
                    unifiedTraffic[unifiedWorkload].freeCalls += calls.length;
                  traffic.workloads[workload].freeCalls += calls.length;
                  increment(traffic.methods.free, calls);
                  break;
                }
                traffic.freeFailures++;
                const adaptive = unifiedSourceLogs
                  ? adaptiveUnifiedLogResponse(
                      free,
                      calls,
                      options.unifiedPolicy!.profile,
                      Array.isArray(JSON.parse(body.toString("utf8")))
                    )
                  : undefined;
                if (adaptive) {
                  // Return the usable range hint, even after an earlier 5xx.
                  // Native Ponder shrinks its own query; do not retry, rotate
                  // further or buy a paid request for this adaptive response.
                  result = adaptive;
                  selected.state.failures++;
                  selected.state.consecutiveFailures = 0;
                  if (selected.state.failures === failuresBefore + 1) {
                    selected.state.retryAt = 0;
                    selected.state.cooldowns = 0;
                  }
                  break;
                }
                rejectedFreeResponse ??= free;
                selected.state.failures++;
                let disposition = freeFailureDisposition(free);
                if (
                  freeFirstPaidFallback &&
                  terminalRpcResponse(free, calls, archiveRead)
                ) {
                  // Reverts and invalid caller arguments are not outages.
                  result = free;
                  break;
                }
                if (freeFirstPaidFallback && disposition === "request")
                  disposition = "transient";
                if (disposition === "transient")
                  selected.state.consecutiveFailures++;
                else selected.state.consecutiveFailures = 0;
                // A bounded caller can adapt to an oversized log range. Other
                // request-specific errors must not open the endpoint circuit.
                if (disposition === "adaptive" || disposition === "request") {
                  if (selected.state.failures === failuresBefore + 1) {
                    selected.state.retryAt = 0;
                    selected.state.cooldowns = 0;
                  }
                  if (disposition === "adaptive") break;
                }
                if (disposition === "rate_limit") {
                  rateLimited = true;
                  coolDown(selected.state, freeRateLimitCooldownMs);
                } else if (
                  (probing && disposition === "transient") ||
                  disposition === "cooldown" ||
                  selected.state.consecutiveFailures >= 3
                )
                  coolDown(selected.state, freeFailureCooldownMs);
              } catch (error) {
                if (
                  error instanceof RpcProxyBusyError ||
                  error instanceof RpcProxyCancelledError
                )
                  throw error;
                traffic.freeFailures++;
                selected.state.failures++;
                const adaptive = adaptiveLogSizeResponse(
                  error,
                  calls,
                  unifiedWorkload,
                  Array.isArray(JSON.parse(body.toString("utf8")))
                );
                if (adaptive) {
                  result = adaptive;
                  selected.state.consecutiveFailures = 0;
                  break;
                }
                selected.state.consecutiveFailures++;
                if (
                  probing ||
                  (error instanceof Error && error.name === "TimeoutError") ||
                  selected.state.consecutiveFailures >= 3
                )
                  coolDown(selected.state, freeFailureCooldownMs);
              } finally {
                if (archive)
                  selected.state.nextDispatchAt =
                    Date.now() + archive.minimumIntervalMs;
                if (probing) selected.state.probeInFlight = false;
              }
              if (unifiedSourceLogs)
                preferredSourceLogs = (selected.index + 1) % freePool.length;
              else if (orderRoute && !archive)
                preferredOrder = (selected.index + 1) % freePool.length;
              else if (saleRoute)
                preferredSale = (selected.index + 1) % freePool.length;
              else if (logsOnly)
                preferredLogs = (selected.index + 1) % freePool.length;
            }
            if (
              !result &&
              rateLimited &&
              sweep + 1 < maximumSweeps &&
              (await waitForRateLimitRecovery(freePool))
            ) {
              traffic.freeRateLimitRetries++;
              continue;
            }
            break;
          }
        } catch (error) {
          // A saturated free-route queue is an infrastructure failure too.
          // Interactive trades may use their already configured paid fallback;
          // background jobs keep their existing backpressure and cannot spend
          // the foreground allowance. reserve() below still enforces every CU.
          if (
            !(error instanceof RpcProxyBusyError) ||
            (!freeFirstPaidFallback && workload !== "foreground") ||
            !paidFallbackAllowed
          )
            throw error;
        } finally {
          releaseOrderRoute?.();
        }
        if (!result && paidFallbackAllowed) traffic.fallbackBatches++;
        if (!result && !paidFallbackAllowed) {
          traffic.freeOnlyFailures++;
          if (rejectedFreeResponse) result = rejectedFreeResponse;
          else {
            response(output, 502, { error: "free_rpc_unavailable" });
            return;
          }
        }
      }
      if (!result) {
        const reservePaidDispatch = async () => {
          checkCancelled(sourceRequest?.signal);
          const permit = request.headers[unifiedRpcPermitHeader];
          // Steady-state fallback is authorized by the explicit routing policy
          // and the existing daily/workload budgets. An explicitly supplied
          // replay permit remains binding (including its expiry and range).
          // Paid-primary/replay modes retain the mandatory permit gate.
          if (
            unifiedWorkload &&
            (!freeFirstPaidFallback || permit !== undefined)
          ) {
            try {
              await options.unifiedPolicy!.reservePaid(
                typeof permit === "string" ? permit : undefined,
                calls
              );
            } catch {
              unifiedTraffic[unifiedWorkload].refused++;
              throw new RpcPaidPermitRefusedError();
            }
          }
          for (const call of calls) {
            checkCancelled(sourceRequest?.signal);
            await budget.reserve(call.method);
          }
        };
        // A queued source must own a slot before paid admission. A full,
        // timed-out or disconnected queue never spends permit/budget CU.
        if (!sourceRequest) await reservePaidDispatch();
        try {
          result = await boundedDispatch(
            options.upstream,
            body,
            freeFirstPaidFallback ? 5000 : 30000,
            workload,
            sourceRequest
              ? {
                  signal: sourceRequest.signal,
                  beforeDispatch: reservePaidDispatch
                }
              : undefined
          );
        } catch (error) {
          result = adaptiveLogSizeResponse(
            error,
            calls,
            unifiedWorkload,
            Array.isArray(JSON.parse(body.toString("utf8")))
          );
          if (!result) throw error;
        }
        traffic.paidBatches++;
        traffic.paidCalls += calls.length;
        if (unifiedWorkload)
          unifiedTraffic[unifiedWorkload].paidCalls += calls.length;
        traffic.workloads[workload].paidCalls += calls.length;
        increment(traffic.methods.paid, calls);
      }
      const items = responseItems(result);
      if (items) observedHead = updateObservedHead(items, calls, observedHead);
      output.writeHead(result.status, {
        "content-type": result.contentType,
        "content-length": result.payload.length,
        "cache-control": "no-store"
      });
      output.end(result.payload);
    } catch (error) {
      const budget = rpcComputeBudgetError(error);
      if (error instanceof RpcProxyCancelledError || shutdown.signal.aborted)
        return;
      if (error instanceof RpcPaidPermitRefusedError)
        response(output, 403, { error: "unified_rpc_paid_permit_refused" });
      else if (error instanceof RpcProxyBusyError) {
        if (requestWorkload === "source") {
          output.setHeader("retry-after", "1");
          response(output, 429, { error: "rpc_proxy_rate_limited" });
        } else response(output, 503, { error: "rpc_proxy_busy" });
      } else if (budget) {
        output.setHeader(
          "retry-after",
          String(Math.max(1, Math.ceil(budget.retryAfterMs / 1000)))
        );
        response(output, 429, { error: "rpc_budget_exhausted" });
      } else if (error instanceof UnifiedRpcPolicyUnavailable) {
        response(output, 503, { error: error.code });
      } else response(output, 502, { error: "rpc_proxy_failed" });
    } finally {
      if (cancelSourceRequest) output.off("close", cancelSourceRequest);
      if (--handlers === 0) onIdle?.();
    }
  });

  // http.Server.close() alone waits indefinitely for partial requests and
  // does not account for handlers still running after a client disconnects.
  let draining: Promise<void> | undefined;
  async function drain(graceMs: number) {
    closing = true;
    const start = performance.now();
    const counts = () => ({
      elapsedMs: Math.round(performance.now() - start),
      handlers,
      activeUpstreamRequests,
      queued:
        sourceQueue.length +
        orderFreeRouteQueue.length +
        Object.values(priorityQueue).reduce((n, queue) => n + queue.length, 0)
    });
    console.log(JSON.stringify({ event: "rpc_draining", ...counts() }));
    const closed = new Promise<void>((resolve) =>
      server.close(() => resolve())
    );
    const done = new Promise<void>((resolve) => {
      if (handlers === 0) resolve();
      else onIdle = resolve;
    });
    const timer = setTimeout(() => {
      console.log(JSON.stringify({ event: "rpc_drain_cancel", ...counts() }));
      shutdown.abort();
      // Release all queue timers before an aborted fetch can promote a waiter.
      for (const queue of [
        sourceQueue,
        orderFreeRouteQueue,
        ...Object.values(priorityQueue)
      ]) {
        for (const waiter of queue.splice(0)) {
          clearTimeout(waiter.timer);
          waiter.detach?.();
          waiter.reject(new RpcProxyCancelledError());
        }
      }
      queuedSourceBytes = 0;
      server.closeAllConnections();
    }, graceMs);
    try {
      await Promise.all([closed, done]);
      console.log(JSON.stringify({ event: "rpc_drained", ...counts() }));
    } finally {
      clearTimeout(timer);
    }
  }
  return Object.assign(server, {
    drain: (graceMs = 8000) => (draining ??= drain(graceMs))
  });
}

async function main() {
  const environment = readRpcBudgetProxyEnvironment();
  const coordinator = createOpenSeaRequestBudget(process.env, 1);
  const unified = readUnifiedRpcPolicyEnvironment();
  const proxy = createRpcBudgetProxy({
    upstream: environment.upstream,
    freeFirstPaidFallback: environment.freeFirstPaidFallback,
    freeUpstream: environment.freeUpstream,
    freeLogUpstream: environment.freeLogUpstream,
    freeUpstreams: environment.freeUpstreams,
    freeLogUpstreams: environment.freeLogUpstreams,
    freeOrderUpstreams: environment.freeOrderUpstreams,
    bnbArchiveUpstreams: environment.bnbArchiveUpstreams,
    freeRecentBlocks: environment.freeRecentBlocks,
    freeRequestTimeoutMs: environment.freeRequestTimeoutMs,
    freeOrderRequestTimeoutMs: environment.freeOrderRequestTimeoutMs,
    freeOrderMinimumIntervalMs: environment.freeOrderMinimumIntervalMs,
    maximumConcurrentUpstreamRequests:
      environment.maximumConcurrentUpstreamRequests,
    paidFallbackOnFreeFailure: environment.paidFallbackOnFreeFailure,
    foregroundPaidFallbackOnFreeFailure:
      environment.foregroundPaidFallbackOnFreeFailure,
    orderPaidFallbackOnFreeFailure: environment.orderPaidFallbackOnFreeFailure,
    sourcePaidFallbackOnFreeFailure:
      environment.sourcePaidFallbackOnFreeFailure,
    salePaidFallbackOnFreeFailure: environment.salePaidFallbackOnFreeFailure,
    unifiedSourcePaidPrimary: environment.unifiedSourcePaidPrimary,
    unifiedSourcePaidLogs: environment.unifiedSourcePaidLogs,
    unifiedSourceQueue: environment.unifiedSourceQueue,
    bnbSelectivePrimaryIndices: environment.bnbSelectivePrimaryIndices,
    bnbSelectivePoolSha256: environment.bnbSelectivePoolSha256,
    bnbSelectiveTransactionPrimaryIndices:
      environment.bnbSelectiveTransactionPrimaryIndices,
    bnbSelectiveHeaderMinimumIntervalMs:
      environment.bnbSelectiveHeaderMinimumIntervalMs,
    budget: coordinator.rpcBudget("source", "background"),
    unifiedPolicy: unified
      ? createUnifiedRpcPolicyGate(
          coordinator.pool,
          coordinator.scope,
          unified.profile,
          unified.chainId
        )
      : undefined,
    workloadBudgets: {
      order_projection: coordinator.rpcBudget("order_projection", "background"),
      sale: coordinator.rpcBudget("sale", "background"),
      foreground: coordinator.rpcBudget("foreground", "foreground"),
      unified_source: coordinator.rpcBudget("unified_source", "background"),
      unified_evidence: coordinator.rpcBudget("unified_evidence", "background")
    }
  });
  proxy.requestTimeout = 35000;
  proxy.headersTimeout = 10000;
  proxy.maxRequestsPerSocket = 1000;
  const stop = () => {
    void proxy.drain();
  };
  try {
    await new Promise<void>((resolve, reject) => {
      proxy.once("error", reject);
      proxy.listen(environment.port, environment.host, resolve);
    });
    process.on("SIGTERM", stop);
    process.on("SIGINT", stop);
    console.log(
      JSON.stringify({
        service: "yunipals-rpc-budget-proxy",
        status: "started"
      })
    );
    await new Promise<void>((resolve) => proxy.once("close", resolve));
    await proxy.drain();
  } finally {
    process.off("SIGTERM", stop);
    process.off("SIGINT", stop);
    const start = performance.now();
    await coordinator.close();
    console.log(
      JSON.stringify({
        event: "rpc_budget_closed",
        elapsedMs: Math.round(performance.now() - start)
      })
    );
  }
}

export function isRpcBudgetProxyMain(
  argv = process.argv[1],
  modulePath = fileURLToPath(import.meta.url)
) {
  return Boolean(
    argv && realpathSync(resolve(argv)) === realpathSync(resolve(modulePath))
  );
}

if (isRpcBudgetProxyMain())
  main().catch(() => {
    console.error(
      "RPC budget proxy stopped after a configuration or runtime failure."
    );
    process.exitCode = 1;
  });
