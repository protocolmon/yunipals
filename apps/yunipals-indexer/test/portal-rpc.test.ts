import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createPublicClient,
  decodeFunctionData,
  encodeFunctionResult,
  encodeFunctionData,
  multicall3Abi,
  parseAbi,
  type Hex
} from "viem";
import {
  portalRpcTransport,
  portalRpcClient,
  portalLogBlockRange,
  portalRpcUrls,
  preflightPortalRpc,
  verifyPortalRpcChains
} from "../lib/portals/rpc.js";

const hash = `0x${"a".repeat(64)}` as Hex;
const absent = `0x${"b".repeat(64)}` as Hex;
const grading = "0x1111111111111111111111111111111111111111";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function rpc(
  response: (host: string, method: string, params: unknown[]) => unknown
) {
  const methods: string[] = [];
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const body = (await request.json()) as {
        id: number;
        method: string;
        params: unknown[];
      };
      methods.push(body.method);
      const value = await response(
        new URL(request.url).hostname,
        body.method,
        body.params
      );
      if (value instanceof Error)
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: body.id,
            error: { code: -32603, message: value.message }
          }),
          { status: 503 }
        );
      return new Response(
        JSON.stringify({ jsonrpc: "2.0", id: body.id, result: value }),
        { headers: { "content-type": "application/json" } }
      );
    }
  );
  return methods;
}
describe("portal RPC compatibility", () => {
  it("bounds configured historical log ranges without changing the default", () => {
    expect(portalLogBlockRange({})).toBe(2000n);
    expect(portalLogBlockRange({ PORTALS_LOG_BLOCK_RANGE: "1000" })).toBe(
      1000n
    );
    for (const value of [
      "",
      "0",
      "-1",
      "2001",
      "1.5",
      "1e3",
      "99999999999999999"
    ])
      expect(() =>
        portalLogBlockRange({ PORTALS_LOG_BLOCK_RANGE: value })
      ).toThrow("between 1 and 2000");
  });
  it("validates endpoints without leaking credentials and restricts insecure local overrides", () => {
    expect(
      portalRpcUrls({
        PORTALS_RPC_URL: "https://one.test/key",
        PORTALS_RPC_FALLBACK_URLS: "https://two.test,https://one.test/key"
      })
    ).toHaveLength(2);
    expect(() =>
      portalRpcUrls({ PORTALS_RPC_URL: "http://remote.test/private-key" })
    ).toThrow("HTTPS");
    expect(() =>
      portalRpcUrls({ PORTALS_RPC_URL: "https://user:secret@one.test" })
    ).toThrow("user information");
    expect(
      portalRpcUrls({
        PORTALS_RPC_URL: "http://127.0.0.1:8545",
        PORTALS_CHAIN_ID: "31337",
        PORTALS_ALLOW_LOCAL_CHAIN: "true"
      })
    ).toHaveLength(1);
  });
  it("uses a fallback for gateway access errors without converting errors to null", async () => {
    rpc((host, method) =>
      method === "eth_chainId"
        ? "0x2105"
        : host === "one.test"
          ? new Error("archive access denied")
          : null
    );
    const client = createPublicClient({
      transport: portalRpcTransport(
        ["https://one.test", "https://two.test"],
        8453
      )
    });
    expect(
      await client.request({
        method: "eth_getTransactionReceipt",
        params: [absent]
      })
    ).toBeNull();
  });
  it("requires each endpoint to match the configured chain", async () => {
    rpc((host) => (host === "one.test" ? "0x2105" : "0x1"));
    await expect(
      verifyPortalRpcChains(
        ["https://one.test", "https://two.test/secret-key"],
        8453
      )
    ).rejects.toThrow("RPC 2");
  });
  it("retains an unavailable fallback for verified recovery", async () => {
    rpc((host) =>
      host === "one.test" ? "0x2105" : new Error("rate limit exceeded")
    );
    const warnings: string[] = [];
    expect(
      await verifyPortalRpcChains(
        ["https://one.test", "https://two.test/secret-key"],
        8453,
        (message) => warnings.push(message)
      )
    ).toEqual(["https://one.test", "https://two.test/secret-key"]);
    expect(warnings).toEqual([
      "Portal RPC 2 is unavailable; it will be retried automatically."
    ]);
  });
  it("starts through a healthy fallback when the primary is unavailable", async () => {
    rpc((host) => (host === "two.test" ? "0x2105" : new Error("unavailable")));
    expect(
      await verifyPortalRpcChains(
        ["https://one.test/secret-key", "https://two.test"],
        8453,
        () => {}
      )
    ).toEqual(["https://one.test/secret-key", "https://two.test"]);
  });
  it("fails closed when no endpoint can be verified", async () => {
    rpc(() => new Error("unavailable"));
    await expect(
      verifyPortalRpcChains(["https://one.test/secret-key"], 8453, () => {})
    ).rejects.toThrow("No portal RPC endpoint is available.");
  });
  it("ejects a failed provider, backs off repeated failures and restores it without restart", async () => {
    let now = Date.now(),
      healthy = false;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const seen: string[] = [];
    rpc((host, method) => {
      seen.push(`${host}:${method}`);
      if (method === "eth_chainId") return "0x2105";
      if (host === "one.test" && !healthy) return new Error("unavailable");
      return host === "one.test" ? "0x1" : "0x2";
    });
    const report = vi.fn();
    const client = createPublicClient({
      transport: portalRpcTransport(
        ["https://one.test", "https://two.test"],
        8453,
        report
      )
    });
    const read = () => client.request({ method: "eth_blockNumber" });
    expect(await read()).toBe("0x2");
    seen.length = 0;
    expect(await read()).toBe("0x2");
    expect(seen).toEqual(["two.test:eth_blockNumber"]);
    now += 30_001;
    expect(await read()).toBe("0x2");
    healthy = true;
    now += 30_001;
    seen.length = 0;
    expect(await read()).toBe("0x2"); // second failure has a 60-second cooldown
    expect(seen).toEqual(["two.test:eth_blockNumber"]);
    now += 30_001;
    seen.length = 0;
    expect(await read()).toBe("0x1");
    expect(seen).toEqual(["one.test:eth_chainId", "one.test:eth_blockNumber"]);
    expect(report.mock.calls.map(([event]) => event)).toEqual([
      {
        event: "portal_rpc_unavailable",
        endpoint: 1,
        retryAfterMs: 30_000,
        rpcCode: -32603
      },
      {
        event: "portal_rpc_unavailable",
        endpoint: 1,
        retryAfterMs: 60_000,
        rpcCode: -32603
      },
      { event: "portal_rpc_recovered", endpoint: 1 }
    ]);
  });
  it("permits only one recovery probe and checks its chain before readmission", async () => {
    let now = Date.now(),
      recovering = false;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let probes = 0;
    rpc(async (host, method) => {
      if (host === "one.test") {
        if (recovering && method === "eth_chainId") {
          probes++;
          await gate;
          return "0x1"; // recovered URL now serves the wrong chain
        }
        if (method !== "eth_chainId") return new Error("unavailable");
      }
      return method === "eth_chainId" ? "0x2105" : "0x2";
    });
    const client = createPublicClient({
      transport: portalRpcTransport(
        ["https://one.test", "https://two.test"],
        8453
      )
    });
    const read = () => client.request({ method: "eth_blockNumber" });
    expect(await read()).toBe("0x2");
    now += 30_001;
    recovering = true;
    const first = read();
    await vi.waitFor(() => expect(probes).toBe(1));
    expect(
      await client.request({
        method: "eth_getBalance",
        params: [grading, "latest"]
      })
    ).toBe("0x2");
    release();
    expect(await first).toBe("0x2");
    now += 600_000;
    expect(await read()).toBe("0x2");
    expect(probes).toBe(1);
  });
  it("shares initial chain verification without rejecting concurrent healthy requests", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let checks = 0;
    rpc(async (_host, method) => {
      if (method === "eth_chainId") {
        checks++;
        await gate;
        return "0x2105";
      }
      return "0x1";
    });
    const client = createPublicClient({
      transport: portalRpcTransport(["https://one.test"], 8453)
    });
    const requests = Promise.all(
      Array.from({ length: 5 }, () =>
        client.request({ method: "eth_blockNumber" })
      )
    );
    await vi.waitFor(() => expect(checks).toBe(1));
    release();
    expect(await requests).toEqual(Array(5).fill("0x1"));
    expect(checks).toBe(1);
  });
  it("coalesces identical pending reads but refreshes completed state", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    rpc(async (_host, method) => {
      if (method === "eth_chainId") return "0x2105";
      calls++;
      await gate;
      return calls === 1 ? "0x1" : "0x2";
    });
    const client = createPublicClient({
      transport: portalRpcTransport(["https://one.test"], 8453)
    });
    const read = () =>
      client.request({
        method: "eth_call",
        params: [{ to: grading, data: "0x1234" }, "latest"]
      });
    const pending = Promise.all(Array.from({ length: 20 }, read));
    await vi.waitFor(() => expect(calls).toBe(1));
    release();
    expect(await pending).toEqual(Array(20).fill("0x1"));
    expect(await read()).toBe("0x2");
    expect(calls).toBe(2);
  });
  it("paces distinct read bursts and keeps block-specific results separate", async () => {
    vi.useFakeTimers();
    try {
      const starts: number[] = [];
      rpc((_host, method, params) => {
        if (method === "eth_chainId") return "0x2105";
        starts.push(Date.now());
        return params[1];
      });
      const client = createPublicClient({
        transport: portalRpcTransport(["https://one.test"], 8453)
      });
      const pending = Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          client.request({
            method: "eth_call",
            params: [{ to: grading }, `0x${(i + 1).toString(16)}`]
          })
        )
      );
      await vi.runAllTimersAsync();
      expect(await pending).toEqual(
        Array.from({ length: 10 }, (_, i) => `0x${(i + 1).toString(16)}`)
      );
      expect(starts).toHaveLength(10);
      expect(starts.at(-1)! - starts[0]).toBeGreaterThanOrEqual(900);
    } finally {
      vi.useRealTimers();
    }
  });
  it("fails queued reads over without hammering a newly ejected endpoint", async () => {
    vi.useFakeTimers();
    try {
      let failedCalls = 0;
      rpc((host, method) => {
        if (method === "eth_chainId") return "0x2105";
        if (host === "one.test") {
          failedCalls++;
          return new Error("rate limited");
        }
        return "0x2";
      });
      const client = createPublicClient({
        transport: portalRpcTransport(
          ["https://one.test", "https://two.test"],
          8453,
          () => {}
        )
      });
      const pending = Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          client.request({
            method: "eth_call",
            params: [{ to: grading }, `0x${(i + 1).toString(16)}`]
          })
        )
      );
      await vi.runAllTimersAsync();
      expect(await pending).toEqual(Array(10).fill("0x2"));
      expect(failedCalls).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
  it("batches read-only contract calls while preserving blocks and simulation senders", async () => {
    const abi = parseAbi(["function value() view returns (uint256)"]);
    const data = encodeFunctionData({ abi, functionName: "value" });
    const seen: { to: string; from?: string; block: string; count: number }[] =
      [];
    rpc((_host, method, params) => {
      if (method === "eth_chainId") return "0x2105";
      if (method !== "eth_call") throw new Error("unexpected method");
      const tx = params[0] as { to: string; from?: string; data: Hex };
      const block = params[1] as string;
      if (tx.data === data) {
        seen.push({ to: tx.to, from: tx.from, block, count: 1 });
        return encodeFunctionResult({ abi, functionName: "value", result: 3n });
      }
      const call = decodeFunctionData({ abi: multicall3Abi, data: tx.data });
      if (call.functionName !== "aggregate3")
        throw new Error("unexpected aggregate");
      seen.push({ to: tx.to, block, count: call.args[0].length });
      return encodeFunctionResult({
        abi: multicall3Abi,
        functionName: "aggregate3",
        result: call.args[0].map(() => ({
          success: true,
          returnData: encodeFunctionResult({
            abi,
            functionName: "value",
            result: 2n
          })
        }))
      });
    });
    const client = portalRpcClient(["https://one.test"], 8453);
    const other = "0x2222222222222222222222222222222222222222";
    const read = (
      address: typeof grading | typeof other,
      blockNumber: bigint
    ) =>
      client.readContract({ address, abi, functionName: "value", blockNumber });
    expect(
      await Promise.all([
        read(grading, 100000n),
        read(other, 100000n),
        read(grading, 100001n)
      ])
    ).toEqual([2n, 2n, 2n]);
    expect(seen).toHaveLength(2);
    expect(seen.map((x) => [x.block, x.count])).toEqual([
      ["0x186a0", 2],
      ["0x186a1", 1]
    ]);
    expect(
      seen.every(
        (x) =>
          x.to.toLowerCase() === "0xca11bde05977b3631167028862be2a173976ca11"
      )
    ).toBe(true);
    await client.call({ account: other, to: grading, data });
    expect(seen.at(-1)).toEqual({
      to: grading,
      from: other,
      block: "latest",
      count: 1
    });
    const local = portalRpcClient(["https://one.test"], 31337);
    expect(local.batch?.multicall).toBeUndefined();
  });
  it("reports rate limiting without URLs and clears failed shared reads", async () => {
    let healthy = false;
    vi.stubGlobal(
      "fetch",
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const body = await new Request(input, init).json();
        if (!healthy)
          return new Response("limited: secret-key", { status: 429 });
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: body.id,
            result: body.method === "eth_chainId" ? "0x2105" : "0x2"
          }),
          { headers: { "content-type": "application/json" } }
        );
      }
    );
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const report = vi.fn();
    const client = createPublicClient({
      transport: portalRpcTransport(
        ["https://one.test/secret-key"],
        8453,
        report
      )
    });
    const read = () => client.request({ method: "eth_blockNumber" });
    await expect(Promise.all([read(), read()])).rejects.toThrow();
    expect(report).toHaveBeenCalledWith({
      event: "portal_rpc_unavailable",
      endpoint: 1,
      retryAfterMs: 30000,
      httpStatus: 429
    });
    expect(JSON.stringify(report.mock.calls)).not.toContain("secret-key");
    healthy = true;
    now += 30001;
    expect(await read()).toBe("0x2");
  });
  it.each([3, -32602])(
    "does not eject a provider for a request error %s",
    async (code) => {
      let calls = 0;
      vi.stubGlobal(
        "fetch",
        async (input: RequestInfo | URL, init?: RequestInit) => {
          const body = await new Request(input, init).json();
          if (body.method !== "eth_chainId") calls++;
          return new Response(
            JSON.stringify(
              body.method === "eth_chainId"
                ? { jsonrpc: "2.0", id: body.id, result: "0x2105" }
                : {
                    jsonrpc: "2.0",
                    id: body.id,
                    error: { code, message: "request rejected" }
                  }
            ),
            { headers: { "content-type": "application/json" } }
          );
        }
      );
      const client = createPublicClient({
        transport: portalRpcTransport(["https://one.test"], 8453)
      });
      for (let i = 0; i < 2; i++)
        await expect(
          client.request({
            method: "eth_call",
            params: [{ to: grading }, "latest"]
          })
        ).rejects.toThrow();
      expect(calls).toBe(2);
    }
  );
  it("performs only read operations and flags incompatible missing-receipt behavior", async () => {
    const methods = rpc((_host, method, params) => {
      if (method === "eth_chainId") return "0x2105";
      if (method === "eth_getCode") return "0x6000";
      if (method === "eth_getTransactionByHash") return null;
      if (method === "eth_blockNumber") return "0x800";
      if (method === "eth_getLogs") {
        const range = params[0] as { fromBlock: Hex; toBlock: Hex };
        if (BigInt(range.toBlock) - BigInt(range.fromBlock) >= 1000n)
          return new Error("provider permits at most 1000 blocks");
        return [];
      }
      if (method === "eth_getBlockByNumber")
        return { number: params[0], hash, timestamp: "0x10", transactions: [] };
      if (method === "eth_getTransactionReceipt") {
        if (params[0] === absent) return new Error("personal token required");
        return {
          transactionHash: hash,
          blockNumber: "0x14",
          blockHash: hash,
          status: "0x1",
          transactionIndex: "0x0",
          gasUsed: "0x5208",
          cumulativeGasUsed: "0x5208",
          effectiveGasPrice: "0x1",
          logs: [],
          type: "0x2"
        };
      }
      throw new Error("Unexpected test RPC");
    });
    const report = await preflightPortalRpc(["https://one.test"], {
      chainId: 8453,
      grading,
      startBlock: 20n,
      knownTransaction: hash,
      absentTransaction: absent,
      logBlockRange: 1000n
    });
    expect(report.ready).toBe(false);
    expect(report.reports[0].checks).toEqual({
      chain: true,
      historicalCode: true,
      knownReceipt: true,
      missingTransaction: true,
      missingReceipt: false,
      historicalLogs: true
    });
    expect(report.reports[0].blockNumber).toBe("1019");
    expect(methods.every((method) => !/send|sign/.test(method))).toBe(true);
  });
});

it("allows only explicitly configured loopback gateways for production HTTP RPC", () => {
  const env = {
    PORTALS_CHAIN_ID: "8453",
    PORTALS_RPC_URL: "http://127.0.0.1:19000/foreground",
    PORTALS_RPC_GATEWAY: "true"
  };
  expect(portalRpcUrls(env)).toEqual([env.PORTALS_RPC_URL]);
  expect(() =>
    portalRpcUrls({ ...env, PORTALS_RPC_GATEWAY: undefined })
  ).toThrow();
  for (const url of [
    "http://example.com",
    "http://127.0.0.1:19000/unified",
    "http://127.0.0.1:19000/?key=secret",
    "http://user:pass@127.0.0.1:19000"
  ]) {
    expect(() => portalRpcUrls({ ...env, PORTALS_RPC_URL: url })).toThrow();
  }
});

it("lets the gateway recover without a second feature-level quarantine", async () => {
  let calls = 0;
  const report = vi.fn();
  rpc((_host, method) => {
    if (method === "eth_chainId") return "0x2105";
    return ++calls === 1 ? new Error("Gateway unavailable") : "0x10";
  });
  const client = createPublicClient({
    transport: portalRpcTransport(
      ["http://127.0.0.1:19000/foreground"],
      8453,
      report
    )
  });
  await expect(client.getBlockNumber({ cacheTime: 0 })).rejects.toThrow();
  expect(await client.getBlockNumber({ cacheTime: 0 })).toBe(16n);
  expect(calls).toBe(2);
  expect(report).not.toHaveBeenCalled();
});
