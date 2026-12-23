import { PGlite } from "@electric-sql/pglite";
import { Hono } from "hono";
import sharp from "sharp";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vitest";
import { PortalLedgerStore } from "../lib/portals/ledger-store.js";
import { PortalStore } from "../lib/portals/store.js";
import { registerPortalRoutes } from "../lib/portals/routes.js";
import {
  backfillPublishedCardArtwork,
  publishedCard
} from "../lib/portals/published-card.js";
import { giftLedgerSchema } from "../lib/portals/gift-ledger.js";
import type { PortalChain } from "../lib/portals/chain.js";
import type { PortalAssets } from "../lib/portals/assets.js";

const db = new PGlite();
const store = new PortalStore(db as never, "test");
const hash = `0x${"a".repeat(64)}`;
const origin = "https://portal.example.test";
const original = { uri: `${origin}/original.png`, hash };
const transformed = { uri: `${origin}/serum.png`, hash };
const publication = () => ({
  request: {
    tokenId: "14",
    submitter: `0x${"1".repeat(40)}`,
    portalId: "1",
    kindId: "1",
    roundId: "2",
    acceptedAt: "100",
    artVersion: "0",
    input: original
  },
  result: {
    artwork: { uri: `${origin}/graded.png`, hash },
    scores: [85, 90, 75, 80],
    copied: false,
    reportURI: `${origin}/report.json`,
    spellURI: `${origin}/spell.json`,
    completedAt: "200"
  },
  slab: {
    uri: `${origin}/slab.png`,
    hash,
    manifest: { uri: `${origin}/manifest.json`, hash },
    rawArtworkHash: hash,
    renderer: "test",
    version: "1"
  }
});
async function publish(
  id = 4,
  result: unknown = publication(),
  deployment = "test"
) {
  await db.query(
    `INSERT INTO portal_v1_publication
    (deployment,request_id,token_id,submitter,spell,normalized,embedding,publication_block,publication_timestamp,result,artifact_hashes)
    VALUES($1,$2,14,'owner','Glass crown','glass crown','{}',100,200,$3,ARRAY[$4])`,
    [deployment, String(id), JSON.stringify(result), hash.slice(2)]
  );
}
beforeAll(() => store.migrate());
beforeEach(async () => {
  await db.exec(
    "TRUNCATE portal_v1_publication; DROP TABLE IF EXISTS gift_v1_event, gift_v1_cursor"
  );
});
afterAll(() => db.close());

function application(enabled = true) {
  const runtime = vi.fn(async () => {
    throw new Error("RPC/indexer unavailable");
  });
  const read = vi.fn(async () =>
    Buffer.from('{"reason":"Published assessment"}')
  );
  const input = vi.fn(async () =>
    sharp({
      create: { width: 1, height: 1, channels: 4, background: "#ffffff" }
    })
      .png()
      .toBuffer()
  );
  const app = new Hono();
  registerPortalRoutes(app, {
    enabled: () => enabled,
    runtime,
    artifacts: async () => ({
      store,
      assets: { origin, read, input } as unknown as PortalAssets
    })
  });
  return { app, runtime, read, input };
}

describe("published card database reads", () => {
  it.each([true, false])(
    "serves a completed card with no runtime, file or reorg reads (admissions enabled=%s)",
    async (enabled) => {
      await publish();
      const { app, runtime, read } = application(enabled);
      const response = await app.request("/v1/portals/cards/14");
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        tokenId: "14",
        historyCount: "1",
        pending: "0",
        publicationPending: false,
        originalArtwork: original,
        nextBefore: null,
        history: [
          { id: "4", portalMatch: true, result: { scores: [85, 90, 75, 80] } }
        ],
        publication: [{ requestId: "4", spell: "Glass crown" }]
      });
      expect(runtime).not.toHaveBeenCalled();
      expect(read).not.toHaveBeenCalled();
      expect(
        (await app.request("/v1/portals/cards/14", { method: "HEAD" })).status
      ).toBe(200);
      expect(runtime).not.toHaveBeenCalled();
    }
  );

  it("serves the latest published artwork without RPC while keeping NFT metadata live", async () => {
    await publish();
    const latest = publication();
    await publish(12, {
      ...latest,
      slab: {
        ...latest.slab,
        version: "2",
        cardName: "Prismane Cursebreaker",
        uri: `${origin}/latest.png`
      }
    });
    const { app, runtime } = application();
    const response = await app.request(
      "/v1/portals/cards/14.json?view=artwork"
    );
    expect(await response.json()).toEqual({
      name: "Prismane Cursebreaker #14",
      image: `${origin}/latest.png`,
      yunipals: { version: "2", historyCount: "2" }
    });
    const published = await app.request(
      "/v1/portals/cards/14.json?view=published"
    );
    expect(await published.json()).toMatchObject({
      image: `${origin}/latest.png`,
      yunipals: { version: "2", historyCount: "2" }
    });
    const pending = await app.request(
      "/v1/portals/cards/15.json?view=published"
    );
    expect(pending.status).toBe(503);
    expect(runtime).not.toHaveBeenCalled();
    expect((await app.request("/v1/portals/cards/14.json")).status).toBe(503);
    expect(runtime).toHaveBeenCalledTimes(1);
  });

  it("skips full metadata only for existing version-zero cards", async () => {
    const owner = vi.fn(async () => "owner");
    const input = vi.fn(async () => [original, 0n]);
    const card = vi.fn(async () => {
      throw new Error("Full metadata unavailable");
    });
    const app = new Hono();
    registerPortalRoutes(app, {
      enabled: () => true,
      runtime: async () => ({
        chain: { owner, input, card } as unknown as PortalChain,
        ledger: new PortalLedgerStore(store.db, store.deployment),
        store,
        assets: { origin } as PortalAssets,
        close: async () => {}
      })
    });
    const url = "/v1/portals/cards/14.json?view=artwork";
    const preview = await app.request(url);
    expect(await preview.json()).toEqual({
      image: original.uri,
      yunipals: { version: "0", historyCount: "0" }
    });
    expect(owner).toHaveBeenCalledTimes(1);
    expect(input).toHaveBeenCalledWith(14n);
    expect(card).not.toHaveBeenCalled();

    owner.mockRejectedValueOnce(new Error("Ownership unavailable"));
    expect((await app.request(url)).status).toBe(503);
    expect(card).not.toHaveBeenCalled();

    // A changed input might be an unpublished grade. Never expose it
    // or advertise grading when the history read fails.
    input.mockResolvedValueOnce([transformed, 1n]);
    const changed = await app.request(url);
    expect(changed.status).toBe(503);
    expect(await changed.text()).not.toContain(transformed.uri);
    expect(card).toHaveBeenCalledTimes(1);
  });

  it("keeps numeric history order and pagination, including an empty oldest page", async () => {
    for (let id = 1; id <= 12; id++) await publish(id);
    const card = await publishedCard(store, origin, "14");
    expect(card?.history.map((item) => item.id)).toEqual([
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "10",
      "11",
      "12"
    ]);
    expect(card?.historyCount).toBe("12");
    expect(card?.nextBefore).toBe("2");
    const older = await publishedCard(store, origin, "14", 2n);
    expect(older?.history.map((item) => item.id)).toEqual(["1", "2"]);
    expect(older?.nextBefore).toBeNull();
    expect((await publishedCard(store, origin, "14", 0n))?.history).toEqual([]);
    expect((await publishedCard(store, origin, "14", 100n))?.history).toEqual(
      card?.history
    );
  });

  it("does not expose another deployment or unpublished work", async () => {
    await publish(4, publication(), "another-deployment");
    expect(await publishedCard(store, origin, "14")).toBeNull();
    const { app, runtime } = application();
    expect((await app.request("/v1/portals/cards/14")).status).toBe(503);
    expect(runtime).toHaveBeenCalledTimes(1);
    const artwork = await app.request("/v1/portals/cards/14.json?view=artwork");
    expect(artwork.status).toBe(503);
    expect(runtime).toHaveBeenCalledTimes(2);
  });

  it("serves published reports without RPC and does not expose guessed draft hashes", async () => {
    await publish();
    const { app, runtime, read } = application(false);
    const response = await app.request(
      `/v1/portals/assets/${hash.slice(2)}.json`
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ reason: "Published assessment" });
    expect(runtime).not.toHaveBeenCalled();
    read.mockClear();
    expect(
      (await app.request(`/v1/portals/assets/${"b".repeat(64)}.json`)).status
    ).toBe(503);
    expect(read).not.toHaveBeenCalled();
  });

  it("uses indexed promo provenance scoped to the deployment", async () => {
    await publish();
    await db.exec(giftLedgerSchema);
    for (const [scope, gift] of [
      ["other:gifts-v1", "99"],
      ["test:gifts-v1", "7"]
    ]) {
      await db.query(
        `INSERT INTO gift_v1_event(scope,block,block_hash,transaction_hash,log_index,source,name,gift_id,token_id,args)
        VALUES($1,20,'hash','tx',0,'registry','PromoGranted',$2,14,$3)`,
        [scope, gift, JSON.stringify({ giftId: gift, openedAt: "150" })]
      );
    }
    const card = await publishedCard(store, origin, "14");
    expect(card?.promo).toEqual({ giftId: "7", openedAt: "150" });
    expect(card?.promoImage).toBe(`${origin}/v1/portals/gifts/promo/14.png`);
    const { app, runtime, input } = application(false);
    const artwork = await app.request("/v1/portals/cards/14.json?view=artwork");
    expect(await artwork.json()).toMatchObject({ image: card?.promoImage });
    const response = await app.request("/v1/portals/gifts/promo/14.png");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(100);
    expect(input).toHaveBeenCalledWith(`${origin}/slab.png`, hash);
    expect(runtime).not.toHaveBeenCalled();
  });

  it("rejects malformed cursors before constructing a live runtime", async () => {
    const { app, runtime } = application();
    for (const cursor of ["-1", "junk", (2n ** 256n).toString()]) {
      expect(
        (await app.request(`/v1/portals/cards/14?before=${cursor}`)).status
      ).toBe(400);
    }
    expect(runtime).not.toHaveBeenCalled();
  });

  it("backfills original artwork once for older serum cards without substituting their input", async () => {
    const row = publication();
    row.request.artVersion = "2";
    row.request.input = transformed;
    await publish(4, row);
    expect(await publishedCard(store, origin, "14")).toBeNull();
    const readContract = vi.fn(
      async ({ functionName }: { functionName: string }) =>
        functionName === "provenance" ? [1n, 14n, 3] : original
    );
    const chain = {
      evolutionState: vi.fn(async () => null),
      deployment: { cards: "cards", grading: "grading" },
      client: { readContract }
    } as unknown as PortalChain;
    expect(await backfillPublishedCardArtwork({ chain, store })).toEqual({
      updated: 1
    });
    expect((await publishedCard(store, origin, "14"))?.originalArtwork).toEqual(
      original
    );
    expect(readContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: "baseArt", blockNumber: 100n })
    );
    readContract.mockClear();
    expect(await backfillPublishedCardArtwork({ chain, store })).toEqual({
      updated: 0
    });
    expect(readContract).not.toHaveBeenCalled();
  });

  it("preserves fusion input as the original artwork during backfill", async () => {
    const row = publication();
    row.request.artVersion = "2";
    row.request.input = transformed;
    await publish(4, row);
    const chain = {
      evolutionState: vi.fn(async () => ({ history: { level: 2 } }))
    } as unknown as PortalChain;
    expect(await backfillPublishedCardArtwork({ store, chain })).toEqual({
      updated: 1
    });
    expect((await publishedCard(store, origin, "14"))?.originalArtwork).toEqual(
      transformed
    );
  });

  it("backfills version-zero records without RPC", async () => {
    await publish();
    expect(
      await backfillPublishedCardArtwork({ store, chain: {} as PortalChain })
    ).toEqual({ updated: 1 });
    expect((await publishedCard(store, origin, "14"))?.originalArtwork).toEqual(
      original
    );
  });
});
