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
