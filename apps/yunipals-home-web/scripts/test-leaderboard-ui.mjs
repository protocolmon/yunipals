import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://127.0.0.1:5177" },
    playwright: { type: "string", default: process.env.PLAYWRIGHT_MODULE },
    chromium: { type: "string", default: process.env.CHROMIUM_EXECUTABLE }
  }
});
const app = new URL(values.url);
assert.ok(
  app.protocol === "http:" && ["localhost", "127.0.0.1"].includes(app.hostname)
);
const { chromium } = await import(
  values.playwright ? pathToFileURL(values.playwright).href : "playwright-core"
);
const browser = await chromium.launch({
  executablePath: values.chromium,
  args: ["--no-sandbox"]
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const wallet = "0x000000000000000000000000000000000000000c";
const otherWallet = "0x000000000000000000000000000000000000000d";
const profile = {
  owner: wallet,
  ensName: null,
  ownerInput: wallet,
  ownerName: null,
  resolvedAddresses: { base: wallet },
  collectorScore: "12345",
  collectorScoreRank: 1234,
  totalRarity: "2345.6",
  totalRarityRank: 234,
  monsterCount: 42,
  monsterCountRank: 34,
  uniqueTypes: 12,
  uniqueTypesRank: 4,
  specialCount: 3,
  specialCountRank: 5,
  glitterCount: 0,
  glitterCountRank: 6,
  scoreVersion: "fixture-v1",
  updatedAt: "2026-01-01T00:00:00.000Z"
};
const metrics = [
  ["collector-score", "Collector score", 1234, "12,345"],
  ["total-rarity", "Total rarity", 234, "2,345.6"],
  ["monster-count", "Monster count", 34, "42"],
  ["unique-types", "Unique types", 4, "12"],
  ["special-count", "Special count", 5, "3"],
  ["glitter-count", "Glitter count", 6, "0"]
];
const baseProfile = {
  ...profile,
  scoreVersion: "base-score-v3.1",
  collectorScore: "987.4321",
  collectorScoreRank: 37,
  monsterCount: 7,
  uniqueTypes: 4
};
let basePersonalStatus = 200;
const baseRequests = [];
let personalStatus = 200;
let listed = false;
let personalRequests = 0;
let fusionRequests = 0;
const errors = [];
page.on("request", (request) => {
  if (new URL(request.url()).pathname.includes("/v1/evolution/collection"))
    fusionRequests++;
});
page.on("pageerror", (error) => errors.push(error.message));
await page.route("**/*", async (route) => {
  const url = new URL(route.request().url());
  if (
    url.pathname.startsWith("/__fixtures/") &&
    ["localhost", "127.0.0.1"].includes(url.hostname)
  ) {
    url.host = app.host;
    if (
      url.searchParams.get("chain") === "base" &&
      url.pathname.includes("leaderboard")
    ) {
      baseRequests.push(url);
      if (/\/owners\/[^/]+\/leaderboard$/.test(url.pathname)) {
        return route.fulfill({
          status: basePersonalStatus,
          json:
            basePersonalStatus === 200 ? baseProfile : { error: "unavailable" }
        });
      }
      if (url.pathname.endsWith("/leaderboards")) {
        return route.fulfill({
          json: {
            chain: "base",
            wallets: 321,
            updatedAt: profile.updatedAt,
            collectorScore: {
              version: baseProfile.scoreVersion,
              formula:
                "25*sqrt(variantRarity + 0.05*completedSetRarity) + 50*sqrt(variants) + 500*uniqueTypes + 750*sqrt(specialVariants) + 250*sqrt(glitterVariants) + 25*completedSlots + min(10000, fusionBonus)"
            },
            items: metrics.map(([slug, label]) => ({ slug, label }))
          }
        });
      }
      assert.ok(
        metrics.some(([metric]) =>
          url.pathname.endsWith(`/leaderboards/${metric}`)
        )
      );
      const cursor = url.searchParams.get("cursor");
      assert.ok(cursor === null || cursor === "base-next");
      const baseEntry = (suffix, rank) => ({
        ...baseProfile,
        owner: `0x${suffix.padStart(40, "0")}`,
        ensName: `base-${suffix}.eth`,
        rank,
        score: rank === 1 ? "5000" : "4000"
      });
      return route.fulfill({
        json: {
          chain: "base",
          metric: "collector-score",
          label: "Base Score",
          scoreVersion: baseProfile.scoreVersion,
          items: cursor
            ? [baseEntry("3", 2)]
            : [baseEntry("1", 1), baseEntry("2", 1)],
          nextCursor: cursor ? null : "base-next",
          updatedAt: profile.updatedAt
        }
      });
    }
    if (/\/owners\/[^/]+\/leaderboard$/.test(url.pathname)) {
      personalRequests++;
      return route.fulfill({
        status: personalStatus,
        json:
          personalStatus === 200
            ? { ...profile, category: "og" }
            : { error: "unavailable", message: "Sample rank unavailable" }
      });
    }
    if (url.pathname.includes("leaderboard")) {
      assert.equal(
        url.searchParams.get("category"),
        "og",
        "OG reads use the combined server category"
      );
      assert.equal(url.searchParams.has("chain"), false);
    }
    if (listed && url.pathname.endsWith("/leaderboards/collector-score")) {
      return route.fulfill({
        json: {
          category: "og",
          metric: "collector-score",
          label: "Collector score",
          chain: null,
          scoreVersion: "fixture-v1",
          items: [{ ...profile, rank: 1234, score: profile.collectorScore }],
          nextCursor: null,
          updatedAt: profile.updatedAt
        }
      });
    }
    return route.fulfill({ response: await route.fetch({ url: url.href }) });
  }
  return url.origin === app.origin ? route.continue() : route.abort();
});
async function connect(address) {
  await page.evaluate(async (address) => {
    const { walletConfig } = await import("/src/lib/wallet.ts");
    walletConfig.setState({
      ...walletConfig.state,
      status: address ? "connected" : "disconnected",
      current: address ? "fixture" : null,
      connections: new Map(
        address
          ? [
              [
                "fixture",
                {
                  accounts: [address],
                  chainId: 1,
                  connector: {
                    id: "fixture",
                    name: "Fixture",
                    type: "mock",
                    uid: "fixture",
                    getProvider: async () => ({})
                  }
                }
              ]
            ]
          : []
      )
    });
  }, address);
}
const position = page.getByRole("region", {
  name: "Your leaderboard position"
});
const baseOnly = page.getByRole("switch", { name: "Base only", exact: true });
const more = page.getByRole("button", {
  name: "More Leaderboard metric",
  exact: true
});
// Picks a score kind from the tabs, or from behind More when the tabs
// don't all fit.
async function chooseMetric(label) {
  const tab = page.getByRole("button", { name: label, exact: true });
  if (!(await tab.isVisible())) {
    await more.click();
    assert.equal(await more.getAttribute("aria-expanded"), "true");
  }
  await tab.click();
  // The chosen kind is pressed and in view in the row of tabs.
  await page
    .getByRole("group", { name: "Leaderboard metric", exact: true })
    .getByRole("button", { name: label, exact: true, pressed: true })
    .waitFor();
  if (await more.count())
    assert.equal(await more.getAttribute("aria-expanded"), "false");
}
try {
  await page.goto(`${app.origin}/collector/${wallet}?edition=og`);
  const browse = page.getByRole("button", { name: "Browse only", exact: true });
  if (await browse.isVisible()) await browse.click();
  await page.locator("main article").first().waitFor();
  await connect(wallet);
  await page
    .getByRole("heading", { name: "Your OG Collection", exact: true })
    .first()
    .waitFor();
  assert.equal(await page.getByText("My rankings", { exact: true }).count(), 0);
  assert.equal(await page.locator("main summary").count(), 0);
  assert.equal(personalRequests, 0, "Collection does not fetch rankings");
  await page
    .getByRole("link", { name: "Leaderboard", exact: true })
    .first()
    .click();
  // The leaderboard opens on the Base rankings; the switch turns to OG.
  await baseOnly.waitFor();
  assert.equal(await baseOnly.getAttribute("aria-checked"), "true");
  assert.equal(new URL(page.url()).search, "");
  await position.getByLabel("Rank 37", { exact: true }).waitFor();
  await baseOnly.click();
  assert.equal(await baseOnly.getAttribute("aria-checked"), "false");
  assert.equal(new URL(page.url()).searchParams.get("category"), "og");
  await page.locator('a[href^="/collector/solana/"]').first().waitFor();
  assert.equal(
    await page.getByText("Exomon · Solana", { exact: true }).count(),
    0
  );
  assert.equal(
    await page.getByRole("button", { name: "Base Score", exact: true }).count(),
    0
  );
  // This test blocks the web font, so in the wider fallback font some
  // score kinds may sit behind More even on a wide screen.
  for (const [, label, rank, score] of metrics) {
    await chooseMetric(label);
    await position.getByLabel(`Rank ${rank}`, { exact: true }).waitFor();
    await position.getByText(score, { exact: true }).waitFor();
    assert.equal(await page.getByText("You", { exact: true }).count(), 1);
  }
  await page
    .getByRole("button", { name: "Collector score", exact: true })
    .click();
  await position.getByLabel("Rank 1234", { exact: true }).waitFor();
  await page.setViewportSize({ width: 320, height: 844 });
  await position.scrollIntoViewIfNeeded();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth
    ),
    false
  );
  await page.keyboard.press("Tab");
  await position.getByRole("link").focus();
  assert.equal(
    await position
      .getByRole("link")
      .evaluate((el) => el.matches(":focus-visible")),
    true
  );
  console.log(
    "Collection has no rank panel/request; all six metrics, off-page position and mobile keyboard row pass."
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByRole("button", { name: "Collector score", exact: true })
    .click();
  listed = true;
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await position.waitFor({ state: "detached" });
  assert.equal(await page.getByText("You", { exact: true }).count(), 1);
  console.log(
    "Loaded personal row is highlighted once without a duplicate pinned row."
  );
  listed = false;
  personalStatus = 404;
  await connect(otherWallet);
  await page.getByText("You’re not ranked yet", { exact: true }).waitFor();
  assert.equal(await page.getByText("You", { exact: true }).count(), 0);
  personalStatus = 503;
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await page
    .getByText("Your rank is temporarily unavailable", { exact: true })
    .waitFor();
  personalStatus = 200;
  profile.owner = otherWallet;
  await page
    .getByRole("button", { name: "Retry your rank", exact: true })
    .click();
  await position.getByText("You", { exact: true }).waitFor();
  assert.equal(
    await position.getByRole("link").getAttribute("href"),
    `/collector/${otherWallet}?edition=og`
  );
  await connect(null);
  await position.waitFor({ state: "detached" });
  assert.equal(await page.getByText("You", { exact: true }).count(), 0);
  await page.goto(`${app.origin}/collector/${wallet}?edition=tcg`);
  await page
    .getByRole("searchbox", { name: "Search your TCG collection" })
    .waitFor();
  assert.equal(
    await page.getByRole("heading", { name: "Fusions in this wallet" }).count(),
    0
  );
  assert.equal(fusionRequests, 0);
  assert.equal(
    await page.getByRole("region", { name: "Base Score summary" }).count(),
    0
  );
  // Base is an independent server scope, including the connected wallet,
  // definitions, pagination, refreshes and collector links.
  await page.goto(`${app.origin}/leaderboard`);
  await connect(wallet);
  assert.equal(await baseOnly.getAttribute("aria-checked"), "true");
  await position.getByLabel("Rank 37", { exact: true }).waitFor();
  await position.getByText("987", { exact: true }).waitFor();
  await position
    .getByText("7 Base monsters · 4 Base types", { exact: true })
    .waitFor();
  await page.getByText("321", { exact: true }).waitFor();
  await page.getByText("base-score-v3.1", { exact: true }).waitFor();
  await page.getByText(/Each distinct trait combination counts once/).waitFor();
  await page.getByText("Set bonuses, Fusion bonus and formula").click();
  await page.getByText(/25 points per required slot/).waitFor();
  await page.getByText(/5% of the original rarity/).waitFor();
  await page.getByText(/2× to 4× weight/).waitFor();
  await page.getByText(/capped at 10,000 points per wallet/).waitFor();
  assert.equal(await page.getByText(/up to 2,500 points/).count(), 0);
  await page
    .getByText(/25\*sqrt\(variantRarity \+ 0\.05\*completedSetRarity\)/)
    .waitFor();
  await page.getByText(/Each new type adds 500 points/).waitFor();
  const freshness = page
    .getByText("Published rankings", { exact: true })
    .locator("..");
  assert.match(await freshness.innerText(), /2026/);
  assert.match(await freshness.innerText(), /latest published rankings/);
  assert.equal(await page.getByText("60 seconds", { exact: true }).count(), 0);
  assert.equal(await page.getByLabel("Rank 1", { exact: true }).count(), 2);
  assert.equal(
    await position.getByRole("link").getAttribute("href"),
    `/collector/${wallet}?edition=airdrop`
  );
  await page.getByRole("button", { name: "Load 50 more", exact: true }).click();
  await page.getByText("base-3.eth", { exact: true }).waitFor();
  assert.ok(
    baseRequests.some((url) => url.searchParams.get("cursor") === "base-next")
  );
  const requestCount = baseRequests.length;
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await page
    .getByText("base-3.eth", { exact: true })
    .waitFor({ state: "detached" });
  await position.getByLabel("Rank 37", { exact: true }).waitFor();
  assert.ok(baseRequests.length > requestCount);
  await baseOnly.click();
  await position.getByLabel("Rank 1234", { exact: true }).waitFor();
  await position.getByText("12,345", { exact: true }).waitFor();
  await page.goBack();
  await position.getByLabel("Rank 37", { exact: true }).waitFor();
  await page.setViewportSize({ width: 320, height: 844 });
  assert.equal(await baseOnly.getAttribute("aria-checked"), "true");
  // On a phone the score kinds that don't fit move behind More.
  await more.waitFor();
  await more.click();
  await page.keyboard.press("Escape");
  assert.equal(await more.getAttribute("aria-expanded"), "false");
  assert.equal(
    await more.evaluate((button) => button === document.activeElement),
    true,
    "Escape returns focus to More"
  );
  await more.click();
  await page.mouse.click(5, 5);
  assert.equal(await more.getAttribute("aria-expanded"), "false");
  await chooseMetric("Monster count");
  await position.getByText("7", { exact: true }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get("category"), "base");
  await chooseMetric("Base Score");
  await position.getByLabel("Rank 37", { exact: true }).waitFor();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth
    ),
    false
  );
  await chooseMetric("Glitter count");
  await chooseMetric("Total rarity");
  await baseOnly.click();
  assert.equal(new URL(page.url()).searchParams.get("metric"), "total-rarity");
  assert.equal(new URL(page.url()).searchParams.get("category"), "og");
  await baseOnly.click();
  assert.equal(new URL(page.url()).searchParams.get("metric"), "total-rarity");
  assert.equal(new URL(page.url()).searchParams.get("category"), "base");
  await chooseMetric("Base Score");
  await position.getByLabel("Rank 37", { exact: true }).waitFor();
  await position.getByRole("link").click();
  const summary = page.getByRole("region", { name: "Base Score summary" });
  await summary.getByText("Base Rank #37", { exact: true }).waitFor();
  await summary.getByText("987", { exact: true }).waitFor();
  await summary.getByText(/10,000 bonus points per wallet/).waitFor();
  await summary
    .getByText(/Each distinct Base OG variant counts once/)
    .waitFor();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth
    ),
    false
  );
  basePersonalStatus = 404;
  await summary.getByRole("button", { name: "Refresh Base Score" }).click();
  await summary.getByText("Unranked", { exact: true }).waitFor();
  await summary.getByText("0", { exact: true }).waitFor();
  basePersonalStatus = 503;
  await summary.getByRole("button", { name: "Refresh Base Score" }).click();
  await summary
    .getByText("Base Score is temporarily unavailable. Try refreshing.")
    .waitFor();
  assert.equal(await summary.getByText("Unranked", { exact: true }).count(), 0);
  basePersonalStatus = 200;
  baseProfile.collectorScore = "1500";
  baseProfile.collectorScoreRank = 28;
  await summary.getByRole("button", { name: "Refresh Base Score" }).click();
  await summary.getByText("Base Rank #28", { exact: true }).waitFor();
  await summary.getByText("1,500", { exact: true }).waitFor();
  await summary.getByRole("link", { name: "Base leaderboard" }).click();
  await position.getByLabel("Rank 28", { exact: true }).waitFor();
  basePersonalStatus = 404;
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await page.getByText("Base Score 0 · Unranked", { exact: true }).waitFor();
  basePersonalStatus = 503;
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await page
    .getByText("Your rank is temporarily unavailable", { exact: true })
    .waitFor();
  basePersonalStatus = 200;
  await page
    .getByRole("button", { name: "Retry your rank", exact: true })
    .click();
  await position.getByLabel("Rank 28", { exact: true }).waitFor();
  await page.goto(
    `${app.origin}/leaderboard?metric=collector-score&chain=base`
  );
  await page
    .getByRole("heading", { name: "Base Score", exact: true })
    .waitFor();
  await page.getByText("base-1.eth", { exact: true }).waitFor();
  console.log(
    "Base score, ties, scoped pagination/refresh, cache isolation, browser history, mobile selection, collector links and 404/error/recovery pass."
  );
  await page.goto(`${app.origin}/leaderboard?metric=base-score`);
  await page
    .getByRole("heading", { name: "Base Score", exact: true })
    .waitFor();
  await page.goto(`${app.origin}/leaderboard?chain=solana`);
  await page.locator('a[href^="/collector/solana/"]').first().waitFor();
  assert.equal(await baseOnly.getAttribute("aria-checked"), "false");
  const solanaLink = page.locator('a[href^="/collector/solana/"]').first();
  const solanaHref = await solanaLink.getAttribute("href");
  await solanaLink.click();
  assert.equal(new URL(page.url()).pathname, solanaHref);
  await page
    .getByRole("link", { name: "Yunipals OG leaderboard →", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Collector score", exact: true })
    .waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Wallet change, unranked, transient failure/retry, disconnect and TCG without fusion gallery pass."
  );
} finally {
  await browser.close();
}
