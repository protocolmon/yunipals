import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { zeroAddress, type Address } from "viem";
import { EvolutionChain } from "../lib/evolution/chain.js";
import { crewAvailability } from "../lib/evolution/crewAvailability.js";
import { registerEvolutionRoutes } from "../lib/evolution/routes.js";
import type { EvolutionRuntime } from "../lib/evolution/runtime.js";
import type { FusionCandidate } from "@protopals/yunipals-market-core/serums";

const day = 20000;
const owner = `0x${"2".repeat(40)}`;
const hash = `0x${"1".repeat(64)}`;
const rules = { day, color: 1, monsterType: 3 };
const card = (id: number, mask: number, newborn = false): FusionCandidate => ({
  tokenId: String(id),
  level: 0,
  sources: [
    {
      tokenId: String(id),
      originalTokenId: "1",
      sequence: 0,
      packTypeId: "1",
      variantId: 1,
      isOriginal: false,
      glitter: 0,
      color: mask & 1 ? 1 : 2,
      horn: mask & 2 ? 2 : 1,
      monsterType: mask & 4 ? 3 : 4,
      mintedAt: (day - (newborn ? 0 : 1)) * 86400 + 1
    }
  ]
});

describe("crew availability", () => {
  it("requires distinct cards, correct slots and an actual newborn base card", () => {
    const check = crewAvailability(rules);
    check.add(card(1, 7, true));
    check.add(card(1, 7, true));
    expect(check.result()).toEqual({
      canFormCrew: false,
      missingSlots: [],
      needsNewborn: false,
      needsDistinct: true
    });
    check.add(card(2, 1));
    expect(check.result().canFormCrew).toBe(false);
    check.add(card(3, 2));
    expect(check.result().canFormCrew).toBe(true);
    const fused = crewAvailability(rules);
    fused.add({ ...card(1, 1, true), level: 1 });
    fused.add(card(2, 2));
    fused.add(card(3, 4));
    expect(fused.result()).toEqual({
      canFormCrew: false,
      missingSlots: [],
      needsNewborn: true,
      needsDistinct: false
    });
  });
  it("does not treat an unrelated newborn or a newborn that cannot fit a distinct assignment as sufficient", () => {
    const check = crewAvailability(rules);
    [card(1, 1), card(2, 6), card(3, 1, true), card(4, 0, true)].forEach(
      check.add
    );
    expect(check.result().canFormCrew).toBe(false);
    const missing = crewAvailability(rules);
    [card(1, 1), card(2, 2), card(3, 0, true)].forEach(missing.add);
    expect(missing.result()).toEqual({
      canFormCrew: false,
      missingSlots: [2],
      needsNewborn: true,
      needsDistinct: true
    });
  });
  it("matches exhaustive assignments for every combination of three trait masks", () => {
    for (let a = 0; a < 8; a++)
      for (let b = 0; b < 8; b++)
        for (let c = 0; c < 8; c++) {
          const masks = [a, b, c];
          const check = crewAvailability(rules);
          masks.forEach((mask, i) => check.add(card(i + 1, mask, i === 0)));
          const possible = [0, 1, 2].some((i) =>
            [0, 1, 2].some((j) =>
              [0, 1, 2].some(
                (k) =>
                  i !== j &&
                  i !== k &&
                  j !== k &&
                  !!(masks[i] & 1) &&
                  !!(masks[j] & 2) &&
                  !!(masks[k] & 4)
              )
            )
          );
          expect(check.result().canFormCrew).toBe(possible);
        }
  });
});

describe("crew availability API", () => {
  function fixture(birthCoverage = false) {
    const cards = [card(1, 1), card(2, 2), card(3, 4, true)];
    const candidate = vi.fn(
      async (id: bigint): Promise<FusionCandidate | null> =>
        cards[Number(id) - 1] ?? null
    );
    const fullCard = vi.fn(() => {
      throw Error("Full card hydration must not run");
    });
    const db = {
      query: vi.fn(async (_sql: string, _params: unknown[]) => ({
        rows: cards.map((c) => ({ token: c.tokenId }))
      }))
    };
    const runtime = {
      store: { deployment: "fixture" },
      reader: {
        snapshot: async (fn: (db: unknown, ctx: unknown) => unknown) =>
          fn(db, {
            release: {
              manifest: {
                sources: birthCoverage
                  ? [
                      {
                        enabled: true,
                        address: owner,
                        events: ["CardFactsRecorded"]
                      }
                    ]
                  : []
              }
            },
            deployment: "fixture",
            schema: '"fixture"',
            cards: owner,
            ownershipSourceId: "boosters:boostermonsters",
            adventures: owner,
            block: 100n,
            hash,
            timestamp: day * 86400 + 100
          })
      },
      chain: {
        crewCandidate: candidate,
        card: fullCard,
        client: {
          getBlock: async () => ({
            number: 100n,
            hash,
            timestamp: BigInt(day * 86400 + 100)
          }),
          readContract: async ({ functionName }: { functionName: string }) =>
            functionName === "crewMode" ? true : [1n, 1, 3, true]
        }
      }
    } as unknown as EvolutionRuntime;
    const app = new Hono();
    registerEvolutionRoutes(app, {
      enabled: () => true,
      runtime: async () => runtime
    });
    return { app, cards, candidate, fullCard, db };
  }
  it("returns missing requirements without loading artwork/history or full wallet pages", async () => {
    const f = fixture();
    f.cards.pop();
    const res = await f.app.request(
      `/v1/evolution/crew/availability?owner=${owner}&day=${day}`
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      canFormCrew: false,
      missingSlots: [2],
      needsNewborn: true,
      day
    });
    expect(f.fullCard).not.toHaveBeenCalled();
    expect(f.candidate).toHaveBeenCalledWith(1n, 100n, day * 86400 + 100);
    expect(f.db.query.mock.calls[0][1]).toEqual([
      owner,
      "100",
      owner,
      "boosters:boostermonsters"
    ]);
  });
  it("reports a missing newborn from indexed facts without reading any cards", async () => {
    const f = fixture(true);
    f.db.query.mockImplementation(async (sql: string) => ({
      rows: sql.includes("CardFactsRecorded")
        ? []
        : f.cards.map((c) => ({ token: c.tokenId }))
    }));
    const response = await f.app.request(
      `/v1/evolution/crew/availability?owner=${owner}&day=${day}`
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      canFormCrew: false,
      needsNewborn: true,
      missingSlots: []
    });
    expect(f.candidate).not.toHaveBeenCalled();
    expect(f.fullCard).not.toHaveBeenCalled();
  });
  it("excludes unavailable cards and fails honestly on RPC errors or stale days", async () => {
    const f = fixture();
    f.candidate.mockResolvedValue(null);
    expect(
      await (
        await f.app.request(
          `/v1/evolution/crew/availability?owner=${owner}&day=${day}`
        )
      ).json()
    ).toMatchObject({ missingSlots: [0, 1, 2], canFormCrew: false });
    f.candidate.mockRejectedValue(new Error("RPC unavailable"));
    expect(
      (
        await f.app.request(
          `/v1/evolution/crew/availability?owner=${owner}&day=${day}`
        )
      ).status
    ).toBe(503);
    expect(
      (
        await f.app.request(
          `/v1/evolution/crew/availability?owner=${owner}&day=${day + 1}`
        )
      ).status
    ).toBe(409);
    expect(
      (
        await f.app.request(
          `/v1/evolution/crew/availability?owner=bad&day=${day}`
        )
      ).status
    ).toBe(400);
  });
  it("stops checking further cards as soon as a complete crew is proven", async () => {
    const f = fixture();
    for (let i = 4; i <= 30; i++) f.cards.push(card(i, 7));
    const res = await f.app.request(
      `/v1/evolution/crew/availability?owner=${owner}&day=${day}`
    );
    expect(await res.json()).toMatchObject({ canFormCrew: true });
    expect(f.candidate).toHaveBeenCalledTimes(12);
  });
});

describe("lightweight crew candidate reads", () => {
  it("excludes grades, reservations, locks, cooldowns and every pending action before loading traits", async () => {
    let blocked = "";
    const readContract = vi.fn(
      async ({
        functionName,
        address
      }: {
        functionName: string;
        address: string;
      }) => {
        if (
          functionName === "hasCompletedGrade" ||
          functionName === "transferLocked"
        )
          return blocked === functionName;
        if (functionName === "cardReservation")
          return blocked === functionName ? owner : zeroAddress;
        if (functionName === "nextAdventureAt")
          return blocked === functionName ? 101n : 100n;
        if (functionName === "pendingRequest")
          return blocked === address ? 1n : 0n;
        throw Error("Unexpected full-card read: " + functionName);
      }
    );
    const addresses = [1, 2, 3, 4].map(
      (n) => `0x${String(n).repeat(40)}` as Address
    );
    const chain = new EvolutionChain(
      { readContract } as unknown as ConstructorParameters<
        typeof EvolutionChain
      >[0],
      addresses[0],
      addresses[1],
      addresses[2],
      addresses[3]
    );
    const sources = vi
      .spyOn(chain, "sources")
      .mockResolvedValue(card(1, 7, true).sources);
    for (const reason of [
      "hasCompletedGrade",
      "transferLocked",
      "cardReservation",
      "nextAdventureAt",
      ...addresses.slice(1)
    ]) {
      blocked = reason;
      expect(await chain.crewCandidate(1n, 100n, 100)).toBeNull();
    }
    expect(sources).not.toHaveBeenCalled();
    blocked = "";
    expect(await chain.crewCandidate(1n, 100n, 100)).toMatchObject({
      tokenId: "1",
      level: 0
    });
    expect(sources).toHaveBeenCalledWith(1n, 100n);
    expect(
      readContract.mock.calls.every(
        ([call]) =>
          (call as typeof call & { blockNumber: bigint }).blockNumber === 100n
      )
    ).toBe(true);
  });
});
