import { renderAsync } from "@resvg/resvg-js";
import { renderPromoArtwork } from "@protopals/yunipals-market-core/portalSlab";
import type { Hex } from "viem";
import type { PortalAssets } from "./assets.js";

export async function promoArtworkResponse(
  assets: PortalAssets,
  asset: { uri: string; hash: string },
  graded: boolean
) {
  const source = await assets.input(asset.uri, asset.hash as Hex);
  const png = await renderAsync(
    renderPromoArtwork(
      `data:image/png;base64,${Buffer.from(source).toString("base64")}`,
      graded
    ),
    {
      font: {
        loadSystemFonts: false,
        fontFiles: [
          new URL("./fonts/DejaVuSans-Bold.ttf", import.meta.url).pathname
        ]
      }
    }
  );
  return new Response(new Uint8Array(png.asPng()), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public,max-age=60"
    }
  });
}
