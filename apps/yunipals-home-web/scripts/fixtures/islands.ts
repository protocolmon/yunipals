import type {
  IslandCollectionId,
  IslandDetail,
  IslandToken,
  IslandTransfer
} from "@/lib/islandsIndexer";
import type { EvmAddress } from "@/lib/yunipalsIndexer";

/*
 * Sample islands for the fixture server: twelve originals on Ethereum and
 * their twelve airdropped counterparts on Base. Every value is invented.
 */

type FixtureResponse = { status: number; body: unknown };
const ok = (body: unknown): FixtureResponse => ({ status: 200, body });
const missing = (message: string): FixtureResponse => ({
  status: 404,
  body: { error: "not_found", message }
});

const prefix = "/__fixtures/indexer";
// Block times in Unix seconds, as the indexer sends them.
const stamp = String(Date.UTC(2026, 0, 1) / 1000);
const hash = (seed: number) =>
  `0x${seed.toString(16).padStart(64, "0")}` as `0x${string}`;
// The same sample wallets as the rest of the fixtures.
const owners: EvmAddress[] = [
  "0x0000000000000000000000000000000000000001",
  "0x0000000000000000000000000000000000000002"
];
const contracts: Record<IslandCollectionId, EvmAddress> = {
  "ethereum-islands": "0xa22e2f53ca787414dc0643c399f92234949e2305",
  "base-islands-v2": "0x79b68a12a2952a9a8d0cc4d0b3fb00252c41d168"
};
const biomes = ["Meadow", "Volcano", "Glacier", "Jungle"];

function island(collectionId: IslandCollectionId, id: number): IslandToken {
  const base = collectionId === "base-islands-v2";
  const other: IslandCollectionId = base
    ? "ethereum-islands"
    : "base-islands-v2";
  const owner = owners[id % 2]!;
  return {
    collectionId,
    chain: base ? "base" : "ethereum",
    chainId: base ? 8453 : 1,
    origin: base ? "airdrop" : "original",
    counterpart: {
      collectionId: other,
      chain: base ? "ethereum" : "base",
      chainId: base ? 1 : 8453,
      contractAddress: contracts[other],
      tokenId: String(id),
      href: `/collection/${other}/${id}`
    },
    airdrop: base
      ? {
          snapshotBlock: "21000000",
          snapshotBlockHash: hash(21000000),
          snapshotSha256: hash(1).slice(2),
          sourceOwner: owner,
          recipient: owner,
          mintTransactionHash: hash(5000 + id),
          mintBlock: String(30000000 + id)
        }
      : null,
    contractAddress: contracts[collectionId],
    tokenId: String(id),
    edition: id <= 4 ? "Genesis" : "Personal",
    owner,
    burned: false,
    lifecycle: 1,
    mintBlock: String(base ? 30000000 + id : 15000000 + id),
    mintTimestamp: stamp,
    lastTransferBlock: String(base ? 30000000 + id : 15000000 + id),
    lastTransferTimestamp: stamp,
    lastTransactionHash: hash((base ? 5000 : 1000) + id),
    metadata: {
      id: String(id),
      name: `Sample Island #${id}`,
      image: "/__fixtures/artwork.svg",
      description: "A sample island for local previews.",
      attributes: [
        { trait_type: "Edition", value: id <= 4 ? "Genesis" : "Personal" },
        { trait_type: "Biome", value: biomes[id % biomes.length]! }
      ]
    },
    metadataStatus: "published",
    staking: null
  };
}

export const fixtureIslands: IslandToken[] = [
  ...Array.from({ length: 12 }, (_, index) =>
    island("ethereum-islands", index + 1)
  ),
  ...Array.from({ length: 12 }, (_, index) =>
    island("base-islands-v2", index + 1)
  )
];

function byOrigin(origin: string | null) {
  if (origin === "all") return fixtureIslands;
  return fixtureIslands.filter(
    (token) => token.origin === (origin === "original" ? "original" : "airdrop")
  );
}

export function islandsFixtureResponse(url: URL): FixtureResponse | null {
  const path = url.pathname;
  const params = url.searchParams;
  if (path === `${prefix}/v2/islands/stats`) {
    const rows = byOrigin(params.get("origin"));
    return ok({
      activeSupply: rows.length,
      knownTokens: rows.length,
      burnedTokens: 0,
      holders: new Set(rows.map((token) => token.owner)).size,
      genesis: rows.filter((token) => token.edition === "Genesis").length,
      personal: rows.filter((token) => token.edition === "Personal").length,
      metadataAvailable: rows.length,
      originals: rows.filter((token) => token.origin === "original").length,
      airdropped: rows.filter((token) => token.origin === "airdrop").length,
      complete: true
    });
  }
  if (path === `${prefix}/v2/islands/tokens`) {
    let rows = byOrigin(params.get("origin"));
    const tokenId = params.get("tokenId");
    const edition = params.get("edition");
    const owner = params.get("owner")?.toLowerCase();
    if (tokenId) rows = rows.filter((token) => token.tokenId === tokenId);
    if (edition) rows = rows.filter((token) => token.edition === edition);
    if (owner) rows = rows.filter((token) => token.owner === owner);
    rows = [...rows].sort((a, b) => Number(a.tokenId) - Number(b.tokenId));
    if (params.get("sort") === "token-id-desc") rows.reverse();
    const offset = Number(params.get("cursor") ?? 0);
    const limit = Math.min(100, Number(params.get("limit") ?? 24));
    return ok({
      items: rows.slice(offset, offset + limit),
      nextCursor: offset + limit < rows.length ? String(offset + limit) : null,
      total: rows.length,
      complete: true
    });
  }
  const detail = path.match(
    /^\/__fixtures\/indexer\/v2\/collections\/(ethereum-islands|base-islands-v2)\/tokens\/(\d+)(\/transfers)?$/
  );
  if (!detail) return null;
  const token = fixtureIslands.find(
    (item) => item.collectionId === detail[1] && item.tokenId === detail[2]
  );
  if (!token) return missing("No such sample island.");
  if (detail[3]) {
    const transfer: IslandTransfer = {
      id: `${token.collectionId}-${token.tokenId}-mint`,
      from: "0x0000000000000000000000000000000000000000",
      to: token.owner!,
      blockNumber: token.mintBlock,
      blockTimestamp: stamp,
      transactionHash: token.lastTransactionHash,
      lifecycle: 1
    };
    return ok({ items: [transfer], nextCursor: null });
  }
  const body: IslandDetail = {
    token,
    lifecycles: [
      {
        lifecycle: 1,
        mintedTo: token.owner!,
        mintBlock: token.mintBlock,
        mintTimestamp: stamp,
        mintTransactionHash: token.lastTransactionHash,
        burnedAtBlock: null,
        burnedAtTimestamp: null,
        burnTransactionHash: null
      }
    ]
  };
  return ok(body);
}
