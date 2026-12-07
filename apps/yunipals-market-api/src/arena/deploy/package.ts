import { createHash } from "node:crypto";
import {
  encodeDeployData,
  getContractAddress,
  keccak256,
  type Address,
  type Hex
} from "viem";
import { comicArenaAbi } from "@protopals/yunipals-market-core/comicArenaAbi";

export type ComicDeployConfig = {
  admin: Address;
  lobbyOperator: Address;
  admissionSigner: Address;
  referee: Address;
  treasury: Address;
  islands: Address;
  vrfWrapper: Address;
  paymentToken: Address;
  rulesHash: Hex;
  joinWindow: number;
  strategyWindow: number;
  resolutionWindow: number;
};
export type ContractBuild = {
  creation: Hex;
  runtime: Hex;
  immutableRanges: { start: number; length: number }[];
};
export type ComicDeployPackage = {
  version: "comic-arena-deployment/v1";
  chainId: 8453;
  preparedAt: string;
  config: ComicDeployConfig;
  rules: unknown;
  arena: ContractBuild;
  comics: ContractBuild;
  transaction: {
    from: Address;
    nonce: number;
    data: Hex;
    value: "0";
    gas: string;
  };
  addresses: { arena: Address; comics: Address };
  sourceSha256: string;
};
export const sha256 = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
export function maskedRuntime(
  code: Hex,
  ranges: ContractBuild["immutableRanges"]
) {
  const bytes = Buffer.from(code.slice(2), "hex");
  const used = new Set<number>();
  for (const { start, length } of ranges) {
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(length) ||
      start < 0 ||
      length < 1 ||
      start + length > bytes.length
    )
      throw Error("Invalid immutable ranges");
    for (let i = start; i < start + length; i++) {
      if (used.has(i)) throw Error("Overlapping immutable ranges");
      used.add(i);
      bytes[i] = 0;
    }
  }
  return keccak256(bytes);
}
export function assertPackage(plan: ComicDeployPackage) {
  const c = plan.config,
    t = plan.transaction;
  if (
    plan.version !== "comic-arena-deployment/v1" ||
    plan.chainId !== 8453 ||
    !Number.isSafeInteger(t.nonce) ||
    t.nonce < 0 ||
    t.value !== "0" ||
    t.from.toLowerCase() !== c.admin.toLowerCase()
  )
    throw Error("Invalid deployment package");
  if (
    c.joinWindow !== 604800 ||
    c.strategyWindow !== 86400 ||
    c.resolutionWindow !== 86400
  )
    throw Error("Unexpected battle windows");
  if (
    encodeDeployData({
      abi: comicArenaAbi,
      bytecode: plan.arena.creation,
      args: [c]
    }) !== t.data
  )
    throw Error("Deployment calldata differs from reviewed configuration");
  const arena = getContractAddress({ from: t.from, nonce: BigInt(t.nonce) });
  if (
    arena.toLowerCase() !== plan.addresses.arena.toLowerCase() ||
    getContractAddress({ from: arena, nonce: 1n }).toLowerCase() !==
      plan.addresses.comics.toLowerCase()
  )
    throw Error("Deployment address predictions differ");
  for (const build of [plan.arena, plan.comics])
    maskedRuntime(build.runtime, build.immutableRanges);
}
