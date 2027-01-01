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
    ["/?utm_source=test", /^\/\?utm_source=test$/],
    ["/?fbclid=example&ref=discord", /^\/\?fbclid=example&ref=discord$/]
  ]) {
    await page.goto(`${app.origin}${was}`);
    await page.waitForURL((url) =>
      now.test(`${url.pathname}${url.search}${url.hash}`)
    );
    checks.push(`${was} → ${address(page)}`);
  }

  // A Solana-only visit must not replace the filters on the OG link.
  await page.goto(`${app.origin}/collection?chain=ethereum`);
  await page
    .getByRole("heading", { name: "OG Collection", level: 1 })
    .waitFor();
  await page.goto(`${app.origin}/collection/exomon?rarityCappedMin=50`);
  const editions = page.getByRole("navigation", {
    name: "Yunipals collections"
  });
  await editions.waitFor();
  assert.equal(
    await editions
      .getByRole("link", { name: "OG", exact: true })
      .getAttribute("href"),
    "/collection?chain=ethereum#collection"
  );
  await page.locator('header button[aria-controls="nav-collection"]').click();
  await page.locator('#nav-collection li a[href="/collection"]').click();
  await page.waitForURL(`${app.origin}/collection?chain=ethereum`);
  await page.locator('footer a[href="/collection/exomon"]').click();
  await page.waitForURL(`${app.origin}/collection/exomon?rarityCappedMin=50`);
  checks.push("OG and Exomon each reopen with their own filters");

  /* Home page ------------------------------------------------------------- */
  await page.goto(app.origin);
  await page
    .getByRole("heading", { level: 1, name: /Collect, battle and explore/i })
    .waitFor();
  // The app names the page exactly as the server-rendered HTML does.
  const served = await (await page.request.get(app.origin)).text();
  assert.equal(await page.title(), /<title>([^<]*)<\/title>/.exec(served)?.[1]);
  assert.equal(await page.title(), "Yunipals — Collect, battle and explore");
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
  // The Arena, Adventures and the leaderboard are sections of their own,
  // each with one page and no switch.
  for (const [section, title, link, href] of [
    ["Battle", "Arena", "Join a battle", "/arena"],
    ["Go on adventures", "Adventures", "Go on an adventure", "/adventures"],
    ["Compete", "Leaderboard", "See the leaderboard", "/leaderboard"]
  ]) {
    const region = page.getByRole("region", { name: section, exact: true });
    await region.getByRole("heading", { level: 3, name: title }).waitFor();
    assert.equal(
      await region.getByRole("tab").count(),
      0,
      `${section}: no tabs`
    );
    assert.equal(
      await region
        .getByRole("link", { name: link, exact: true })
        .getAttribute("href"),
      href
    );
  }
  checks.push(
    "home: Arena, Adventures and Leaderboard have their own sections"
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
    name: "Find a collector"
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
    ["Islands", "/collection/islands"]
  ])
    assert.equal(
      await primary
        .locator(`#nav-collection a[href="${href}"]`)
        .filter({ hasText: label })
        .count(),
      1,
      label
    );
  // The header menus leave Exomon out.
  assert.equal(
    await primary
      .locator('#nav-collection a[href="/collection/exomon"]')
      .count(),
    0,
    "no Exomon in the desktop menu"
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
  // Keyboard focus moving on past the menu closes the open panel.
  await primary.getByRole("button", { name: "Play", exact: true }).click();
  await primary.locator("#nav-play").waitFor();
  for (let i = 0; i < 12; i++) await page.keyboard.press("Tab");
  if (
    !(await page.evaluate(
      () =>
        !!document.activeElement?.closest(
          'nav[aria-label="Primary navigation"]'
        )
    ))
  )
    await primary.locator("#nav-play").waitFor({ state: "detached" });
  await page.keyboard.press("Escape");
  // A collector's page is part of the collection too.
  await page.goto(
    `${app.origin}/collector/0x1111111111111111111111111111111111111111`
  );
  assert.equal(await collection.getAttribute("aria-current"), "true");
  // The most specific page is the current one: the comics are Comics, not
  // Arena as well, and the rules are part of the Arena.
  for (const [path, current] of [
    ["/arena/comics", "Comics"],
    ["/arena/rules", "Arena"]
  ]) {
    await page.goto(`${app.origin}${path}`);
    await primary.getByRole("button", { name: "Play", exact: true }).click();
    const marked = await primary
      .locator('#nav-play a[aria-current="page"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    assert.deepEqual(
      marked,
      [current === "Comics" ? "/arena/comics" : "/arena"],
      `${path} marks only ${current}`
    );
    await page.keyboard.press("Escape");
  }
  await page.getByRole("link", { name: "Yunipals home", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/");
  checks.push("desktop menu: panels open, close, navigate and mark the page");

  // Where packs are on sale, Packs stands alone before Collection and is
  // marked on the pack pages; Play no longer lists it.
  const packsLink = primary.getByRole("link", { name: "Packs", exact: true });
  if (await packsLink.count()) {
    const order = await primary
      .locator(":scope > a, :scope > div > button")
      .allInnerTexts();
    assert.deepEqual(
      order.map((text) => text.trim()),
      ["Packs", "Collection", "Play", "Leaderboard"]
    );
    await packsLink.click();
    await page.waitForURL((url) => url.pathname === "/boosters");
    await primary
      .locator('a[aria-current="page"]', { hasText: "Packs" })
      .waitFor();
    await primary.getByRole("button", { name: "Play", exact: true }).click();
    assert.equal(
      await primary.locator('#nav-play a[href="/boosters"]').count(),
      0
    );
    await page.keyboard.press("Escape");
    checks.push("desktop menu: Packs first, on its own, marked on its page");
  }

  // At 1024px, the narrowest desktop menu, both panels fit the window.
  await page.setViewportSize({ width: 1024, height: 800 });
  for (const group of ["Collection", "Play"]) {
    await primary.getByRole("button", { name: group, exact: true }).click();
    const panel = await primary
      .locator(`#nav-${group.toLowerCase()}`)
      .boundingBox();
    assert.ok(panel.x >= 0 && panel.x + panel.width <= 1024, group);
    await page.keyboard.press("Escape");
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  checks.push("desktop menu: both panels fit a 1024px window");

  /* Phone ----------------------------------------------------------------- */
  // The smallest phones: the menu button stays on screen, and every page in
  // a step's switch is visible.
  for (const width of [320, 360]) {
    const small = await open({ width, height: 700 });
    await small.goto(app.origin);
    await small.getByRole("heading", { level: 1 }).waitFor();
    assert.ok(await noSidewaysScroll(small), `home fits ${width}px`);
    await small.getByRole("button", { name: "Open menu" }).waitFor();
    const box = await small
      .getByRole("button", { name: "Open menu" })
      .boundingBox();
    assert.ok(box.x + box.width <= width, `menu button on screen at ${width}`);
    for (const list of await small.getByRole("tablist").all())
      assert.ok(
        await list.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
        `${await list.getAttribute("aria-label")} fits ${width}px`
      );
    await small.close();
  }
  checks.push("320px and 360px phones: header, page and switches fit");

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
  assert.equal(
    await mobile.locator('a[href="/collection/exomon"]').count(),
    0,
    "no Exomon in the phone menu"
  );
  assert.ok(await noSidewaysScroll(phone), "the phone menu fits");
  // Tab stays inside the open menu, and Escape closes it.
  for (let i = 0; i < 25; i++) {
    await phone.keyboard.press(i % 6 === 5 ? "Shift+Tab" : "Tab");
    assert.ok(
      await phone.evaluate(
        () =>
          !!document.activeElement?.closest("#mobile-navigation") ||
          document.activeElement?.getAttribute("aria-controls") ===
            "mobile-navigation"
      ),
      "focus stays in the phone menu"
    );
  }
  await phone.keyboard.press("Escape");
  await mobile.waitFor({ state: "detached" });
  assert.equal(
    await phone.evaluate(() =>
      document.activeElement?.getAttribute("aria-label")
    ),
    "Open menu"
  );
  // A window grown to desktop width closes the menu and lets the page scroll.
  await menuButton.click();
  await phone.setViewportSize({ width: 1280, height: 844 });
  await mobile.waitFor({ state: "detached" });
  assert.equal(await phone.evaluate(() => document.body.style.overflow), "");
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.getByRole("button", { name: "Open menu" }).click();
  await mobile.waitFor();
  await mobile.getByRole("link", { name: "Islands", exact: true }).click();
  await phone.waitForURL((url) => url.pathname === "/collection/islands");
  await mobile.waitFor({ state: "detached" });
  assert.equal(
    await phone.evaluate(() => document.body.style.overflow),
    "",
    "the page scrolls again once the menu closes"
  );
  for (const action of ["click", "keyboard"]) {
    await menuButton.click();
    const current = mobile.getByRole("link", { name: "Islands", exact: true });
    if (action === "click") await current.click();
    else await current.press("Enter");
    await mobile.waitFor({ state: "detached" });
    assert.equal(await phone.evaluate(() => document.body.style.overflow), "");
  }
  checks.push("phone menu: closes even when reselecting the current page");

  // The phone menu marks one page, names the part of the site you are in,
  // and lists Proposals beside the Leaderboard.
  const phoneMenu = async (path) => {
    await phone.goto(`${app.origin}${path}`);
    await phone.locator("main").first().waitFor();
    await phone.getByRole("button", { name: "Open menu" }).click();
    await mobile.waitFor();
    return {
      marked: await mobile
        .locator('a[aria-current="page"]')
        .evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
      here: await mobile
        .locator("h2", { hasText: "(you are here)" })
        .evaluateAll((titles) =>
          titles.map((title) => title.firstChild?.textContent?.trim())
        )
    };
  };
  let state = await phoneMenu("/arena/comics");
  assert.deepEqual(state.marked, ["/arena/comics"]);
  assert.deepEqual(state.here, ["Play"]);
  state = await phoneMenu(
    "/collector/0x1111111111111111111111111111111111111111"
  );
  assert.deepEqual(state.marked, []);
  assert.deepEqual(state.here, ["Collection"]);
  state = await phoneMenu("/proposals");
  assert.deepEqual(state.marked, ["/proposals"]);
  assert.deepEqual(state.here, []);
  await mobile.getByRole("link", { name: /Leaderboard/ }).click();
  await phone.waitForURL((url) => url.pathname === "/leaderboard");
  checks.push("phone menu: one current page, the section named, Proposals");

  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ pass: true, checks }, null, 2));
} catch (error) {
  console.log(JSON.stringify({ pass: false, checks, errors }, null, 2));
  throw error;
} finally {
  await browser.close();
  await server?.close();
}
