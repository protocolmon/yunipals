import { evolutionSources } from "./evolution-sources.js";
import {
  comicArenaAbi,
  arenaComicsAbi
} from "../../../../packages/yunipals-market-core/src/comicArenaAbi.js";
import { portalSources } from "./portal-sources.js";
import { manifestDigest } from "../../../../packages/yunipals-indexer-server/src/identity.js";
export {
  manifestDigest,
  sourceManifestHash
} from "../../../../packages/yunipals-indexer-server/src/identity.js";
import type { Abi, Address } from "viem";
import {
  validateSourceManifest,
  type ConfirmationPolicy,
  type SourceDefinition,
  type SourceFeature,
  type SourceManifest
} from "../../../../packages/yunipals-indexer-client/src/sources.js";
import { arenaAbi } from "../../../../packages/yunipals-market-core/src/arenaAbi.js";
import { arenaV2Abi } from "../../../../packages/yunipals-market-core/src/arenaV2Abi.js";
import { seaportDeployment } from "../../../../packages/yunipals-market-core/src/registry.js";
import { seaportEventAbi } from "../../../../packages/yunipals-market-core/src/seaportEvents.js";
import { collectionAbi, islandsAbi, baseIslandsAbi } from "../abi.js";
import { boosterContracts } from "../boosters/config.js";
import {
  collections,
  islandCollection,
  baseIslandCollection,
  baseIslandLegacyOwnershipPolicy
} from "../constants.js";
import { baseMetadataAbi } from "../metadata/base-abi.js";

import { animeRegistryAbi } from "../../../../packages/yunipals-market-core/src/animeRegistryAbi.js";

type Environment = Record<string, string | undefined>;

export type ArenaSourceDeployment = {
  address: Address;
  startBlock: number;
};

/** Explicit application confirmation requirements, in addition to the existing
 * latest/finalized policies. This changes no address, ABI or ingestion range. */
export function ownershipDepthPolicies(env: Environment = process.env) {
  let input: unknown;
  try {
    input = JSON.parse(env.UNIFIED_OWNERSHIP_DEPTHS_JSON ?? "{}");
  } catch {
    throw new Error("Invalid ownership depth policies JSON.");
  }
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Invalid ownership depth policies.");
  const result: Record<string, number[]> = {};
  for (const [chain, depths] of Object.entries(input)) {
    if (
      !Object.hasOwn(collections, chain) ||
      !Array.isArray(depths) ||
      !depths.length ||
      depths.length > 16 ||
      new Set(depths).size !== depths.length ||
      depths.some(
        (depth) => !Number.isSafeInteger(depth) || depth < 1 || depth > 10000
      )
    )
      throw new Error("Invalid ownership depth policy.");
    result[chain] = [...depths].sort((a, b) => a - b);
  }
  return result;
}

export function sharedArenaSource(env: Environment = process.env) {
  if (comicArenaSources(env)) return null;
  const address = env.UNIFIED_SHARED_ARENA?.toLowerCase();
  const start = env.UNIFIED_SHARED_ARENA_START_BLOCK;
  if (address === undefined && start === undefined) return null;
  if (
    !address ||
    !/^0x[0-9a-f]{40}$/.test(address) ||
    /^0x0{40}$/.test(address) ||
    !start ||
    !/^[1-9][0-9]*$/.test(start) ||
    !Number.isSafeInteger(Number(start)) ||
    arenaSourceDeployments(env).some(
      (deployment) => deployment.address === address
    )
  )
    throw new Error("Invalid or duplicate shared Arena source.");
  return { address: address as Address, startBlock: Number(start) };
}

export function comicArenaSources(env: Environment = process.env) {
  const keys = [
    "UNIFIED_COMIC_ARENA",
    "UNIFIED_COMICS_COLLECTION",
    "UNIFIED_COMIC_ARENA_START_BLOCK"
  ];
  if (keys.every((key) => env[key] === undefined)) return null;
  const arena = env.UNIFIED_COMIC_ARENA?.toLowerCase(),
    collection = env.UNIFIED_COMICS_COLLECTION?.toLowerCase(),
    start = env.UNIFIED_COMIC_ARENA_START_BLOCK;
  if (
    !arena ||
    !collection ||
    ![arena, collection].every(
      (v) => /^0x[0-9a-f]{40}$/.test(v) && !/^0x0{40}$/.test(v)
    ) ||
    arena === collection ||
    !start ||
    !/^[1-9][0-9]*$/.test(start) ||
    !Number.isSafeInteger(Number(start))
  )
    throw new Error("Invalid comic arena source configuration.");
  return {
    arena: arena as Address,
    collection: collection as Address,
    startBlock: Number(start)
  };
}

// Read-only configuration. Never import Arena's encryption/signing runtime.
export function arenaSourceDeployments(
  env: Environment = process.env
): ArenaSourceDeployment[] {
  if (comicArenaSources(env)) return [];
  if (
    env.UNIFIED_ARENA_DEPLOYMENTS &&
    (env.ARENA_CONTRACT || env.ARENA_DEPLOYMENT_BLOCK)
  ) {
    throw new Error("Use one Arena source configuration format.");
  }
  let input: unknown = [];
  if (env.UNIFIED_ARENA_DEPLOYMENTS !== undefined) {
    try {
      input = JSON.parse(env.UNIFIED_ARENA_DEPLOYMENTS);
    } catch {
      throw new Error("Invalid UNIFIED_ARENA_DEPLOYMENTS JSON.");
    }
  } else if (env.ARENA_CONTRACT || env.ARENA_DEPLOYMENT_BLOCK) {
    input = [
      { address: env.ARENA_CONTRACT, startBlock: env.ARENA_DEPLOYMENT_BLOCK }
    ];
  }
  if (!Array.isArray(input))
    throw new Error("Arena source configuration must be an array.");
  const seen = new Set<string>();
  return input
    .map((row: unknown) => {
      if (!row || typeof row !== "object" || Array.isArray(row))
        throw new Error("Invalid Arena source.");
      const value = row as Record<string, unknown>;
      if (
        Object.keys(value).some(
          (key) => !["address", "startBlock"].includes(key)
        )
      ) {
        throw new Error("Unknown Arena source configuration field.");
      }
      const address =
        typeof value.address === "string" ? value.address.toLowerCase() : "";
      const start = String(value.startBlock);
      if (
        !/^0x[0-9a-f]{40}$/.test(address) ||
        /^0x0{40}$/.test(address) ||
        !/^[1-9][0-9]*$/.test(start) ||
        !Number.isSafeInteger(Number(start)) ||
        seen.has(address)
      ) {
        throw new Error("Invalid or duplicate Arena source deployment.");
      }
      seen.add(address);
      return { address: address as Address, startBlock: Number(start) };
    })
    .sort((a, b) => a.address.localeCompare(b.address));
}

export function animeRegistrySource(env: Environment = process.env) {
  if (comicArenaSources(env)) return null;
  const address = env.UNIFIED_ANIME_REGISTRY?.toLowerCase();
  const start = env.UNIFIED_ANIME_REGISTRY_START_BLOCK;
  if (address === undefined && start === undefined) return null;
  if (
    !address ||
    !/^0x[0-9a-f]{40}$/.test(address) ||
    /^0x0{40}$/.test(address) ||
    !start ||
    !/^[1-9][0-9]*$/.test(start) ||
    !Number.isSafeInteger(Number(start))
  )
    throw new Error("Invalid anime registry source.");
  return { address: address as Address, startBlock: Number(start) };
}

/** Keep the new arena's log filters independent so Ponder reuses the existing
 * video history and never scans the anime address before its deployment. */
export function arenaContractSources(env: Environment = process.env) {
  const deployments = arenaSourceDeployments(env);
  const address = env.UNIFIED_ANIME_ARENA?.toLowerCase();
  if (address === undefined) return { video: deployments, anime: null };
  const anime = deployments.find(
    (deployment) => deployment.address === address
  );
  if (!anime || !animeRegistrySource(env))
    throw new Error(
      "Anime Arena must be a reviewed deployment with its registry."
    );
  return {
    video: deployments.filter((deployment) => deployment !== anime),
    anime
  };
}

function source(
  id: string,
  feature: SourceFeature,
  chainId: number,
  contractName: string,
  abi: Abi,
  address: string | null,
  startBlock: number | null,
  policies: readonly ConfirmationPolicy[],
  receiptRequirement: "none" | "full" = "none"
): SourceDefinition {
  return {
    id,
    feature,
    chainId,
    contractName,
    address: address?.toLowerCase() ?? null,
    startBlock: startBlock === null ? null : String(startBlock),
    endBlock: null,
    enabled: address !== null && startBlock !== null,
    abiHash: manifestDigest(abi),
    events: abi
      .filter((item) => item.type === "event")
      .map((event) => event.name)
      .sort(),
    receiptRequirement,
    policies
  };
}

export function buildSourceManifest(
  env: Environment = process.env
): SourceManifest {
  const policies = [{ kind: "latest" }, { kind: "finalized" }] as const;
  const depths = ownershipDepthPolicies(env);
  const baseIslandsEnabled = env.UNIFIED_BASE_ISLANDS_V2_ENABLED ?? "false";
  if (!["true", "false"].includes(baseIslandsEnabled))
    throw new Error("Invalid UNIFIED_BASE_ISLANDS_V2_ENABLED.");
  const sources: SourceDefinition[] = Object.entries(collections).map(
    ([chain, collection]) =>
      source(
        `ownership:${chain}`,
        "ownership",
        collection.chainId,
        `Yunipals${chain === "bnb" ? "Bnb" : chain[0]!.toUpperCase() + chain.slice(1)}`,
        collectionAbi,
        collection.address,
        collection.deploymentBlock,
        [
          ...policies,
          ...[
            ...new Set([
              ...(chain === "bnb" ? [Number(env.BNB_CONFIRMATIONS ?? 20)] : []),
              ...(depths[chain] ?? [])
            ])
          ].map((subsequentBlocks) => ({
            kind: "depth" as const,
            subsequentBlocks
          }))
        ],
        "full"
      )
  );
  sources.push(
    source(
      "islands:ethereum",
      "islands",
      1,
      "YunipalsIslands",
      islandsAbi,
      islandCollection.address,
      islandCollection.deploymentBlock,
      policies
    )
  );
  sources.push(
    source(
      "islands:base:v2",
      "islands",
      8453,
      "YunipalsBaseIslandsV2",
      baseIslandsAbi,
      baseIslandsEnabled === "true" ? baseIslandCollection.address : null,
      baseIslandsEnabled === "true"
        ? baseIslandCollection.deploymentBlock
        : null,
      [...policies, baseIslandLegacyOwnershipPolicy]
    ),
    source(
      "metadata:base",
      "base-metadata",
      8453,
      "YunipalsBaseMetadata",
      baseMetadataAbi,
      collections.base.address,
      collections.base.deploymentBlock,
      policies
    )
  );
  for (const [name, contract] of Object.entries(boosterContracts(env))) {
    sources.push(
      source(
        `boosters:${name.toLowerCase()}`,
        "boosters",
        8453,
        name,
        contract.abi,
        typeof contract.address === "string" ? contract.address : null,
        typeof contract.address === "string" ? contract.startBlock : null,
        policies
      )
    );
  }
  const arenas = arenaSourceDeployments(env);
  const arenaPolicies = [
    { kind: "latest" },
    { kind: "depth", subsequentBlocks: 5 }
  ] as const;
  for (const deployment of arenas) {
    sources.push(
      source(
        `arena:8453:${deployment.address}`,
        "arena",
        8453,
        "YunipalsArena",
        arenaAbi,
        deployment.address,
        deployment.startBlock,
        arenaPolicies
      )
    );
  }
  if (!arenas.length)
    sources.push(
      source(
        "arena:base:unconfigured",
        "arena",
        8453,
        "YunipalsArena",
        arenaAbi,
        null,
        null,
        arenaPolicies
      )
    );
  const registry = animeRegistrySource(env);
  const shared = sharedArenaSource(env);
  if (shared)
    sources.push(
      source(
        `arena:8453:${shared.address}`,
        "arena",
        8453,
        "YunipalsArenaV2",
        arenaV2Abi,
        shared.address,
        shared.startBlock,
        arenaPolicies
      )
    );
  if (registry)
    sources.push(
      source(
        "anime-registry:8453",
        "anime-registry",
        8453,
        "AnimeFighterRegistry",
        animeRegistryAbi,
        registry.address,
        registry.startBlock,
        arenaPolicies
      )
    );
  const discovery = env.MARKET_BNB_DISCOVERY_START_BLOCK;
  if (
    discovery !== undefined &&
    (!/^[1-9][0-9]*$/.test(discovery) ||
      !Number.isSafeInteger(Number(discovery)))
  ) {
    throw new Error("Invalid MARKET_BNB_DISCOVERY_START_BLOCK.");
  }
  sources.push(
    source(
      "marketplace:bnb:seaport",
      "marketplace",
      56,
      "BnbSeaport",
      seaportEventAbi,
      discovery === undefined ? null : seaportDeployment.address,
      discovery === undefined ? null : Number(discovery),
      policies,
      "full"
    )
  );
  const comic = comicArenaSources(env);
  if (comic) {
    sources.push(
      source(
        `arena:8453:${comic.arena}`,
        "arena",
        8453,
        "YunipalsComicArena",
        comicArenaAbi,
        comic.arena,
        comic.startBlock,
        arenaPolicies
      )
    );
    sources.push(
      source(
        `arena-comics:8453:${comic.collection}`,
        "arena",
        8453,
        "ArenaComics",
        arenaComicsAbi,
        comic.collection,
        comic.startBlock,
        arenaPolicies
      )
    );
  }
  sources.push(...portalSources(env));
  const progression = evolutionSources(env);
  if (progression.length) {
    const collection = progression.find(
      (item) => item.id === "evolution:8453:cards"
    );
    const baseCollection = sources.find(
      (item) => item.id === "boosters:boostermonsters"
    );
    if (
      !baseCollection?.enabled ||
      baseCollection.address !== collection?.address
    )
      throw new Error("Evolution must use the registered booster collection.");
    // Evolution reads transfers at the same confirmed boundary as its own events.
    // Keep legacy source history and subscriptions unchanged when enabling it.
    baseCollection.policies = [
      ...baseCollection.policies,
      { kind: "depth", subsequentBlocks: 12 }
    ];
    if (
      !sources.some(
        (item) => item.id === "portals:8453:grading" && item.enabled
      )
    )
      throw new Error("Evolution requires the shared grading source.");
  }
  sources.push(...progression);
  if (env.UNIFIED_RECEIPT_HISTORY_JSON !== undefined) {
    let input: unknown;
    try {
      input = JSON.parse(env.UNIFIED_RECEIPT_HISTORY_JSON);
    } catch {
      throw new Error("Invalid UNIFIED_RECEIPT_HISTORY_JSON.");
    }
    if (!input || typeof input !== "object" || Array.isArray(input))
      throw new Error("Receipt history configuration must be an object.");
    for (const [sourceId, floor] of Object.entries(input)) {
      const definition = sources.find((row) => row.id === sourceId);
      if (
        !definition?.enabled ||
        definition.receiptRequirement !== "full" ||
        definition.startBlock === null ||
        typeof floor !== "number" ||
        !Number.isSafeInteger(floor) ||
        floor < 0 ||
        BigInt(floor) < BigInt(definition.startBlock)
      )
        throw new Error(`Invalid receipt history floor: ${sourceId}.`);
      definition.receiptStartBlock = String(floor);
    }
  }
  const manifest: SourceManifest = {
    version: 1,
    ponderVersion: "0.17.5",
    ordering: "multichain",
    coverage: "ponder-live-blocks-v1",
    sources: sources.sort((a, b) => a.id.localeCompare(b.id))
  };
  validateSourceManifest(manifest);
  return manifest;
}
