import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Hex } from "viem";
import { loadArenaCatalog } from "../catalog";
import { canonicalJson, poolEntries, sha256 } from "../draw";
import {
  ARENA_FALLBACK_ATTACKS,
  ARENA_NFT_COLLECTIONS
} from "@protopals/yunipals-market-core/arena";
import { IDENTITY_POLICY_HASH, IDENTITY_MODEL } from "./identityAnalysis";
import {
  ANIME_BACKGROUND_POLICY,
  loadAnimeBackgroundCatalog
} from "./animeBackgrounds";
import {
  ANIME_DIRECTOR_MODEL,
  ANIME_DIRECTOR_RESERVE,
  ANIME_DIRECTOR_POLICY
} from "./animeDirection";
import type {
  ArenaContractVersion,
  ArenaMediaKind
} from "@protopals/yunipals-market-core/arenaProtocol";

export function loadModeArenaCatalog(
  root: string,
  kind: ArenaMediaKind,
  registry: string | undefined,
  version: ArenaContractVersion
) {
  const base =
    kind === "anime"
      ? loadAnimeArenaCatalog(root, registry!)
      : loadLiveArenaCatalog(root);
  if (version === 1) return base;
  const manifest = {
    ...base.manifest,
    version:
      version === 3 ? "arena-comic-input-v1" : "arena-shared-modes-input-v2",
    arenaMode: kind,
    ...(kind === "comic"
      ? {
          economics: {
            entryMicrousd: 2000000,
            winnerMicrousd: 6000000,
            islandMicrousd: 1000000,
            operationsMicrousd: 1000000
          },
          media: {
            policy: "arena-comic/v1",
            model: "gpt-image-2.6-sunburst",
            quality: "high",
            pages: 4
          },
          policies: {
            ...base.manifest.policies,
            settlement:
              "result fixed before comic generation; publication atomically mints the four-page comic to the champion's entering wallet and releases the 6/1/1 USDC credits"
          }
        }
      : {}),
    randomnessFunding: {
      policy: "first-entrant-randomness-v1",
      payer: "first successful entrant",
      limit: "ETH value approved in that entry transaction",
      excess:
        "automatic refund; withdrawable credit if the receiver rejects ETH",
      expiry:
        "USDC entries remain refundable; the used oracle fee is not refundable"
    }
  };
  return {
    ...base,
    manifest,
    rulesHash: `0x${sha256(canonicalJson(manifest))}` as Hex
  };
}

export const ARENA_POOL_HASH =
  "0x9d80402505ef5b278e8417b2d9b6e2b80d63326bb02d7f465f42d19f7dc8019c" as const;
export const ARENA_ISLANDS =
  "0x79b68a12a2952a9a8d0cc4d0b3fb00252c41d168" as const;

export function loadLiveArenaCatalog(root: string) {
  const catalog = loadArenaCatalog(root, 3);
  const islands = [...catalog.islands].sort(
    (a, b) => Number(a.tokenId) - Number(b.tokenId)
  );
  const pool = {
    chainId: 8453 as const,
    contract: ARENA_ISLANDS,
    entries: poolEntries(islands)
  };
  if (`0x${sha256(canonicalJson(pool))}` !== ARENA_POOL_HASH)
    throw new Error("Published island pool does not match the contract pool.");
  const rules = {
    ...catalog.rules,
    combat: {
      ...catalog.rules.combat,
      status:
        "Production adapter of the tested v2 combat rules. The island draw uses Base Chainlink VRF; the centralized referee interprets freeform strategies.",
      terrainPolicy: String(catalog.rules.combat.terrainPolicy).replace(
        "This lab uses qualitative geometry",
        "Combat uses qualitative geometry"
      )
    }
  };
  // No new combat math or referee prompt. Version the production envelope separately.
  const manifest = {
    version: "arena-mainnet-input-v1",
    chainId: 8453,
    poolHash: ARENA_POOL_HASH,
    rules,
    outputSchemaSha256: sha256(
      canonicalJson(
        JSON.parse(
          readFileSync(
            join(root, "docs/arena/rules-v2/output-schema.json"),
            "utf8"
          )
        )
      )
    ),
    validatorSha256: sha256(
      readFileSync(join(root, "scripts/arena/referee.py"), "utf8")
    ),
    identityPolicy:
      "reviewed-artwork-v1 or artwork-analysis-v1: exact content-addressed artwork and species/color/horn match; visible functional wings required for flight; ambiguous anatomy blocked before payment; no inferred powers or rarity bonuses",
    artworkAnalysis: {
      model: IDENTITY_MODEL,
      policySha256: IDENTITY_POLICY_HASH,
      candidatePolicy: "one cached analysis; no automatic paid replacement"
    },
    supportedNftCollections: ARENA_NFT_COLLECTIONS,
    reviewedIdentityRegistrySha256: sha256(
      canonicalJson(
        JSON.parse(
          readFileSync(
            join(root, "docs/arena/identity-registry-v1/profiles.json"),
            "utf8"
          )
        )
      )
    ),
    tiePriority:
      "sha256-canonical-json-domain-yunipals-arena/tie/v2-tournament-VRFword-fighterId-ascending",
    inputCompilerVersion: "arena-mainnet-input-v1",
    drawAlgorithm: "keccak256-abi-rejection-weighted-v1",
    referee: {
      provider: "openai",
      model: "gpt-6.1-sol",
      reasoning: "high",
      maxOutputTokens: 24000,
      serviceTier: "default",
      candidatePolicy: "first candidate only"
    },
    economics: {
      entryMicrousd: 2000000,
      winnerMicrousd: 6000000,
      islandMicrousd: 400000,
      operationsMicrousd: 2400000
    },
    timing: {
      joinSeconds: 604800,
      strategySeconds: 86400,
      resolutionSeconds: 86400
    },
    policies: {
      refunds:
        "full on unfilled joining expiry or referee failure; no refund for a missing strategy alone",
      missingStrategy: {
        version: "automatic-attack-v1",
        templates: ARENA_FALLBACK_ATTACKS,
        selection:
          "keccak256 ABI domain, chain, contract, tournament, seat, rules hash and VRF word modulo four",
        transitionRecoverySeconds: 86400,
        behavior:
          "Assign only missing seats after the strategy deadline; retain every accepted player strategy. Server failure to freeze within the fixed recovery window allows full refunds. Referee has 24 hours after input freeze."
      },
      withdrawal: "no early withdrawal",
      seatBeneficiary: "entering wallet",
      islandBeneficiary: "owner at onchain selection",
      settlement:
        "result fixed before video; all payouts unlock once the completed film is published and its hash is confirmed onchain"
    }
  };
  return {
    rules,
    islands,
    pool: { ...pool, sha256: ARENA_POOL_HASH.slice(2) },
    manifest,
    rulesHash: `0x${sha256(canonicalJson(manifest))}` as Hex
  };
}
export type LiveArenaCatalog = ReturnType<typeof loadLiveArenaCatalog>;

/** Only the production envelope differs; combat rules and referee settings are identical. */
export function loadAnimeArenaCatalog(root: string, registry: string) {
  if (!/^0x[0-9a-f]{40}$/.test(registry) || /^0x0{40}$/.test(registry))
    throw new Error("Anime registry address is required.");
  const base = loadLiveArenaCatalog(root);
  const engine = JSON.parse(
    readFileSync(
      join(root, "apps/yunipals-anime-engine/engine-lock.json"),
      "utf8"
    )
  ) as { version: string; sha256: string };
  const recipeV2 = JSON.parse(
    readFileSync(
      join(root, "docs/arena/anime-recipe-v2/recipe-lock.json"),
      "utf8"
    )
  ) as { sha256: string };
  const rules = {
    ...base.rules,
    refereeInstructions:
      base.rules.refereeInstructions +
      "\nKnown techniques are cosmetic names for the fighter's usual attacks; they grant no damage, energy, timing or defensive effect." +
      "\nThe island's animeBackground records cosmetic artwork only; use the selected island's profile for terrain rules, never the artwork's source island."
  };
  const manifest = {
    ...base.manifest,
    version: "anime-rules-v3",
    rules,
    inputCompilerVersion: "anime-loadout-background-input-v3",
    identityPolicy:
      "anime-fighter-v1: curator-reviewed identity, current Base traits and SHA-256-verified manifests and sprites; approval follows the token",
    supportedNftCollections: {
      8453: base.manifest.supportedNftCollections[8453]!
    },
    eligibilityRegistry: registry,
    economics: {
      entryMicrousd: 1000000,
      winnerMicrousd: 3200000,
      islandMicrousd: 200000,
      operationsMicrousd: 600000
    },
    media: {
      policy: "anime-engine/v1",
      engineVersion: engine.version,
      engineSha256: engine.sha256,
      recipeId: "anime-fighter-v2",
      recipeSha256: recipeV2.sha256,
      backgroundPolicy: ANIME_BACKGROUND_POLICY,
      director: {
        policy: ANIME_DIRECTOR_POLICY,
        provider: "openrouter",
        model: ANIME_DIRECTOR_MODEL,
        reserveMicrousd: ANIME_DIRECTOR_RESERVE
      }
    },
    policies: {
      ...base.manifest.policies,
      approval:
        "art and approval follow the token on transfer; public rejection notes; Base OG only"
    }
  };
  return {
    ...base,
    islands: loadAnimeBackgroundCatalog(root, base.islands),
    rules,
    manifest,
    rulesHash: `0x${sha256(canonicalJson(manifest))}` as Hex
  };
}
