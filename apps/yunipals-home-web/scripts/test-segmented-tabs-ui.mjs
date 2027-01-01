import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

// The tabs on the collection, collector, leaderboard, Arena and comics
// pages, from a small phone to a wide screen, against the fixture server.
// It starts one itself unless `--url` names a running `pnpm dev:fixtures`.
//
// The web font is blocked here as in CI, so the checks hold in any font:
// the tabs stay in one row and never scroll sideways, every tab is either
// in the row or behind More, the open tab is always in the row, and nothing
// is cut short.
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
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === app.origin
      ? route.continue()
      : route.abort()
  );
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  return page;
}

const collection = ["OG", "OG Base", "TCG", "Islands"];
const arena = ["Battles", "Comics", "My Arena"];
const myArena = ["My battles", "Rewards", "My comics"];
const pages = [
  {
    path: "/collection",
    name: "Yunipals collections",
    tabs: collection,
    open: "OG"
  },
  {
    path: "/collection/og-base",
    name: "Yunipals collections",
    tabs: collection,
    open: "OG Base"
  },
  {
    path: "/collection/tcg",
    name: "Yunipals collections",
    tabs: collection,
    open: "TCG"
  },
  {
    path: "/collection/islands",
    name: "Yunipals collections",
    tabs: collection,
    open: "Islands"
  },
  {
    path: "/collection/ethereum-islands/3",
    name: "Yunipals collections",
    tabs: collection,
    open: "Islands"
  },
  {
    path: "/collector/0x0000000000000000000000000000000000000002?edition=og",
    name: "Yunipals collections",
    tabs: collection,
    open: "OG"
  },
  {
    path: "/leaderboard",
    name: "Leaderboard metric",
    tabs: [
      "Base Score",
      "Total rarity",
      "Monster count",
      "Unique types",
      "Special count",
      "Glitter count"
    ],
    open: "Base Score"
  },
  {
    path: "/leaderboard?category=og&metric=glitter-count",
    name: "Leaderboard metric",
    tabs: [
      "Collector score",
      "Total rarity",
      "Monster count",
      "Unique types",
      "Special count",
      "Glitter count"
    ],
    open: "Glitter count"
  },
  // The Arena's three tabs and My Arena's switch are short enough to fit
  // even a 320px phone, so they never need More.
  ...[
    ["/arena", "Battles"],
    ["/arena/comics", "Comics"],
    ["/arena/me", "My Arena"],
    ["/arena/rewards", "My Arena"],
    ["/arena/me/comics", "My Arena"],
    // The rules are help beside the title, not one of the tabs.
    ["/arena/rules", null]
  ].map(([path, open]) => ({
    path,
    name: "Arena navigation",
    tabs: arena,
    open,
    neverMore: true
  })),
  ...[
    ["/arena/me", "My battles"],
    ["/arena/rewards", "Rewards"],
    ["/arena/me/comics", "My comics"]
  ].map(([path, open]) => ({
    path,
    name: "My Arena",
    tabs: myArena,
    open,
    // In a wider fallback font a 320px phone may put one behind More.
    neverMore: "inter",
    // The switch sits under My Arena's title, not above a divider.
    divider: false
  }))
];
const widths = [320, 360, 390, 430, 768, 1024, 1440];

const interLoaded = (page) =>
  page.evaluate(() =>
    [...document.fonts].some(
      (face) =>
        face.family.replace(/"/g, "") === "Inter" && face.status === "loaded"
    )
  );

/* The tab group by its name: a nav of links or a group of buttons. */
const group = (page, name) =>
  page.locator(`nav[aria-label="${name}"], [role=group][aria-label="${name}"]`);

async function readTabs(page, name) {
  return group(page, name)
    .first()
    .evaluate((row) => {
      const box = row.parentElement;
      const items = [...row.children].filter(
        (tab) => !tab.hasAttribute("aria-expanded")
      );
      const more = row.querySelector("[aria-expanded]");
      const rect = row.getBoundingClientRect();
      const label = (tab) =>
        (tab.querySelector(".truncate") ?? tab).textContent.trim();
      // The divider: the first hairline after the tabs in the page.
      const after = [...document.querySelectorAll('div[aria-hidden="true"]')]
        .filter((line) => line.classList.contains("h-px"))
        .find(
          (line) =>
            box.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING
        );
      return {
        shown: items.map(label),
        open: items
          .filter(
            (tab) =>
              tab.getAttribute("aria-current") === "page" ||
              tab.getAttribute("aria-pressed") === "true"
          )
          .map(label),
        more: Boolean(more),
        height: rect.height,
        left: rect.left,
        right: rect.right,
        cut: items
          .map((tab) => tab.querySelector(".truncate"))
          .filter((text) => text && text.scrollWidth > text.clientWidth + 1)
          .map((text) => text.textContent),
        rows: new Set(
          [...row.children].map((tab) =>
            Math.round(tab.getBoundingClientRect().top)
          )
        ).size,
        gapToDivider: after
          ? after.getBoundingClientRect().top - rect.bottom
          : null,
        // Room between the divider and what sits right above it, such as
        // the tabs or the collection search.
        dividerRoom:
          after && after.previousElementSibling
            ? after.getBoundingClientRect().top -
              after.previousElementSibling.getBoundingClientRect().bottom
            : null,
        viewport: innerWidth,
        sideways: document.documentElement.scrollWidth > innerWidth + 1
      };
    });
}

try {
  /* Every page at every width ----------------------------------------------- */
  for (const width of widths) {
    const page = await open({ width, height: 900 });
    for (const spec of pages) {
      await page.goto(`${app.origin}${spec.path}`);
      const row = group(page, spec.name).first();
      await row.waitFor();
      // The leaderboard's score kinds arrive with its definitions.
      // The leaderboard's score kinds arrive with its definitions: wait
      // until the measuring copy beside the row holds the final labels.
      await row
        .locator("xpath=..")
        .getByText(spec.tabs[0], { exact: true })
        .first()
        .waitFor({ state: "attached" });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(150);
      const tag = `${spec.path} @${width}`;
      const tabs = await readTabs(page, spec.name);
      assert.equal(tabs.sideways, false, `${tag}: no sideways scroll`);
      assert.equal(tabs.rows, 1, `${tag}: the tabs stay in one row`);
      assert.ok(tabs.height <= 56, `${tag}: one row is ${tabs.height}px`);
      assert.ok(
        tabs.left >= 0 && tabs.right <= tabs.viewport,
        `${tag}: the tabs are inside the screen`
      );
      assert.deepEqual(tabs.cut, [], `${tag}: no tab label is cut short`);
      assert.deepEqual(
        tabs.open,
        spec.open ? [spec.open] : [],
        `${tag}: the open tab is in the row`
      );
      if (tabs.more) {
        assert.ok(
          tabs.shown.length < spec.tabs.length,
          `${tag}: More hides some`
        );
        const more = row.locator("[aria-expanded]");
        await more.click();
        const list = page.locator(`[aria-label="More ${spec.name}"]`);
        await list.waitFor();
        const hidden = await list
          .locator("a, button")
          .evaluateAll((items) => items.map((item) => item.textContent.trim()));
        assert.deepEqual(
          [...tabs.shown, ...hidden].sort(),
          [...spec.tabs].sort(),
          `${tag}: every tab is in the row or behind More`
        );
        const box = await list.boundingBox();
        assert.ok(
          box.x >= 0 && box.x + box.width <= width,
          `${tag}: the More list fits the screen`
        );
        await page.keyboard.press("Escape");
        await list.waitFor({ state: "detached" });
      } else {
        assert.deepEqual(tabs.shown, spec.tabs, `${tag}: all tabs in the row`);
      }
      if (spec.divider !== false) {
        assert.ok(
          tabs.gapToDivider !== null && tabs.gapToDivider <= 130,
          `${tag}: a divider follows the tabs (${tabs.gapToDivider}px below)`
        );
        assert.ok(
          tabs.dividerRoom >= 16 && tabs.dividerRoom <= 40,
          `${tag}: the divider has room above it (${tabs.dividerRoom}px)`
        );
      }
      if (
        spec.neverMore === true ||
        (spec.neverMore === "inter" && (await interLoaded(page)))
      )
        assert.equal(tabs.more, false, `${tag}: fits without More`);
      // In Inter, the site's font, every set of tabs fits a wide screen.
      if (width >= 1024 && (await interLoaded(page)))
        assert.equal(tabs.more, false, `${tag}: no More on a wide screen`);
      checks.push(
        `${tag}: ${tabs.shown.join(" | ")}${tabs.more ? " | More" : ""}`
      );
    }
    await page.context().close();
  }

  /* More on a phone ---------------------------------------------------------- */
  const phone = await open({ width: 320, height: 800 });
  await phone.goto(`${app.origin}/leaderboard`);
  const metrics = group(phone, "Leaderboard metric");
  const more = phone.getByRole("button", {
    name: "More Leaderboard metric",
    exact: true
  });
  await more.waitFor();
  const list = phone.locator('[aria-label="More Leaderboard metric"]');
  // Escape closes the list and returns focus to More.
  await more.click();
  assert.equal(await more.getAttribute("aria-expanded"), "true");
  await phone.keyboard.press("Escape");
  await list.waitFor({ state: "detached" });
  assert.equal(
    await more.evaluate((button) => button === document.activeElement),
    true
  );
  // A tap elsewhere closes it.
  await more.click();
  await list.waitFor();
  await phone.mouse.click(5, 300);
  await list.waitFor({ state: "detached" });
  // Leaving it with the keyboard closes it.
  await more.focus();
  await phone.keyboard.press("Enter");
  await list.waitFor();
  const hidden = await list.locator("button").count();
  for (let step = 0; step <= hidden; step += 1)
    await phone.keyboard.press("Tab");
  await list.waitFor({ state: "detached" });
  // Choosing a hidden kind opens it in the row, in place of another.
  await more.click();
  await list.getByRole("button", { name: "Glitter count" }).click();
  await list.waitFor({ state: "detached" });
  await metrics
    .getByRole("button", { name: "Glitter count", pressed: true })
    .waitFor();
  assert.equal(
    new URL(phone.url()).searchParams.get("metric"),
    "glitter-count"
  );
  checks.push("More: Escape, tap outside and Tab away close it; a pick opens");

  // Keyboard focus shows on the tabs.
  await metrics.getByRole("button", { name: "Glitter count" }).focus();
  await phone.keyboard.press("Shift+Tab");
  await phone.keyboard.press("Tab");
  const ring = await phone.evaluate(
    () => getComputedStyle(document.activeElement).boxShadow
  );
  assert.notEqual(ring, "none", "focused tabs show a ring");
  checks.push("tabs show a focus ring");

  /* The Arena: tabs, My Arena's switch and help -------------------------- */
  for (const width of [390, 1440]) {
    const arenaPage = await open({ width, height: 900 });
    const tag = `Arena @${width}`;
    const tabsRow = group(arenaPage, "Arena navigation");
    const switchRow = group(arenaPage, "My Arena");
    const heading = arenaPage.getByRole("heading", { level: 1 });
    const at = (path) => arenaPage.waitForURL((url) => url.pathname === path);
    await arenaPage.goto(`${app.origin}/arena`);
    await tabsRow.waitFor();
    const top = async () =>
      (await heading.boundingBox()).y +
      (await arenaPage.evaluate(() => scrollY));
    const titleAt = await top();
    // Each tab opens its page and is the one marked.
    for (const [name, path] of [
      ["Comics", "/arena/comics"],
      ["My Arena", "/arena/me"],
      ["Battles", "/arena"]
    ]) {
      await tabsRow.getByRole("link", { name, exact: true }).click();
      await at(path);
      await tabsRow
        .locator('a[aria-current="page"]', { hasText: name })
        .waitFor();
      assert.equal(
        await top(),
        titleAt,
        `${tag}: ${name} keeps the title still`
      );
    }
    // Inside My Arena the switch changes page under one fixed title.
    await tabsRow.getByRole("link", { name: "My Arena", exact: true }).click();
    await at("/arena/me");
    await heading.filter({ hasText: "My Arena" }).waitFor();
    const switchAt = (await switchRow.boundingBox()).y;
    for (const [name, path] of [
      ["Rewards", "/arena/rewards"],
      ["My comics", "/arena/me/comics"],
      ["My battles", "/arena/me"]
    ]) {
      await switchRow.getByRole("link", { name, exact: true }).click();
      await at(path);
      await switchRow
        .locator('a[aria-current="page"]', { hasText: name })
        .waitFor();
      await tabsRow
        .locator('a[aria-current="page"]', { hasText: "My Arena" })
        .waitFor();
      assert.equal(
        (await switchRow.boundingBox()).y,
        switchAt,
        `${tag}: ${name} keeps the switch still`
      );
    }
    // Without a wallet each My Arena page asks you to connect one, or says
    // the Arena is being prepared where no Arena service is set up, as in
    // the fixtures: never an empty page.
    for (const path of ["/arena/me", "/arena/rewards", "/arena/me/comics"]) {
      await arenaPage.goto(`${app.origin}${path}`);
      await arenaPage
        .getByRole("heading", { name: "Your wallet, your Arena" })
        .or(arenaPage.getByText("This Arena is being prepared."))
        .first()
        .waitFor();
    }
    // How it works is help beside the title, marked on the rules page.
    await arenaPage.goto(`${app.origin}/arena`);
    const help = arenaPage.getByRole("link", {
      name: "How it works",
      exact: true
    });
    await help.click();
    await at("/arena/rules");
    await arenaPage
      .locator('main a[aria-current="page"][aria-label="How it works"]')
      .waitFor();
    assert.equal(
      await tabsRow.locator('a[aria-current="page"]').count(),
      0,
      `${tag}: the rules are none of the tabs`
    );
    // The comics page has no duplicate buttons, and an old link to one
    // wallet's comics leads back to every comic.
    await arenaPage.goto(`${app.origin}/arena/comics`);
    await heading.filter({ hasText: "Arena Comics" }).waitFor();
    for (const name of ["Enter a battle", "All comics", "My comics"])
      assert.equal(
        await arenaPage
          .locator("main")
          .getByRole("button", { name, exact: true })
          .or(
            arenaPage.locator("main").getByRole("link", { name, exact: true })
          )
          .count(),
        0,
        `${tag}: no ${name} button on Comics`
      );
    await arenaPage.goto(
      `${app.origin}/arena/comics?owner=0x0000000000000000000000000000000000000002`
    );
    await arenaPage.getByText(/Showing the comics of/).waitFor();
    await arenaPage.getByRole("link", { name: "Show all comics" }).click();
    await arenaPage.waitForURL(
      (url) => url.pathname === "/arena/comics" && !url.search
    );
    await arenaPage
      .getByText(/Showing the comics of/)
      .waitFor({ state: "detached" });
    await arenaPage.context().close();
    checks.push(`${tag}: tabs, My Arena switch, help and comics links work`);
  }

  /* The Base only switch ------------------------------------------------------- */
  await phone.goto(`${app.origin}/leaderboard`);
  const baseOnly = phone.getByRole("switch", { name: "Base only" });
  const switchIs = (checked) =>
    phone.getByRole("switch", { name: "Base only", checked }).waitFor();
  await switchIs(true);
  await baseOnly.click();
  await phone.waitForURL((url) => url.searchParams.get("category") === "og");
  await switchIs(false);
  await phone.goBack();
  await phone.waitForURL((url) => url.searchParams.get("category") !== "og");
  await switchIs(true);
  const [switchBox, refreshBox] = await Promise.all([
    baseOnly.boundingBox(),
    phone.getByRole("button", { name: "Refresh", exact: true }).boundingBox()
  ]);
  assert.ok(
    Math.abs(switchBox.y - refreshBox.y) < 8,
    "the switch and Refresh share a row on a phone"
  );
  checks.push("Base only: on by default, off for OG, back restores it");

  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ pass: true, checks: checks.length }, null, 2));
} catch (error) {
  console.log(JSON.stringify({ pass: false, checks, errors }, null, 2));
  throw error;
} finally {
  await browser.close();
  await server?.close();
}
