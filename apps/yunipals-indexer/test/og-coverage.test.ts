import { afterEach, describe, expect, it, vi } from "vitest";
import { collectionSlugs } from "../lib/constants.js";
import {
  covered,
  createOgScanPolicy,
  ogHistory,
  OG_AUDIT_INTERVAL_MS
} from "../lib/metadata/og-coverage.js";
import { boundedUriResolver } from "../lib/metadata/uri-audit.js";

const { mints, lastMint } = ogHistory.base;
const complete = { mints, lastMint, published: mints, missing: 0 };
function ready(height = Number(lastMint), verified = 1) {
  return {
    ready: true,
    blocked: [],
    collections: [
      {
        collection: "base",
        checkpoint_block: String(height),
        verified_at: new Date(verified)
      }
    ]
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("OG archive discovery", () => {
  it.each(collectionSlugs)(
    "counts burned mints and only explicit source gaps on %s",
    (collection) => {
      const expected = ogHistory[collection];
      const result = {
        ...expected,
        published: expected.mints - expected.missing
      };
      expect(covered(collection, result)).toBe(true);
      expect(
        covered(collection, { ...result, missing: 0, published: result.mints })
      ).toBe(true);
      expect(
        covered(collection, { ...result, published: result.published - 1 })
      ).toBe(false);
      expect(
        covered(collection, {
          ...result,
          published: result.published - 1,
          missing: result.missing + 1
        })
      ).toBe(false);
      expect(
        covered(collection, {
          ...result,
          mints: result.mints + 1,
          published: result.published + 1
        })
      ).toBe(false);
      expect(
        covered(collection, { ...result, lastMint: result.lastMint - 1 })
      ).toBe(false);
    }
  );

  it("keeps scanning a new index and a partial restore, then checks again daily", async () => {
    vi.useFakeTimers();
    const inspect = vi
      .fn()
      .mockResolvedValueOnce({ ...complete, published: 0 })
      .mockResolvedValue(complete);
    const scan = createOgScanPolicy(inspect);
    expect(await scan("base", "a", ready(lastMint - 1))).toBe(true);
    expect(inspect).not.toHaveBeenCalled();
    expect(await scan("base", "a", ready())).toBe(true);
    vi.advanceTimersByTime(15 * 60 * 1000);
    expect(await scan("base", "a", ready())).toBe(false);
    vi.advanceTimersByTime(OG_AUDIT_INTERVAL_MS - 1);
    expect(await scan("base", "a", ready())).toBe(false);
    expect(inspect).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1);
    inspect.mockResolvedValueOnce({ ...complete, mints: mints + 1 });
    expect(await scan("base", "a", ready())).toBe(true);
    expect(inspect).toHaveBeenCalledTimes(3);
  });

  it("invalidates proof on recovery, release change, rollback and restart", async () => {
    const inspect = vi.fn().mockResolvedValue(complete);
    const scan = createOgScanPolicy(inspect);
    expect(await scan("base", "a", ready())).toBe(false);
    expect(await scan("base", "a", ready(lastMint, 2))).toBe(false);
    expect(await scan("base", "b", ready(lastMint, 2))).toBe(false);
    expect(await scan("base", "b", ready(lastMint - 1, 2))).toBe(true);
    expect(await scan("base", "b", ready(lastMint, 2))).toBe(false);
    expect(await createOgScanPolicy(inspect)("base", "b", ready())).toBe(false);
    expect(inspect).toHaveBeenCalledTimes(5);
  });

  it("falls back to normal discovery on a failed coverage read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const scan = createOgScanPolicy(
      vi.fn().mockRejectedValue(new Error("timeout"))
    );
    expect(await scan("base", "a", ready())).toBe(true);
  });

  it("bounds a stalled tokenURI read without leaving timers on success", async () => {
    vi.useFakeTimers();
    const resolver = boundedUriResolver(
      vi
        .fn()
        .mockReturnValueOnce(new Promise(() => {}))
        .mockResolvedValue("uri"),
      100
    );
    const timeout = expect(resolver("base", "1")).rejects.toThrow(
      "token_uri_timeout"
    );
    await vi.advanceTimersByTimeAsync(100);
    await timeout;
    expect(await resolver("base", "2")).toBe("uri");
    expect(vi.getTimerCount()).toBe(0);
  });
});
