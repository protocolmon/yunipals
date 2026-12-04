import { z } from "zod";
import { boosterIdentity } from "@protopals/yunipals-market-core/boosters";
import {
  confirmedBoosterRequestState,
  type BoosterCreatedRequest,
  type BoosterRequestState
} from "@/lib/boosterReveal";

const uint = z
  .string()
  .regex(/^(0|[1-9][0-9]{0,77})$/)
  .refine((v) => BigInt(v) < 2n ** 256n);
const address = z
  .string()
  .regex(/^0x[0-9a-f]{40}$/i)
  .transform((v) => v.toLowerCase());
const hash = z
  .string()
  .regex(/^0x[0-9a-f]{64}$/i)
  .transform((v) => v.toLowerCase());
const snapshot = z.object({
  chainId: z.literal(8453),
  enabled: z.literal(true),
  engine: address,
  collection: address,
  indexedBlock: uint
});
const request = z.object({
  id: z.string(),
  engine: address,
  requestId: uint,
  originalKey: z.string(),
  payer: address,
  paid: uint,
  ruleHash: hash,
  quantity: z.number().int().min(1).max(32),
  opening: z.boolean(),
  status: z.enum(["pending", "seeded", "completed", "forfeited"]),
  transactionHash: hash
});
const transactionRequest = request.extend({
  packTypeId: uint,
  blockNumber: uint,
  blockHash: hash,
  logIndex: z.number().int().nonnegative()
});
type Deployment = { engine: string; monsters: string };
function assert(value: unknown): asserts value {
  if (!value)
    throw new Error("Indexed opening details do not match this pack.");
}
function checkSnapshot(
  value: z.infer<typeof snapshot>,
  deployment: Deployment
) {
  assert(
    value.engine === deployment.engine.toLowerCase() &&
      value.collection === deployment.monsters.toLowerCase()
  );
}
function stateFor(
  item: z.infer<typeof request>,
  deployment: Deployment
): BoosterRequestState {
  const originalId = item.originalKey.split(":").at(-1)!;
  uint.parse(originalId);
  assert(
    item.engine === deployment.engine.toLowerCase() &&
      item.id === boosterIdentity(deployment.engine, item.requestId) &&
      item.originalKey === boosterIdentity(deployment.monsters, originalId) &&
      (!item.opening || item.quantity === 1)
  );
  return {
    originalId: BigInt(originalId),
    payer: item.payer,
    paid: BigInt(item.paid),
    ruleHash: item.ruleHash,
    quantity: item.quantity,
    opening: item.opening,
    status:
      ["pending", "seeded", "completed", "forfeited"].indexOf(item.status) + 1
  };
}
export function indexedBoosterRequest(
  value: unknown,
  deployment: Deployment,
  id: string,
  created?: BoosterCreatedRequest
) {
  if (value === null) return null;
  const response = snapshot.extend({ item: request }).parse(value);
  checkSnapshot(response, deployment);
  assert(response.item.requestId === id);
  const state = stateFor(response.item, deployment);
  if (created) {
    assert(
      response.item.transactionHash === created.transactionHash.toLowerCase()
    );
    confirmedBoosterRequestState(state, created);
  }
  return state;
}
export function indexedBoosterTransaction(
  value: unknown,
  deployment: Deployment,
  transactionHash: string
) {
  if (value === null) return null;
  const response = snapshot
    .extend({ items: z.array(transactionRequest).min(1).max(100) })
    .parse(value);
  checkSnapshot(response, deployment);
  const items = response.items;
  assert(
    new Set(items.map((item) => item.requestId)).size === items.length &&
      new Set(items.map((item) => item.logIndex)).size === items.length &&
      new Set(items.map((item) => item.blockHash)).size === 1 &&
      new Set(items.map((item) => item.blockNumber)).size === 1
  );
  const states = items.map((item) => {
    assert(
      item.transactionHash === transactionHash.toLowerCase() &&
        BigInt(item.blockNumber) <= BigInt(response.indexedBlock)
    );
    return stateFor(item, deployment);
  });
  const requests: BoosterCreatedRequest[] = items.map((item, index) => ({
    requestId: item.requestId,
    originalId: states[index].originalId.toString(),
    packTypeId: item.packTypeId,
    payer: item.payer,
    quantity: item.quantity,
    opening: item.opening,
    paid: item.paid,
    ruleHash: item.ruleHash,
    transactionHash: item.transactionHash,
    blockHash: item.blockHash,
    logIndex: item.logIndex
  }));
  return { requests, states };
}
export function boosterOpeningProgress(
  states: readonly (BoosterRequestState | null)[]
) {
  const completed = states.filter((state) => state?.status === 3).length;
  const forfeited = states.filter((state) => state?.status === 4).length;
  const status = states.some((state) => !state)
    ? "Syncing your opening"
    : completed === states.length
      ? "Revealed"
      : forfeited === states.length
        ? "Forfeited"
        : completed + forfeited === states.length
          ? "Partly revealed"
          : states.some((state) => state?.status === 2)
            ? "Ready for recovery"
            : "Awaiting randomness";
  return { completed, forfeited, status };
}
