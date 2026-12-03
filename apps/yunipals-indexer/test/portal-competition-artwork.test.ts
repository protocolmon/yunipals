import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { competitionArtwork } from "../lib/portals/publication.js";
import { registerPortalRoutes } from "../lib/portals/routes.js";
import type { PortalRuntime } from "../lib/portals/runtime.js";

const hash = (letter: string) => `0x${letter.repeat(64)}`;
const cursor = { block: "100", hash: hash("a"), generation: "1" };
const asset = { hash: hash("b"), uri: "https://art.example.test/card.png" };
const named = { hash: hash("c"), uri: "https://art.example.test/named.png" };
function fixture() {
  const result = {
    artwork: asset,
    reportHash: hash("d"),
    requestBinding: hash("e"),
    scores: [90, 91, 92, 93]
  };
  const publication = {
    slab: {
      ...asset,
      cardName: "Glass Dreamweaver",
      namedArtwork: named,
      manifest: asset,
      renderer: "test",
      rawArtworkHash: asset.hash,
      version: "1"
    },
    result
  };
  const storeQuery = vi.fn().mockResolvedValue({
    rows: [{ request: "2", token: "509", result: publication }]
  });
  const ledgerQuery = vi.fn().mockResolvedValue({
    rows: [
      {
        version: "1",
        artwork: asset.hash,
        report: result.reportHash,
        scores: result.scores
      }
    ]
  });
  const onchain = vi.fn().mockResolvedValue({ ...result, completedAt: 1n });
  const getBlock = vi.fn().mockResolvedValue({ hash: cursor.hash });
  const thumbnail = vi.fn().mockResolvedValue(Buffer.from("thumbnail"));
  const runtime = {
    store: {
      deployment: "fixture",
      db: { query: storeQuery },
      isPublishedArtifact: vi.fn().mockResolvedValue(true)
    },
    ledger: {
      deployment: "fixture",
      db: { query: ledgerQuery },
      cursor: vi.fn().mockResolvedValue(cursor),
      snapshot: (next: () => Promise<unknown>) => next()
    },
    chain: { result: onchain, client: { getBlock } },
    assets: {
      thumbnail,
      readPublished: vi.fn().mockResolvedValue(Buffer.from("image")),
      thumbnailUri: (value: string) =>
        `https://art.example.test/${value}.thumb-v1.png`
    }
  } as unknown as PortalRuntime;
  return {
    runtime,
    storeQuery,
    ledgerQuery,
    onchain,
    getBlock,
    thumbnail,
    publication
  };
}

describe("competition artwork publication", () => {
  it("returns the graded slab even when unslabbed named artwork exists", async () => {
    const { runtime, storeQuery, onchain } = fixture();
    const summaries = await competitionArtwork(
      runtime,
      ["2", "2", "3"],
      cursor
    );
    expect(storeQuery.mock.calls[0][1]).toEqual(["fixture", ["2", "3"]]);
    expect([...summaries]).toEqual([
      [
        "2",
        {
          tokenId: "509",
          name: "Glass Dreamweaver",
          image: asset.uri,
          thumbnail: `https://art.example.test/${asset.hash.slice(2)}.thumb-v1.png`
        }
      ]
    ]);
    expect(onchain).toHaveBeenCalledWith(2n, 100n);
  });
  it("requires rebuilt match artwork for historical matching admissions", async () => {
    const { runtime, publication } = fixture();
    runtime.chain.matched = vi.fn().mockResolvedValue(true);
    expect((await competitionArtwork(runtime, ["2"], cursor)).size).toBe(0);
    Object.assign(publication.slab, {
      portalMatch: true,
      borderRecipe: "portal-match/fused-edge-v1"
    });
    expect((await competitionArtwork(runtime, ["2"], cursor)).size).toBe(1);
    expect(runtime.chain.matched).toHaveBeenCalledWith(2n, 100n);
    runtime.chain.matched = vi.fn().mockResolvedValue(false);
    expect((await competitionArtwork(runtime, ["2"], cursor)).size).toBe(0);
  });
  it("does not expose mismatched results or reorganized publications", async () => {
    const { runtime, onchain, getBlock } = fixture();
    onchain.mockResolvedValueOnce({ completedAt: 0n });
    expect((await competitionArtwork(runtime, ["2"], cursor)).size).toBe(0);
    getBlock.mockResolvedValue({ hash: hash("f") });
    expect((await competitionArtwork(runtime, ["2"], cursor)).size).toBe(0);
  });
  it("uses the slab for legacy publications without named artwork", async () => {
    const { runtime, publication } = fixture();
    delete (publication.slab as { namedArtwork?: unknown }).namedArtwork;
    expect(
      (await competitionArtwork(runtime, ["2"], cursor)).get("2")?.image
    ).toBe(asset.uri);
  });
  it("prefers a published WebP preview without changing the full slab", async () => {
    const { runtime, publication } = fixture();
    const thumbnail = {
      hash: hash("f"),
      uri: "https://art.example.test/preview.webp"
    };
    Object.assign(publication.slab, { thumbnail });
    const summary = (await competitionArtwork(runtime, ["2"], cursor)).get("2");
    expect(summary).toMatchObject({
      image: asset.uri,
      thumbnail: thumbnail.uri
    });
  });
  it("serves published images during RPC/indexer outages, even with admissions disabled", async () => {
    const { runtime, thumbnail, onchain, getBlock } = fixture();
    const snapshot = vi.fn().mockRejectedValue(new Error("Indexer offline"));
    runtime.ledger.snapshot = snapshot;
    onchain.mockRejectedValue(new Error("RPC offline"));
    getBlock.mockRejectedValue(new Error("RPC offline"));
    const app = new Hono();
    registerPortalRoutes(app, {
      runtime: async () => runtime,
      enabled: () => false
    });
    for (const [extension, type] of [
      ["thumb-v1.png", "image/png"],
      ["png", "image/png"],
      ["webp", "image/webp"]
    ]) {
      const path = `/v1/portals/assets/${named.hash.slice(2)}.${extension}`;
      for (let i = 0; i < 2; i++) {
        const response = await app.request(path);
        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toBe(type);
        expect(response.headers.get("cache-control")).toBe(
          "public, max-age=31536000, immutable"
        );
      }
    }
    expect(thumbnail).toHaveBeenCalledTimes(2);
    expect(snapshot).not.toHaveBeenCalled();
    expect(onchain).not.toHaveBeenCalled();
    expect(getBlock).not.toHaveBeenCalled();
  });
  it("keeps drafts and missing files private and never caches failures", async () => {
    const { runtime, thumbnail } = fixture();
    const published = vi.mocked(runtime.store.isPublishedArtifact);
    const read = vi.mocked(runtime.assets.readPublished);
    const app = new Hono();
    registerPortalRoutes(app, {
      runtime: async () => runtime,
      enabled: () => true
    });
    published.mockResolvedValue(false);
    const path = `/v1/portals/assets/${named.hash.slice(2)}.webp`;
    let response = await app.request(path);
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(read).not.toHaveBeenCalled();
    expect(thumbnail).not.toHaveBeenCalled();
    published.mockResolvedValue(true);
    read.mockRejectedValue(
      Object.assign(new Error("missing"), { code: "ENOENT" })
    );
    response = await app.request(path);
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(
      (await app.request(path.replace(".webp", ".thumb-v2.png"))).status
    ).toBe(404);
  });
});
