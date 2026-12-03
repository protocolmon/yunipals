import pg from "pg";
import { isAddress } from "viem";
import { PortalAssets } from "./assets.js";
import { portalDatabaseOptions } from "./database.js";
import { PortalStore } from "./store.js";

export function portalAssetsFromEnv(env: NodeJS.ProcessEnv) {
  if (!env.PORTALS_ASSET_DIRECTORY || !env.PORTALS_PUBLIC_ORIGIN)
    throw new Error("Portal artifact storage and public origin are required.");
  const origin = env.PORTALS_PUBLIC_ORIGIN;
  return new PortalAssets(
    env.PORTALS_ASSET_DIRECTORY,
    origin,
    [
      new URL(origin).hostname,
      ...(env.PORTALS_ARTWORK_HOSTS ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    ],
    env.PORTALS_IPFS_GATEWAY,
    env.PORTALS_ASSET_SHARED_READ === "true"
  );
}

/** Published image delivery/backfill needs private PostgreSQL and files only.
 * Do not initialize a chain client or wait for shared-indexer readiness here. */
export function createPortalArtifactRuntime(
  env: NodeJS.ProcessEnv = process.env
) {
  const chainId = Number(env.PORTALS_CHAIN_ID);
  const grading = env.PORTALS_GRADING_ADDRESS;
  if (
    !Number.isSafeInteger(chainId) ||
    chainId <= 0 ||
    !grading ||
    !isAddress(grading)
  )
    throw new Error("Explicit portal chain and grading address required.");
  const assets = portalAssetsFromEnv(env);
  const db = new pg.Pool(portalDatabaseOptions(env));
  return {
    assets,
    store: new PortalStore(db, `${chainId}:${grading.toLowerCase()}`),
    close: () => db.end()
  };
}
