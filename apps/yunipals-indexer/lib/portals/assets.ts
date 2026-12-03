import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, open, link, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import sharp from "sharp";
import { renderAsync } from "@resvg/resvg-js";
import { stablePortalJson } from "@protopals/yunipals-market-core/portals";
import type { Hex } from "viem";

export function portalAssetHash(bytes: Uint8Array): Hex {
  return `0x${createHash("sha256").update(bytes).digest("hex")}`;
}

export class PortalAssets {
  private readonly thumbnails = new Map<string, Promise<Buffer>>();
  readonly directory: string;
  readonly origin: string;
  constructor(
    directory: string,
    origin: string,
    readonly allowedHosts: readonly string[],
    readonly ipfsGateway?: string,
    readonly sharedRead = false,
    readonly routePrefix = "/v1/portals/assets"
  ) {
    this.directory = resolve(directory);
    const url = new URL(origin);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw new Error("Portal public origin must use HTTPS.");
    this.origin = url.href.replace(/\/$/, "");
  }

  async put(bytes: Uint8Array, extension: "png" | "json" | "webp") {
    const hash = portalAssetHash(bytes);
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const path = join(this.directory, `${hash.slice(2)}.${extension}`);
    const temporary = join(this.directory, `.${randomUUID()}.pending`);
    try {
      const file = await open(temporary, "wx", this.sharedRead ? 0o640 : 0o600);
      try {
        if (this.sharedRead) await file.chmod(0o640);
        await file.writeFile(bytes);
        await file.sync();
      } finally {
        await file.close();
      }
      try {
        await link(temporary, path);
      } catch (error) {
        if (
          !(error instanceof Error) ||
          !("code" in error) ||
          error.code !== "EEXIST"
        )
          throw error;
        if (portalAssetHash(await readFile(path)) !== hash)
          throw new Error("Portal artifact storage is corrupt.");
      }
      const directory = await open(this.directory, "r");
      try {
        await directory.sync();
      } finally {
        await directory.close();
      }
    } finally {
      await rm(temporary, { force: true });
    }
    return {
      hash,
      uri: `${this.origin}${this.routePrefix}/${hash.slice(2)}.${extension}`
    };
  }

  async putJson(value: unknown) {
    return this.put(Buffer.from(stablePortalJson(value)), "json");
  }

  async read(hash: string, extension: "png" | "json" | "webp") {
    if (!/^[0-9a-f]{64}$/.test(hash))
      throw new Error("Invalid portal asset hash.");
    const bytes = await readFile(join(this.directory, `${hash}.${extension}`));
    if (portalAssetHash(bytes) !== `0x${hash}`)
      throw new Error("Portal artifact hash mismatch.");
    return bytes;
  }

  /** Only call after checking the publication catalog. Originals were hashed
   * when stored; immutable downloads do not repeat chain or integrity checks. */
  async readPublished(hash: string, extension: "png" | "webp") {
    if (!/^[0-9a-f]{64}$/.test(hash))
      throw new Error("Invalid portal asset hash.");
    return readFile(join(this.directory, `${hash}.${extension}`));
  }

  /** Durable, content-addressed preview; generated before publishing its URL. */
  async putThumbnail(hash: string) {
    const source = await this.read(hash, "png");
    const bytes = await sharp(source, { limitInputPixels: 16_777_216 })
      .resize({ width: 240, withoutEnlargement: true })
      .webp({ quality: 82, alphaQuality: 100, effort: 5 })
      .toBuffer();
    return this.put(bytes, "webp");
  }

  // Version the derived URL independently of the immutable original. Keep a
  // bounded cache and share concurrent renders; publication is checked by the
  // route before every request, including cache hits. Legacy URLs remain valid;
  // newly published slabs use durable WebP previews instead.
  thumbnailUri(hash: string) {
    if (!/^[0-9a-f]{64}$/.test(hash))
      throw new Error("Invalid portal asset hash.");
    return `${this.origin}${this.routePrefix}/${hash}.thumb-v1.png`;
  }

  thumbnail(hash: string): Promise<Buffer> {
    this.thumbnailUri(hash);
    const cached = this.thumbnails.get(hash);
    if (cached) return cached;
    const pending = this.renderThumbnail(hash).catch((error: unknown) => {
      if (this.thumbnails.get(hash) === pending) this.thumbnails.delete(hash);
      throw error;
    });
    this.thumbnails.set(hash, pending);
    if (this.thumbnails.size > 64)
      this.thumbnails.delete(this.thumbnails.keys().next().value!);
    return pending;
  }

  private async renderThumbnail(hash: string) {
    const bytes = await this.read(hash, "png");
    if (
      bytes.length < 24 ||
      !bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    )
      throw new Error("Expected PNG card artwork.");
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    if (!width || !height || width * height > 16_777_216)
      throw new Error("Invalid card artwork dimensions.");
    const rendered = await renderAsync(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><image width="${width}" height="${height}" href="data:image/png;base64,${bytes.toString("base64")}"/></svg>`,
      {
        fitTo: { mode: "width", value: Math.min(240, width) },
        font: { loadSystemFonts: false }
      }
    );
    return rendered.asPng();
  }

  async input(uri: string, expectedHash: Hex): Promise<Uint8Array> {
    const prefix = ["/v1/portals/assets/", "/v1/evolution/assets/"]
      .map((path) => `${this.origin}${path}`)
      .find((path) => uri.startsWith(path));
    if (prefix) {
      const match = /^([0-9a-f]{64})\.png$/.exec(uri.slice(prefix.length));
      if (!match) throw new Error("Invalid card artwork reference.");
      const bytes = await this.read(match[1], "png");
      if (portalAssetHash(bytes) !== expectedHash)
        throw new Error("Input artwork hash mismatch.");
      return bytes;
    }
    if (uri.startsWith("ipfs://")) {
      if (!this.ipfsGateway) throw new Error("IPFS gateway is not configured.");
      const path = uri.slice(7);
      if (!/^[a-zA-Z0-9]+(?:\/[a-zA-Z0-9_.-]+)*$/.test(path))
        throw new Error("Invalid IPFS reference.");
      uri = `${this.ipfsGateway.replace(/\/$/, "")}/${path}`;
    }
    const url = new URL(uri);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !this.allowedHosts.includes(url.hostname)
    )
      throw new Error("Input artwork host is not approved.");
    const response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(45_000)
    });
    if (!response.ok)
      throw new Error(`Input artwork unavailable (${response.status}).`);
    if (Number(response.headers.get("content-length") ?? 0) > 12 * 1024 * 1024)
      throw new Error("Input artwork is too large.");
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Input artwork is empty.");
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.length;
      if (length > 12 * 1024 * 1024) {
        await reader.cancel();
        throw new Error("Input artwork is too large.");
      }
      chunks.push(part.value);
    }
    const bytes = Buffer.concat(chunks);
    if (portalAssetHash(bytes) !== expectedHash)
      throw new Error("Input artwork hash mismatch.");
    if (
      !bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    )
      throw new Error("Expected PNG card artwork.");
    return bytes;
  }
}
