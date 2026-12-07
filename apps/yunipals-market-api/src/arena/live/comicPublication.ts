import { createHash } from "node:crypto";
import { parseArenaComic } from "@protopals/yunipals-market-core/arenaComic";
import type { MediaPublicationManifest } from "./mediaPublication";
import { boundedBody } from "./mediaApi";

/** Do not mint an NFT whose immutable public files cannot be retrieved and verified. */
export async function verifyPublicComic(
  manifest: MediaPublicationManifest,
  publicBase: string,
  fetcher: typeof fetch = fetch
) {
  const url = new URL(publicBase);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error("Invalid public comic API URL.");
  const artifact = (name: string) =>
    `${url.href.replace(/\/$/, "")}/tournaments/${manifest.tournamentId}/artifacts/${name}?incarnation=${manifest.incarnation}`;
  const documents = new Map<string, Buffer>();
  for (const name of [
    "metadata.json",
    "comic.json",
    "comic.pdf",
    "COVER.png",
    "SF1.png",
    "SF2.png",
    "FINAL.png",
    "COVER.webp"
  ]) {
    const proof = manifest.files[name];
    if (!proof || proof.bytes > 32 * 1024 * 1024)
      throw new Error("Comic publication exceeds its delivery limit.");
    const response = await fetcher(artifact(name), {
      redirect: "error",
      signal: AbortSignal.timeout(20000)
    });
    const bytes = await boundedBody(response, proof.bytes + 1);
    if (
      bytes.length !== proof.bytes ||
      createHash("sha256").update(bytes).digest("hex") !== proof.sha256
    )
      throw new Error("Public comic differs from its immutable publication.");
    if (name.endsWith(".json")) documents.set(name, bytes);
  }
  const comic = parseArenaComic(
    JSON.parse(documents.get("comic.json")!.toString("utf8"))
  );
  const metadata = JSON.parse(documents.get("metadata.json")!.toString("utf8"));
  if (
    comic.pages.some((page) => page.image !== artifact(`${page.id}.png`)) ||
    comic.pdf !== artifact("comic.pdf") ||
    metadata.image !== artifact("COVER.png") ||
    metadata.properties?.manifest !== artifact("comic.json")
  )
    throw new Error("Comic metadata points outside its verified publication.");
  return artifact("metadata.json");
}
