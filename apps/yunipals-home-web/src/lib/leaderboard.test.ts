import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { leaderboardCategory, leaderboardQuery } from "@/lib/leaderboard";
import { fetchExomonOwnerStats } from "@/lib/solanaIndexer";
import {
  fetchLeaderboard,
  fetchLeaderboardDefinitions,
  fetchOwnerLeaderboard
} from "@/lib/yunipalsIndexer";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("the leaderboard opens on Base, and OG links keep the OG rankings", () => {
  for (const query of [
    "",
    "category=base",
    "chain=base",
    "metric=base-score",
    "metric=total-rarity",
    "category=other"
  ]) {
    assert.equal(
      leaderboardCategory(new URLSearchParams(query)),
      "base",
      query
    );
  }
  for (const query of [
    "category=og",
    "chain=solana",
    "chain=ethereum",
    "chain=polygon",
    "chain=bnb",
    "category=og&chain=base"
  ]) {
    assert.equal(leaderboardCategory(new URLSearchParams(query)), "og", query);
  }
});

test("OG consumers reject legacy API responses instead of displaying the wrong population", async () => {
  globalThis.fetch = async () => Response.json({ items: [], owner: "sample" });
  const scope = leaderboardQuery("og");
  for (const request of [
    () => fetchLeaderboardDefinitions(scope),
    () => fetchLeaderboard("collector-score", scope),
    () => fetchOwnerLeaderboard(`0x${"a".repeat(40)}`, scope),
    () => fetchExomonOwnerStats("1".repeat(32))
  ]) {
    await assert.rejects(request, {
      status: 503,
      code: "og_leaderboard_unavailable"
    });
  }
});

test("OG requests use the combined API while Base keeps its isolated chain scope", async () => {
  const requests: URL[] = [];
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    requests.push(url);
    return Response.json(
      url.searchParams.get("category") === "og"
        ? { category: "og", items: [] }
        : { chain: "base", items: [] }
    );
  };
  await fetchLeaderboard("collector-score", leaderboardQuery("og"));
  await fetchExomonOwnerStats("1".repeat(32));
  await fetchLeaderboard("collector-score", leaderboardQuery("base"));
  assert.deepEqual(
    requests.map((url) => url.search),
    ["?category=og", "?category=og", "?chain=base"]
  );
});
