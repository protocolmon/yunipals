import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import {
  createPublicClient,
  encodeDeployData,
  getContractAddress,
  http,
  keccak256,
  type Address
} from "viem";
import { base } from "viem/chains";
import { arenaV2Abi } from "@protopals/yunipals-market-core/arenaV2Abi";
import { comicArenaAbi } from "@protopals/yunipals-market-core/comicArenaAbi";
import { canonicalJson } from "../src/arena/draw";
import { loadModeArenaCatalog } from "../src/arena/live/catalog";
import {
  assertPackage,
  sha256,
  type ComicDeployConfig,
  type ComicDeployPackage
} from "../src/arena/deploy/package";

const output = resolve(process.argv[2]!);
assert.ok(
  process.env.BASE_RPC_URL && process.env.COMIC_PREVIOUS_ARENA,
  "Operator RPC and previous arena are required"
);
const root = resolve(import.meta.dirname, "../../..");
const client = createPublicClient({
  chain: base,
  transport: http(process.env.BASE_RPC_URL, { retryCount: 0 }),
  cacheTime: 0
});
assert.equal(await client.getChainId(), 8453);
const previous = process.env.COMIC_PREVIOUS_ARENA as Address;
const fields = [
  "owner",
  "lobbyOperator",
  "admissionSigner",
  "referee",
  "treasury",
  "islands",
  "paymentToken"
] as const;
const roles = await Promise.all(
  fields.map((functionName) =>
    client.readContract({ address: previous, abi: arenaV2Abi, functionName })
  )
);
const [
  admin,
  lobbyOperator,
  admissionSigner,
  referee,
  treasury,
  islands,
  paymentToken
] = roles;
assert.equal(
  paymentToken.toLowerCase(),
  "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"
);
const catalog = loadModeArenaCatalog(root, "comic", undefined, 3);
const config: ComicDeployConfig = {
  admin,
  lobbyOperator,
  admissionSigner,
  referee,
  treasury,
  islands,
  paymentToken,
  vrfWrapper: process.env.COMIC_VRF_WRAPPER as Address,
  rulesHash: catalog.rulesHash,
  joinWindow: 604800,
  strategyWindow: 86400,
  resolutionWindow: 86400
};
assert.match(config.vrfWrapper, /^0x[0-9a-f]{40}$/i);
const artifacts = await Promise.all(
  ["YunipalsComicArena", "ArenaComics"].map(async (name) => {
    const artifact = JSON.parse(
      await readFile(
        join(root, `contracts/arena/out/${name}.sol/${name}.json`),
        "utf8"
      )
    );
    const sources: Record<string, { content: string }> = {};
    for (const [path, info] of Object.entries(artifact.metadata.sources) as [
      string,
      { keccak256: string }
    ][]) {
      assert.ok(!path.startsWith("/") && !path.split("/").includes(".."));
      const bytes = await readFile(join(root, "contracts/arena", path));
      assert.equal(keccak256(bytes), info.keccak256, `Stale build: ${path}`);
      sources[path] = { content: bytes.toString() };
    }
    return { artifact, sources };
  })
);
const [a, c] = artifacts;
assert.deepEqual(a!.artifact.abi, comicArenaAbi);
const build = (x: typeof a) =>
  ({
    creation: x!.artifact.bytecode.object,
    runtime: x!.artifact.deployedBytecode.object,
    immutableRanges: Object.values(
      x!.artifact.deployedBytecode.immutableReferences ?? {}
    ).flat()
  }) as ComicDeployPackage["arena"];
const nonce = await client.getTransactionCount({ address: admin });
assert.equal(
  await client.getTransactionCount({ address: admin, blockTag: "pending" }),
  nonce,
  "Admin has pending transactions"
);
const data = encodeDeployData({
  abi: comicArenaAbi,
  bytecode: a!.artifact.bytecode.object,
  args: [config]
});
const estimate = await client.estimateGas({ account: admin, data, value: 0n });
const settings = { ...a!.artifact.metadata.settings };
delete settings.compilationTarget;
const source =
  JSON.stringify(
    {
      language: "Solidity",
      sources: a!.sources,
      settings: {
        ...settings,
        outputSelection: {
          "*": {
            "*": ["abi", "evm.bytecode", "evm.deployedBytecode", "metadata"]
          }
        }
      }
    },
    null,
    2
  ) + "\n";
const arena = getContractAddress({ from: admin, nonce: BigInt(nonce) });
const plan: ComicDeployPackage = {
  version: "comic-arena-deployment/v1",
  chainId: 8453,
  preparedAt: new Date().toISOString(),
  config,
  rules: catalog.manifest,
  arena: build(a),
  comics: build(c),
  transaction: {
    from: admin,
    nonce,
    data,
    value: "0",
    gas: String((estimate * 125n + 99n) / 100n)
  },
  addresses: { arena, comics: getContractAddress({ from: arena, nonce: 1n }) },
  sourceSha256: sha256(source)
};
assert.equal(`0x${sha256(canonicalJson(plan.rules))}`, config.rulesHash);
assertPackage(plan);
await mkdir(output, { recursive: true });
await writeFile(join(output, "solc-standard-input.json"), source);
const raw = JSON.stringify(plan, null, 2) + "\n";
await writeFile(join(output, "deployment.json"), raw);
console.log(
  JSON.stringify({
    packageSha256: sha256(raw),
    admin,
    nonce,
    addresses: plan.addresses,
    estimatedGas: String(estimate),
    rulesHash: config.rulesHash
  })
);
