import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

// The home page, the site menu on a computer and a phone, and the old
// collection links that now lead to their own addresses, against the
// fixture server. It starts one itself unless `--url` names a running
// `pnpm dev:fixtures`.
const { values } = parseArgs({
  options: {
    url: { type: "string" },
    playwright: { type: "string", default: process.env.PLAYWRIGHT_MODULE },
    chromium: { type: "string", default: process.env.CHROMIUM_EXECUTABLE }
  }
});
let server;
if (!values.url) {
  const { createServer } = await import("vite");
  // Fixture mode answers the indexer and marketplace at this address.
  server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    mode: "fixtures",
    server: { host: "127.0.0.1", port: 5177, strictPort: true, hmr: false }
  });
  await server.listen();
}
const app = new URL(values.url ?? "http://127.0.0.1:5177");
assert.ok(["localhost", "127.0.0.1"].includes(app.hostname));
const { chromium } = await import(
  values.playwright ? pathToFileURL(values.playwright).href : "playwright-core"
);
const browser = await chromium.launch({
  executablePath: values.chromium,
  args: ["--no-sandbox"]
});
const errors = [];
const checks = [];

async function open(viewport) {
  const context = await browser.newContext({ viewport });
  // Fixture mode serves everything the page needs from its own origin.
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === app.origin
      ? route.continue()
      : route.abort()
  );
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  return page;
}

const address = (page) => {
  const url = new URL(page.url());
  return `${url.pathname}${url.search}${url.hash}`;
};
const noSidewaysScroll = (page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1
  );

try {
  /* Old links ------------------------------------------------------------- */
  const page = await open({ width: 1440, height: 1000 });
  for (const [was, now] of [
    ["/?edition=airdrop", /^\/collection\/og-base(?:\?|$)/],
    ["/?edition=tcg&t.Type=Water", /^\/collection\/tcg\?.*t\.Type=Water/],
    ["/?collection=islands", /^\/collection\/islands$/],
    ["/?chain=solana", /^\/collection\/exomon$/],
    ["/exomon", /^\/collection\/exomon$/],
    ["/collection?edition=tcg", /^\/collection\/tcg(?:\?|$)/],
    ["/#collection", /^\/collection#collection$/],
    ["/?utm_source=test", /^\/\?utm_source=test$/]
  ]) {
    await page.goto(`${app.origin}${was}`);
    await page.waitForURL((url) =>
      now.test(`${url.pathname}${url.search}${url.hash}`)
    );
    checks.push(`${was} → ${address(page)}`);
  }

  /* Home page ------------------------------------------------------------- */
  await page.goto(app.origin);
  await page
    .getByRole("heading", { level: 1, name: /Collect, battle and explore/i })
    .waitFor();
  assert.match(await page.title(), /^Yunipals — collect, battle and explore$/);
  const collect = page.getByRole("region", { name: "Collect", exact: true });
  const tabs = collect.getByRole("tab");
  assert.ok((await tabs.count()) >= 4);
  assert.equal(
    await collect
      .getByRole("tab", { name: "OG", exact: true })
      .getAttribute("aria-selected"),
    "true"
  );
  await collect.getByRole("tab", { name: "OG Base", exact: true }).click();
  await collect.getByRole("heading", { level: 3, name: "OG Base" }).waitFor();
  assert.equal(
    await collect
      .getByRole("link", { name: "Browse OG Base", exact: true })
      .getAttribute("href"),
    "/collection/og-base"
  );
  // Arrow keys move along the switch, as in any tab list.
  await page.keyboard.press("ArrowRight");
  await collect.getByRole("heading", { level: 3, name: "TCG" }).waitFor();
  assert.equal(
    await page.evaluate(() => document.activeElement?.textContent),
    "TCG"
  );
  checks.push(
    "home: each step switches between its pages, by pointer and keyboard"
  );

  // Every button on the home page leads to a real page.
  const targets = await page
    .locator("main a[href^='/']")
    .evaluateAll((links) => [
      ...new Set(links.map((a) => a.getAttribute("href")))
    ]);
  for (const target of targets) {
    const response = await page.request.get(`${app.origin}${target}`);
    assert.equal(response.status(), 200, target);
  }
  checks.push(`home: ${targets.length} links all answer`);

  // The collector search sends a wallet to its page and explains a typo.
  const search = page.getByRole("searchbox", {
    name: "Find a collector by wallet or ENS name"
  });
  await search.fill("not a wallet");
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.getByRole("alert").waitFor();
  const wallet = "0x1111111111111111111111111111111111111111";
  await search.fill(wallet);
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.waitForURL(`**/collector/${wallet}**`);
  checks.push("home: the collector search opens a wallet and explains a typo");

  /* Desktop menu ---------------------------------------------------------- */
  await page.goto(app.origin);
  const primary = page.getByRole("navigation", {
    name: "Primary navigation",
    exact: true
  });
  const collection = primary.getByRole("button", {
    name: "Collection",
    exact: true
  });
  await collection.click();
  assert.equal(await collection.getAttribute("aria-expanded"), "true");
  for (const [label, href] of [
    ["OG", "/collection"],
    ["OG Base", "/collection/og-base"],
    ["TCG", "/collection/tcg"],
    ["Islands", "/collection/islands"],
    ["Exomon", "/collection/exomon"]
  ])
    assert.equal(
      await primary
        .locator(`#nav-collection a[href="${href}"]`)
        .filter({ hasText: label })
        .count(),
      1,
      label
    );
  // Escape closes the panel and returns focus to its button.
  await page.keyboard.press("Escape");
  assert.equal(await collection.getAttribute("aria-expanded"), "false");
  assert.equal(
    await collection.evaluate((node) => node === document.activeElement),
    true
  );
  // A click elsewhere closes it too.
  await primary.getByRole("button", { name: "Play", exact: true }).click();
  await primary.locator("#nav-play").waitFor();
  await page.mouse.click(10, 600);
  await primary.locator("#nav-play").waitFor({ state: "detached" });
  // Choosing a page goes there, closes the panel and marks the page.
  await collection.click();
  await primary.locator('#nav-collection a[href="/collection/tcg"]').click();
  await page.waitForURL((url) => url.pathname === "/collection/tcg");
  await primary.locator("#nav-collection").waitFor({ state: "detached" });
  await collection.click();
  assert.equal(
    await primary
      .locator('#nav-collection a[href="/collection/tcg"]')
      .getAttribute("aria-current"),
    "page"
  );
  await page.keyboard.press("Escape");
  // Comics moved to the Play menu: the collection has no Comics tab.
  assert.equal(
    await page
      .getByRole("navigation", { name: "Yunipals collections", exact: true })
      .getByRole("link", { name: "Comics", exact: true })
      .count(),
    0
  );
  await primary.getByRole("button", { name: "Play", exact: true }).click();
  assert.equal(
    await primary.locator('#nav-play a[href="/arena/comics"]').count(),
    1
  );
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Yunipals home", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/");
  checks.push("desktop menu: panels open, close, navigate and mark the page");

  /* Phone ----------------------------------------------------------------- */
  const phone = await open({ width: 390, height: 844 });
  await phone.goto(app.origin);
  await phone.getByRole("heading", { level: 1 }).waitFor();
  assert.ok(await noSidewaysScroll(phone), "home fits a phone");
  assert.equal(
    await phone
      .getByRole("navigation", { name: "Primary navigation", exact: true })
      .isVisible(),
    false
  );
  const menuButton = phone.getByRole("button", { name: "Open menu" });
  await menuButton.click();
  const mobile = phone.getByRole("navigation", {
    name: "Mobile navigation",
    exact: true
  });
  await mobile.waitFor();
  for (const name of ["OG", "TCG", "Islands", "Arena", "Comics", "Leaderboard"])
    await mobile.getByRole("link", { name, exact: false }).first().waitFor();
  assert.ok(await noSidewaysScroll(phone), "the phone menu fits");
  await mobile.getByRole("link", { name: "Islands", exact: true }).click();
  await phone.waitForURL((url) => url.pathname === "/collection/islands");
  await mobile.waitFor({ state: "detached" });
  assert.equal(
    await phone.evaluate(() => document.body.style.overflow),
    "",
    "the page scrolls again once the menu closes"
  );
  checks.push("phone menu: opens as a grid, navigates and closes");

  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ pass: true, checks }, null, 2));
} catch (error) {
  console.log(JSON.stringify({ pass: false, checks, errors }, null, 2));
  throw error;
} finally {
  await browser.close();
  await server?.close();
}
