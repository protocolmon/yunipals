import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { Resvg } from "@resvg/resvg-js";
import {
  renderPortalArtworkCutout,
  renderPortalMatchArtwork,
  renderPortalSlab
} from "@protopals/yunipals-market-core/portalSlab";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PortalAssets, portalAssetHash } from "../lib/portals/assets.js";
import { publishPortalSlab, portalSlabRenderer } from "../lib/portals/slab.js";
import type { PortalCompletion } from "../lib/portals/chain.js";

let directory: string;
let assets: PortalAssets;
let image: Buffer;
beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "portal-slab-test-"));
  assets = new PortalAssets(directory, "https://portal.example.test", [
    "portal.example.test"
  ]);
  image = await readFile(
    new URL(
      "../../../docs/boosters/artwork-runtime/assets/7cc78b1050c1c9cadf78b74057c4f059499c123c7217e14ca9efc6c18550d08a.png",
      import.meta.url
    )
  );
});
afterAll(() => rm(directory, { recursive: true, force: true }));

describe("confirmed graded slab artifacts", () => {
  it("produces stable PNG and manifest hashes, preserves raw AI input and binds all scores", async () => {
    const artwork = await assets.put(image, "png");
    const result = {
      artwork,
      scores: [91, 87, 90, 95],
      reportHash: `0x${"a".repeat(64)}`
    } as unknown as PortalCompletion;
    const input = {
      chainId: 8453,
      grading: `0x${"1".repeat(40)}`,
      requestId: "3",
      tokenId: "81",
      kindId: "1",
      version: "2",
      cardName: "Prismatic Dreamweaver",
      spell:
        "Create a crown of stained-glass stars <script>not markup</script>",
      result
    };
    const first = await publishPortalSlab(assets, input);
    const again = await publishPortalSlab(assets, input);
    expect(again).toEqual(first);
    expect(first.cardName).toBe(input.cardName);
    expect(first.namedArtwork?.hash).not.toBe(artwork.hash);
    expect(first.hash).not.toBe(artwork.hash);
    expect(first.rawArtworkHash).toBe(artwork.hash);
    expect(first.renderer).toBe(portalSlabRenderer);
    const bytes = await assets.read(first.hash.slice(2), "png");
    expect(bytes.readUInt32BE(16)).toBe(720);
    expect(bytes.readUInt32BE(20)).toBe(1360);
    const manifest = JSON.parse(
      (await assets.read(first.manifest.hash.slice(2), "json")).toString()
    );
    expect(manifest).toMatchObject({
      chainId: 8453,
      tokenId: "81",
      requestId: "3",
      kindId: "1",
      version: "2",
      cardName: input.cardName,
      namedArtwork: first.namedArtwork,
      rawArtworkHash: artwork.hash,
      scores: { creativity: 91, harmony: 87, craft: 90, impact: 95 }
    });
    expect(manifest.fonts).toHaveLength(2);
    expect(await assets.input(artwork.uri, artwork.hash)).toEqual(image);
    const changed = await publishPortalSlab(assets, {
      ...input,
      result: { ...result, scores: [90, 87, 90, 95] }
    });
    expect(changed.hash).not.toBe(first.hash);
    expect(changed.manifest.hash).not.toBe(first.manifest.hash);
  }, 20000);
  it("recovers an interrupted display write without changing original artwork bytes", async () => {
    const artwork = await assets.put(image, "png");
    const input = {
      chainId: 8453,
      grading: `0x${"1".repeat(40)}`,
      requestId: "4",
      tokenId: "82",
      kindId: "1",
      version: "1",
      spell: "A glass star crown",
      result: {
        artwork,
        scores: [80, 80, 80, 80],
        reportHash: `0x${"b".repeat(64)}`
      } as unknown as PortalCompletion
    };
    const slab = await publishPortalSlab(assets, input);
    await rm(join(directory, `${slab.hash.slice(2)}.png`));
    const recovered = await publishPortalSlab(assets, input);
    expect(recovered).toEqual(slab);
    expect(
      portalAssetHash(await assets.read(artwork.hash.slice(2), "png"))
    ).toBe(artwork.hash);
  });
  it("supports explicit API group read while keeping private-mode artifacts private", async () => {
    const privateArtifact = await assets.putJson({ private: true });
    const shared = new PortalAssets(
      directory,
      "https://portal.example.test",
      [],
      undefined,
      true
    );
    const sharedArtifact = await shared.putJson({ shared: true });
    expect(
      (await stat(join(directory, `${privateArtifact.hash.slice(2)}.json`)))
        .mode & 0o777
    ).toBe(0o600);
    expect(
      (await stat(join(directory, `${sharedArtifact.hash.slice(2)}.json`)))
        .mode & 0o777
    ).toBe(0o640);
  });
});

describe("standings thumbnails", () => {
  it("persists a small transparent WebP that survives a new asset reader", async () => {
    const png = await sharp({
      create: {
        width: 720,
        height: 1360,
        channels: 4,
        background: { r: 100, g: 40, b: 200, alpha: 0.5 }
      }
    })
      .png()
      .toBuffer();
    const source = await assets.put(png, "png");
    const preview = await assets.putThumbnail(source.hash.slice(2));
    expect(preview.uri).toMatch(/\.webp$/);
    const fresh = new PortalAssets(
      directory,
      "https://portal.example.test",
      []
    );
    const bytes = await fresh.readPublished(preview.hash.slice(2), "webp");
    const metadata = await sharp(bytes).metadata();
    expect(metadata).toMatchObject({
      format: "webp",
      width: 240,
      height: 453,
      hasAlpha: true
    });
    expect(bytes.length).toBeLessThan(png.length);
    expect(portalAssetHash(bytes)).toBe(preview.hash);
    expect(await assets.read(source.hash.slice(2), "png")).toEqual(png);
  });
  it("shrinks the download, preserves aspect ratio and original bytes, and shares concurrent renders", async () => {
    const source = await assets.put(image, "png");
    const hash = source.hash.slice(2);
    const first = assets.thumbnail(hash);
    expect(assets.thumbnail(hash)).toBe(first);
    const bytes = await first;
    expect(bytes.readUInt32BE(16)).toBe(240);
    expect(bytes.readUInt32BE(20)).toBeCloseTo(
      (240 * image.readUInt32BE(20)) / image.readUInt32BE(16),
      0
    );
    expect(bytes.length).toBeLessThan(image.length / 4);
    expect((await assets.read(hash, "png")).equals(image)).toBe(true);
    expect(assets.thumbnailUri(hash)).toBe(
      `${source.uri.slice(0, -4)}.thumb-v1.png`
    );
  });
  it("rejects corrupt sources and retries after a failed render", async () => {
    const original = Buffer.from(image);
    // Use a distinct valid PNG so the successful thumbnail above is not cached.
    const other = Buffer.concat([original, Buffer.from("trailing metadata")]);
    const source = await assets.put(other, "png");
    const hash = source.hash.slice(2);
    const path = join(directory, `${hash}.png`);
    await writeFile(path, original);
    await expect(assets.thumbnail(hash)).rejects.toThrow("hash mismatch");
    await writeFile(path, other);
    expect((await assets.thumbnail(hash)).readUInt32BE(16)).toBe(240);
    expect(() => assets.thumbnail("../invalid")).toThrow(
      "Invalid portal asset hash"
    );
  });
});

describe("slab artwork silhouette and match label", () => {
  const rawHash =
    "0xf5be7229195e6afaf80e2518d9b958c0cffe5325a0b3f499ba213d395b931beb";
  const raster = (svg: string) => new Resvg(svg).render();
  const uri = (png: Uint8Array) =>
    `data:image/png;base64,${Buffer.from(png).toString("base64")}`;
  const pixel = (rendered: ReturnType<typeof raster>, x: number, y: number) => [
    ...rendered.pixels.slice(
      (y * rendered.width + x) * 4,
      (y * rendered.width + x) * 4 + 4
    )
  ];

  it("cuts out the reviewed inner card before fusing foil and leaves the illustration unchanged", () => {
    const source = raster(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536"><rect width="1024" height="1536" fill="#261330"/></svg>'
    );
    const cutout = raster(
      renderPortalArtworkCutout(uri(source.asPng()), rawHash)!
    );
    const fused = raster(
      renderPortalMatchArtwork(uri(cutout.asPng()), rawHash)
    );
    for (const [x, y] of [
      [0, 0],
      [512, 10],
      [10, 768],
      [30, 40],
      [1010, 1500]
    ]) {
      expect(pixel(cutout, x, y)[3]).toBe(0);
      expect(pixel(fused, x, y)[3]).toBe(0);
    }
    expect(pixel(fused, 512, 700)).toEqual(pixel(source, 512, 700));
    expect(pixel(fused, 512, 48)).not.toEqual(pixel(cutout, 512, 48));
    expect(
      renderPortalArtworkCutout(uri(source.asPng()), `0x${"a".repeat(64)}`)
    ).toBeNull();
  });

  it("does not paint outside native alpha on unreviewed artwork", () => {
    const source = raster(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536"><rect x="90" y="100" width="840" height="1300" rx="60" fill="black"/></svg>'
    );
    const fused = raster(renderPortalMatchArtwork(uri(source.asPng())));
    expect(pixel(fused, 18, 768)[3]).toBe(0);
    expect(pixel(fused, 512, 700)).toEqual([0, 0, 0, 255]);
  });

  it("reserves the dark foil label for matches without changing scores or outer alpha", () => {
    const source = raster(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536"><rect width="1024" height="1536" fill="white"/></svg>'
    );
    const input = {
      kindId: "1",
      imageURI: uri(source.asPng()),
      title: "Emberglass Dreamweaver",
      scores: { creativity: 91, harmony: 92, craft: 94, impact: 92 }
    };
    const plainSvg = renderPortalSlab(input);
    const matchSvg = renderPortalSlab({ ...input, portalMatch: true });
    expect(plainSvg).not.toContain("✦ PORTAL MATCH ✦");
    expect(matchSvg).toContain("✦ PORTAL MATCH ✦");
    for (const svg of [plainSvg, matchSvg])
      expect(svg).toContain(">92.3</text>");
    const plain = raster(plainSvg),
      matched = raster(matchSvg);
    expect(pixel(plain, 70, 200)[0]).toBeGreaterThan(220);
    expect(pixel(matched, 70, 200)[0]).toBeLessThan(110);
    expect(pixel(matched, 0, 0)[3]).toBe(0);
    // The case differs independently of the label; the card itself is identical.
    expect(pixel(plain, 29, 650)[0]).toBeGreaterThan(180);
    expect(pixel(matched, 29, 650)[0]).toBeLessThan(140);
    expect(pixel(matched, 360, 800)).toEqual(pixel(plain, 360, 800));
    expect(matchSvg).toContain(
      'data-slab-case="portal-match/prismatic-case-v1"'
    );
    expect(plainSvg).toContain('data-slab-case="standard"');
  });
});
