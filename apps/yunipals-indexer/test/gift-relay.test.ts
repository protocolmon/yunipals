import { afterEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { ExecutionRevertedError } from "viem";
import { registerPortalRoutes } from "../lib/portals/routes.js";
import type { PortalRuntime } from "../lib/portals/runtime.js";

const address = (n: number) => `0x${n.toString(16).padStart(40, "0")}`;
const body = {
  giftId: "1",
  recipient: address(10),
  deadline: "1200",
  signature: "0x1234",
  action: "claim-open",
  version: "1"
};
function fixture() {
  const readContract = vi.fn(
    async ({ functionName }: { functionName: string }) => {
      if (functionName === "hasRole" || functionName === "creationPaused")
        return false;
      return (
        {
          promoRegistry: address(4),
          issuer: address(5),
          cards: address(1),
          usdc: address(2),
          grading: address(3),
          promo: address(4),
          linkEscrow: address(6),
          gifts: address(5),
          owner: address(9)
        } as Record<string, string>
      )[functionName];
    }
  );
  const call = vi.fn(async () => ({}));
  const send = vi.fn(async () => `0x${"a".repeat(64)}`);
  const snapshot = vi.fn(async () => {
    throw new Error("Indexer is behind");
  });
  const runtime = {
    chain: {
      deployment: {
        cards: address(1),
        usdc: address(2),
        grading: address(3),
        chainId: 8453
      },
      client: {
        readContract,
        call,
        getBlock: async () => ({ timestamp: 1000n })
      }
    },
    giftRelay: {
      sender: { wallet: { account: { address: address(11) } }, send }
    },
    ledger: { snapshot }
  } as unknown as PortalRuntime;
  const get = vi.fn(async () => runtime);
  const app = new Hono();
  registerPortalRoutes(app, { enabled: () => true, runtime: get });
  const request = (value: unknown = body) =>
    app.request("/v1/portals/gifts/relay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(value)
    });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  return { request, readContract, call, send, snapshot, get, log };
}
afterEach(() => vi.restoreAllMocks());
describe("gift relay recovery boundary", () => {
  it("can sponsor a gift while the unrelated grading indexer is unavailable", async () => {
    const f = fixture();
    const response = await f.request();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      hash: `0x${"a".repeat(64)}`,
      state: "submitted"
    });
    expect(f.snapshot).not.toHaveBeenCalled();
    expect(f.call).toHaveBeenCalledOnce();
    expect(f.send).toHaveBeenCalledOnce();
  });
  it.each(["runtime", "contracts", "permissions", "simulation"])(
    "marks %s failure as safe to retry and logs no sensitive input",
    async (stage) => {
      const f = fixture();
      const failure = new Error(
        "secret signature calldata https://private-rpc/key"
      );
      if (stage === "runtime") f.get.mockRejectedValueOnce(failure);
      if (stage === "contracts") f.readContract.mockRejectedValueOnce(failure);
      if (stage === "permissions") {
        const read = f.readContract.getMockImplementation()!;
        f.readContract.mockImplementation(async (args) => {
          if (args.functionName === "hasRole") throw failure;
          return read(args);
        });
      }
      if (stage === "simulation") f.call.mockRejectedValueOnce(failure);
      const response = await f.request();
      expect(response.status).toBe(503);
      expect(response.headers.get("Retry-After")).toBe("15");
      expect((await response.json()).code).toBe("gift_preflight_unavailable");
      expect(f.send).not.toHaveBeenCalled();
      expect(f.log).toHaveBeenCalledExactlyOnceWith(
        JSON.stringify({
          event: "gift_relay_unavailable",
          stage,
          code: "dependency_unavailable"
        })
      );
    }
  );
  it("does not mark contract rejection or expired authorization as retryable", async () => {
    const f = fixture();
    f.call.mockRejectedValueOnce(
      new ExecutionRevertedError({ message: "private calldata" })
    );
    const response = await f.request();
    expect(response.status).toBe(409);
    expect(response.headers.get("Retry-After")).toBeNull();
    expect((await response.json()).code).toBeUndefined();
    expect((await f.request({ ...body, deadline: "1" })).status).toBe(400);
    expect(f.send).not.toHaveBeenCalled();
  });
  it("never advertises safe retry after entering the transaction sender", async () => {
    const f = fixture();
    f.send.mockRejectedValueOnce(new Error("broadcast response lost"));
    const response = await f.request();
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe("gift_submission_unknown");
    expect(response.headers.get("Retry-After")).toBeNull();
    expect(f.send).toHaveBeenCalledOnce();
  });
});
