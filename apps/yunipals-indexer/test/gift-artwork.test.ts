import { Hono } from "hono";
import { renderAsync } from "@resvg/resvg-js";
import { describe, expect, it, vi } from "vitest";
import { zeroHash } from "viem";
import { registerPortalRoutes } from "../lib/portals/routes.js";
import type { PortalRuntime } from "../lib/portals/runtime.js";

const address = (n: number) => `0x${n.toString(16).padStart(40, "0")}`;
function fixture({ promo = true, graded = false } = {}) {
  const readContract = vi.fn(
    async ({ functionName }: { functionName: string }) => {
      if (functionName === "provenance") return [promo ? 1n : 0n, 1000n];
      if (functionName === "creationPaused") return false;
      const bindings: Record<string, string> = {
        promoRegistry: address(4),
        issuer: address(5),
        cards: address(1),
        usdc: address(2),
        grading: address(3),
        promo: address(4),
        linkEscrow: address(6),
        gifts: address(5)
      };
      return bindings[functionName];
    }
  );
  const owner = vi.fn(async () => address(9));
  const input = vi.fn(async () => [
    { uri: "https://example.test/card.png", hash: zeroHash }
  ]);
  const source = vi.fn(async () => {
    const image = await renderAsync(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="15"><rect width="10" height="15" fill="#8000ff"/></svg>'
    );
    return image.asPng();
  });
  // These cases exercise ungraded/pending fallback after the archive lookup
  // finds no published card. Completed archive reads are covered separately.
  const query = vi.fn(async () => ({
    rows: [{ total: "0", first: null, page: [] }]
  }));
  const runtime = {
    chain: {
      deployment: { cards: address(1), usdc: address(2), grading: address(3) },
      client: { readContract },
      owner,
      card: async (tokenId: bigint) => ({
        tokenId,
        history: [],
        historyCount: graded ? 1n : 0n
      }),
      input
    },
    ledger: {
      snapshot: (next: () => Promise<void>) => next(),
      cursor: async () => null
    },
    store: { deployment: "test", db: { query } },
    assets: { origin: "https://example.test", input: source }
  } as unknown as PortalRuntime;
  const app = new Hono();
  registerPortalRoutes(app, {
    enabled: () => true,
    runtime: async () => runtime
  });
  const request = (filename = "506.png") =>
    app.request(`/v1/portals/gifts/promo/${filename}`);
  return { request, readContract, owner, input, source, query };
}

describe("gift PROMO artwork HTTP endpoint", () => {
  it("serves a real PNG at the filename emitted by card metadata", async () => {
    const f = fixture();
    const response = await f.request();
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/png");
    const png = Buffer.from(await response.arrayBuffer());
    expect(png.subarray(0, 8)).toEqual(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    );
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1024, 1536]);
    expect(f.owner).toHaveBeenCalledWith(506n);
    expect(f.input).toHaveBeenCalledWith(506n);
    expect(f.source).toHaveBeenCalledWith(
      "https://example.test/card.png",
      zeroHash
    );
  });
  it.each(["506.jpg", "506", "abc.png", `${2n ** 256n}.png`])(
    "rejects malformed or out-of-range artwork filename %s",
    async (filename) => {
      const f = fixture();
      expect((await f.request(filename)).status).toBe(400);
      expect(f.query).not.toHaveBeenCalled();
      expect(f.readContract).not.toHaveBeenCalled();
      expect(f.source).not.toHaveBeenCalled();
    }
  );
  it("does not render a PROMO label for an ordinary card", async () => {
    const f = fixture({ promo: false });
    expect((await f.request()).status).toBe(404);
    expect(f.source).not.toHaveBeenCalled();
  });
  it("does not replace a completed grade with ungraded artwork while publication is pending", async () => {
    const f = fixture({ graded: true });
    const response = await f.request();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: "The grade is being published."
    });
    expect(f.query).toHaveBeenCalledOnce();
    expect(f.owner).toHaveBeenCalledWith(506n);
    expect(f.input).not.toHaveBeenCalled();
    expect(f.source).not.toHaveBeenCalled();
  });
});
