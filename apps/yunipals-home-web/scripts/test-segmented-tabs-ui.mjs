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
const arena = ["Join a battle", "My battles", "Rewards & claims"];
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
  { path: "/arena", name: "Arena navigation", tabs: arena, open: arena[0] },
  { path: "/arena/me", name: "Arena navigation", tabs: arena, open: arena[1] },
  {
    path: "/arena/rewards",
    name: "Arena navigation",
    tabs: arena,
    open: arena[2]
  },
  // The comics are part of the Arena but none of its three tabs.
  { path: "/arena/comics", name: "Arena navigation", tabs: arena, open: null }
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
      assert.ok(
        tabs.gapToDivider !== null && tabs.gapToDivider <= 130,
        `${tag}: a divider follows the tabs (${tabs.gapToDivider}px below)`
      );
      assert.ok(
        tabs.dividerRoom >= 16 && tabs.dividerRoom <= 40,
        `${tag}: the divider has room above it (${tabs.dividerRoom}px)`
      );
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

  /* Links behind More --------------------------------------------------------- */
  await phone.goto(`${app.origin}/arena`);
  const arenaRow = group(phone, "Arena navigation");
  await arenaRow.waitFor();
  const arenaMore = arenaRow.locator("[aria-expanded]");
  if (await arenaMore.count()) {
    await arenaMore.click();
    const arenaList = phone.locator('[aria-label="More Arena navigation"]');
    const target = arenaList.getByRole("link").first();
    const name = (await target.textContent()).trim();
    await target.click();
    await arenaList.waitFor({ state: "detached" });
    await arenaRow
      .locator('a[aria-current="page"]', { hasText: name })
      .waitFor();
    checks.push(`Arena More: ${name} opens, the list closes, the tab shows`);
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
