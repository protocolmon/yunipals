import { describe, expect, it, vi } from "vitest";
import type { PublicClient } from "viem";
import { PortalChain } from "../lib/portals/chain.js";

const address = "0x1111111111111111111111111111111111111111";

describe("historical portal matching", () => {
  it.each([
    ["legacy matching admission", 100n, 11n, true],
    ["current matching admission", 200n, 22n, true],
    ["random admission", 200n, 0n, false],
    ["unallocated request", 0n, 0n, false]
  ])(
    "recognizes %s from its recorded admission",
    async (_, acceptedAt, roundId, expected) => {
      // Legacy requests have no populated portalMatch mapping. Never infer a
      // match from today's portal traits or from the card's current owner.
      const readContract = vi.fn(async ({ functionName }) => {
        if (functionName === "getRequest") return { acceptedAt, roundId };
        throw new Error(`Unexpected contract read: ${functionName}`);
      });
      const chain = new PortalChain(
        { readContract } as unknown as PublicClient,
        {
          chainId: 8453,
          grading: address,
          registry: address,
          collection: address,
          cards: address,
          usdc: address
        }
      );
      expect(await chain.matched(7n, 123n)).toBe(expected);
      expect(readContract).toHaveBeenCalledWith(
        expect.objectContaining({
          functionName: "getRequest",
          args: [7n],
          blockNumber: 123n
        })
      );
    }
  );

  it("does not turn a failed historical read into a non-match", async () => {
    const chain = new PortalChain(
      {
        readContract: vi.fn().mockRejectedValue(new Error("RPC unavailable"))
      } as unknown as PublicClient,
      {
        chainId: 8453,
        grading: address,
        registry: address,
        collection: address,
        cards: address,
        usdc: address
      }
    );
    await expect(chain.matched(7n, 123n)).rejects.toThrow("RPC unavailable");
  });
});

describe("card history reads", () => {
  it("overlaps ancestry with history and reuses the pinned admission witness", async () => {
    const request = { acceptedAt: 10n, roundId: 2n };
    const readContract = vi.fn(async ({ functionName }) => {
      switch (functionName) {
        case "provenance":
          return [1n, 14n, 2];
        case "cardFacts":
          return [0, 1n, true];
        case "historyCount":
          return 1n;
        case "pendingRequest":
          return 0n;
        case "historyAt":
          return 4n;
        case "getRequest":
          return request;
        case "getResult":
          return { scores: [80, 80, 80, 80] };
        case "completedBy":
          return address;
        case "baseArt":
          return { uri: "https://example.test/original.png" };
        default:
          throw new Error(`Unexpected read: ${functionName}`);
      }
    });
    const getBlock = vi.fn().mockResolvedValue({ number: 100n, hash: "0xabc" });
    const chain = new PortalChain(
      { readContract, getBlock } as unknown as PublicClient,
      {
        chainId: 8453,
        grading: address,
        registry: address,
        collection: address,
        cards: address,
        usdc: address
      }
    );
    let releaseAncestry!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseAncestry = resolve;
    });
    const ancestry = vi
      .spyOn(chain, "evolutionState")
      .mockImplementation(async () => {
        await gate;
        return null;
      });
    const reading = chain.card(14n);
    await vi.waitFor(() => {
      expect(ancestry).toHaveBeenCalledWith(14n, 100n);
      expect(
        readContract.mock.calls.some(
          ([call]) => call.functionName === "getResult"
        )
      ).toBe(true);
    });
    releaseAncestry();
    const card = await reading;
    expect(card.history[0].portalMatch).toBe(true);
    expect(
      readContract.mock.calls.filter(
        ([call]) => call.functionName === "getRequest"
      )
    ).toHaveLength(1);
    for (const [call] of readContract.mock.calls)
      expect(call).toMatchObject({ blockNumber: 100n });
    getBlock
      .mockResolvedValueOnce({ number: 100n, hash: "0xabc" })
      .mockResolvedValueOnce({ number: 100n, hash: "0xdef" });
    await expect(chain.card(14n)).rejects.toThrow(
      "Card history changed during read."
    );
  });
});
