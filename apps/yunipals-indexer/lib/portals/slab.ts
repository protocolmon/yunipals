import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { renderAsync } from "@resvg/resvg-js";
import {
  renderPortalSlab,
  renderPortalArtworkCutout,
  portalArtworkCutoutRecipe,
  renderPortalMatchArtwork,
  portalMatchBorderRecipe,
  portalMatchCaseRecipe,
  renderNamedPortalArtwork
} from "@protopals/yunipals-market-core/portalSlab";
import { portalAssetHash, type PortalAssets } from "./assets.js";
import type { PortalCompletion } from "./chain.js";

const fontFiles = ["DejaVuSans.ttf", "DejaVuSans-Bold.ttf"].map((name) =>
  fileURLToPath(new URL(`./fonts/${name}`, import.meta.url))
);
export const portalSlabRenderer = "portal-slab-layout-v3/resvg-js-2.6.2";
export async function publishPortalSlab(
  assets: PortalAssets,
  input: {
    chainId: number;
    grading: string;
    requestId: string;
    tokenId: string;
    kindId: string;
    version: string;
    spell: string;
    cardName?: string;
    portalMatch?: boolean;
    naming?: { cardName: string; usage: unknown; model: string };
    result: PortalCompletion;
  }
) {
  const renderer = input.portalMatch
    ? `${portalSlabRenderer}/fused-edge-v2/match-label-v3/prismatic-case-v1`
    : portalSlabRenderer;
  const image = await assets.input(
    input.result.artwork.uri,
    input.result.artwork.hash
  );
  const bytes = Buffer.from(image);
  if (
    bytes.length < 24 ||
    !bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    bytes.readUInt32BE(16) > 4096 ||
    bytes.readUInt32BE(20) > 4096
  )
    throw new Error("Invalid slab source artwork.");
  const renderOptions = {
    fitTo: { mode: "original" as const },
    font: {
      fontFiles,
      loadSystemFonts: false,
      defaultFontFamily: "DejaVu Sans",
      sansSerifFamily: "DejaVu Sans"
    },
    languages: ["en"],
    logLevel: "off" as const
  };
  let displayBytes = bytes;
  let namedArtwork: { hash: `0x${string}`; uri: string } | undefined;
  if (input.cardName) {
    const named = await renderAsync(
      renderNamedPortalArtwork(
        `data:image/png;base64,${bytes.toString("base64")}`,
        input.cardName
      ),
      renderOptions
    );
    displayBytes = Buffer.from(named.asPng());
    namedArtwork = await assets.put(displayBytes, "png");
  }
  const cutout = renderPortalArtworkCutout(
    `data:image/png;base64,${displayBytes.toString("base64")}`,
    input.result.artwork.hash
  );
  if (cutout) {
    displayBytes = Buffer.from(
      (await renderAsync(cutout, renderOptions)).asPng()
    );
    namedArtwork = await assets.put(displayBytes, "png");
  }
  if (input.portalMatch) {
    const fused = await renderAsync(
      renderPortalMatchArtwork(
        `data:image/png;base64,${displayBytes.toString("base64")}`,
        input.result.artwork.hash
      ),
      renderOptions
    );
    displayBytes = Buffer.from(fused.asPng());
    namedArtwork = await assets.put(displayBytes, "png");
  }
  const [creativity, harmony, craft, impact] = input.result.scores;
  const svg = renderPortalSlab({
    portalMatch: input.portalMatch ?? false,
    kindId: input.kindId,
    tokenId: input.tokenId,
    version: input.version,
    title: input.cardName ?? `Card #${input.tokenId}`,
    imageURI: `data:image/png;base64,${displayBytes.toString("base64")}`,
    scores: { creativity, harmony, craft, impact }
  });
  const png = await renderAsync(svg, renderOptions);
  if (png.width !== 720 || png.height !== 1360)
    throw new Error("Unexpected slab dimensions.");
  const display = await assets.put(png.asPng(), "png");
  const manifest = await assets.putJson({
    schema: "yunipals-portal-slab-v2",
    cardName: input.cardName ?? null,
    namedArtwork: namedArtwork ?? null,
    naming: input.naming ?? null,
    caseRecipe: input.portalMatch ? portalMatchCaseRecipe : null,
    cutoutRecipe: cutout ? portalArtworkCutoutRecipe : null,
    borderRecipe: input.portalMatch ? portalMatchBorderRecipe : null,
    renderer,
    fonts: await Promise.all(
      fontFiles.map(async (path) => portalAssetHash(await readFile(path)))
    ),
    svgHash: portalAssetHash(Buffer.from(svg)),
    chainId: input.chainId,
    grading: input.grading.toLowerCase(),
    requestId: input.requestId,
    tokenId: input.tokenId,
    kindId: input.kindId,
    version: input.version,
    rawArtworkHash: input.result.artwork.hash,
    reportHash: input.result.reportHash,
    scores: { creativity, harmony, craft, impact },
    display
  });
  return {
    ...display,
    ...(input.cardName ? { cardName: input.cardName } : {}),
    ...(namedArtwork ? { namedArtwork } : {}),
    portalMatch: input.portalMatch ?? false,
    borderRecipe: input.portalMatch ? portalMatchBorderRecipe : null,
    manifest,
    renderer,
    rawArtworkHash: input.result.artwork.hash,
    version: input.version
  };
}
export type PortalPublishedSlab = Awaited<ReturnType<typeof publishPortalSlab>>;
