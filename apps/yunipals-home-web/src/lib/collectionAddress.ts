/*
 * Every collection view has its own address, and its filters stay in the
 * query: /collection, /collection/og-base, /collection/tcg,
 * /collection/islands and /collection/exomon. The collection page still works
 * with one query (edition, collection, chain and the filters), so this module
 * translates between the two. It imports nothing, so the server can use it
 * for link previews and redirects too.
 */

export type CollectionView = "og" | "airdrop" | "tcg" | "islands" | "exomon";

export const collectionViewPaths: Record<CollectionView, string> = {
  og: "/collection",
  airdrop: "/collection/og-base",
  tcg: "/collection/tcg",
  islands: "/collection/islands",
  exomon: "/collection/exomon"
};

const viewBySlug: Record<string, CollectionView> = {
  "og-base": "airdrop",
  tcg: "tcg",
  islands: "islands",
  exomon: "exomon"
};

/** The slugs taken by views, which can never be token IDs or chains. */
export const collectionViewSlugs = Object.keys(viewBySlug);

/** The view an address names, or null when it is not a collection list. */
export function collectionViewFromPath(
  pathname: string
): CollectionView | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/collection") return "og";
  const slug = /^\/collection\/([a-z-]+)$/.exec(path)?.[1];
  return slug ? (viewBySlug[slug] ?? null) : null;
}

function withSearch(path: string, params: URLSearchParams) {
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

/**
 * The address for a collection query. The view moves into the path and the
 * rest of the query stays: `edition=tcg&sort=new` becomes
 * `/collection/tcg?sort=new`.
 */
export function collectionAddress(query: URLSearchParams | string): string {
  const params = new URLSearchParams(query);
  // Islands use `edition` for their own Genesis/Personal filter, so they are
  // read first and keep it.
  if (params.get("collection") === "islands") {
    params.delete("collection");
    return withSearch(collectionViewPaths.islands, params);
  }
  params.delete("collection");
  const edition = params.get("edition");
  params.delete("edition");
  if (edition === "tcg") return withSearch(collectionViewPaths.tcg, params);
  const chains = params.getAll("chain");
  // Old OG links chose the Base airdrop with a chain filter.
  if (
    edition === "airdrop" ||
    (edition !== "og" &&
      chains.length > 0 &&
      chains.every((chain) => chain === "base"))
  )
    return withSearch(collectionViewPaths.airdrop, params);
  if (chains.length === 1 && chains[0] === "solana") {
    params.delete("chain");
    return withSearch(collectionViewPaths.exomon, params);
  }
  return withSearch(collectionViewPaths.og, params);
}

/**
 * The query the collection page works with, read from an address: the path's
 * view is put back into the query. A view in the path wins over one left in
 * the query.
 */
export function collectionQueryFromAddress(
  pathname: string,
  search: string
): URLSearchParams {
  const view = collectionViewFromPath(pathname);
  const params = new URLSearchParams(search);
  if (view === "islands") params.set("collection", "islands");
  else if (view === "tcg" || view === "airdrop") params.set("edition", view);
  else if (view === "exomon") {
    params.delete("edition");
    params.delete("chain");
    params.delete("excludeChain");
    params.append("chain", "solana");
  }
  return params;
}

/** Old Exomon links used rarityMin/Max for capped rarity. */
export function exomonCollectionRedirect(search: string) {
  const params = new URLSearchParams(search);
  for (const key of ["chain", "excludeChain", "collection", "edition"])
    params.delete(key);
  for (const bound of ["Min", "Max"]) {
    const value = params.get(`rarity${bound}`);
    if (value !== null) {
      params.set(`rarityCapped${bound}`, value);
      params.delete(`rarity${bound}`);
    }
  }
  return withSearch(collectionViewPaths.exomon, params);
}

// Only keys the old public collection understood identify a legacy link.
// Island-specific filters always came with collection=islands.
const collectionFilterKeys = new Set([
  "collection",
  "edition",
  "chain",
  "excludeChain",
  "marketReturnChain",
  "metadata",
  "sort",
  "rarityMode",
  "rarityMin",
  "rarityMax",
  "rarityCappedMin",
  "rarityCappedMax",
  "sale",
  "currency",
  "priceMin",
  "priceMax",
  "originalOnly",
  "sequenceMin",
  "sequenceMax"
]);

/**
 * Whether a home page address is an old collection link. The collection used
 * to live at `/`, so `/?edition=tcg` and `/#collection` still lead there.
 */
export function isOldCollectionLink(search: string, hash = "") {
  const keys = [...new URLSearchParams(search).keys()];
  return (
    keys.some((key) => collectionFilterKeys.has(key) || key.startsWith("t.")) ||
    ["#collection", "#marketplaces", "#ethereum-collection"].includes(hash)
  );
}

/** Where an old collection link on `/` leads now. */
export function oldCollectionLinkTarget(search: string, hash = "") {
  const params = new URLSearchParams(search);
  for (const key of [...params.keys()])
    if (key.startsWith("utm_")) params.delete(key);
  const target = collectionAddress(params);
  return hash ? `${target}#collection` : target;
}
