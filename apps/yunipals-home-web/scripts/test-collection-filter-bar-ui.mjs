import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

// The collection page's filter bar, its trait explorer and the phone sheet,
// for the OG, OG Base and TCG views, against the fixture server. It starts
// one itself unless `--url` names a running `pnpm dev:fixtures`.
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

async function visit(page, address) {
  await page.goto(`${app.origin}${address}`);
  const browse = page.getByRole("button", { name: "Browse only", exact: true });
  if (await browse.isVisible().catch(() => false)) await browse.click();
}

const params = (page) => new URL(page.url()).searchParams;
const status = (page) => page.locator("main p[aria-live=polite]").first();
const bar = (page, name) =>
  page.locator("main").getByRole("button", { name, exact: true });
async function waitForParam(page, name, value) {
  await page.waitForFunction(
    ([name, value]) =>
      new URL(location.href).searchParams.getAll(name).join(",") === value,
    [name, value]
  );
}
/** Where the cards start: under the bar and the line of chosen filters. */
const cardsTop = (page) =>
  page
    .locator("main article")
    .first()
    .evaluate((card) => Math.round(card.getBoundingClientRect().top + scrollY));

async function waitForStatus(page, text) {
  await page.waitForFunction(
    (text) =>
      document
        .querySelector("main p[aria-live=polite]")
        ?.textContent?.startsWith(text),
    text
  );
}

try {
  /* Desktop: OG ----------------------------------------------------------- */
  const page = await open({ width: 1440, height: 1000 });
  await visit(page, "/collection");
  await waitForStatus(page, "72 OG Yunipals");
  for (const name of ["Type", "Color", "Horn", "Rarity", "Extras", "Chain"])
    assert.equal(await bar(page, name).count(), 1, `${name} filter`);
  assert.equal(await page.locator("main aside").count(), 0, "no sidebar");
  assert.equal(
    await page.getByRole("combobox", { name: "Sort collection" }).count(),
    1
  );
  checks.push("OG bar with every filter and the collection sort");

  // A trait from its popover applies at once, with a chip to remove it,
  // in a line kept in advance: the cards do not move down.
  const unfiltered = await cardsTop(page);
  await bar(page, "Type").click();
  await page.getByRole("checkbox", { name: /^Water/ }).click();
  await waitForParam(page, "t.Type", "Water");
  await page.keyboard.press("Escape");
  const water = page.getByRole("button", {
    name: "Remove Type: Water filter",
    exact: true
  });
  await water.waitFor();
  await page.waitForFunction(
    () =>
      !document
        .querySelector("main p[aria-live=polite]")
        ?.textContent?.startsWith("72 ")
  );
  const filtered = Number(
    (await status(page).textContent()).match(/^(\d+)/)?.[1]
  );
  assert.ok(filtered > 0 && filtered < 72, `Water matches ${filtered}`);
  assert.equal(
    await cardsTop(page),
    unfiltered,
    "the first chip moves no card"
  );
  checks.push(`trait popover filters the grid (${filtered} of 72)`);

  // Chains are the edition's, and picking one narrows the request.
  await bar(page, "Chain").click();
  const chains = page.getByRole("group", { name: "Chains" });
  assert.deepEqual(
    (await chains.getByRole("button").allInnerTexts()).map((text) =>
      text.trim()
    ),
    ["All chains", "Ethereum", "Polygon", "BNB Chain", "Solana"]
  );
  await chains.getByRole("button", { name: "Ethereum" }).click();
  await waitForParam(page, "chain", "ethereum");
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Remove Ethereum chain filter", exact: true })
    .click();
  await page.waitForFunction(
    () => !new URL(location.href).searchParams.has("chain")
  );
  checks.push("edition chains in the Chain filter; chip removes the chain");

  // Tabbing into a menu keeps it open; tabbing out of it closes it.
  await bar(page, "Chain").click();
  await page.keyboard.press("Tab");
  assert.equal(await chains.isVisible(), true, "focus inside keeps it open");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await chains.waitFor({ state: "hidden" });
  assert.equal(await bar(page, "Chain").getAttribute("aria-expanded"), "false");
  checks.push("a menu closes when keyboard focus leaves it");

  // A raw rarity range, from the Rarity popover.
  await bar(page, "Rarity").click();
  await page
    .getByRole("group", { name: "Rarity score type" })
    .getByRole("button", { name: "Raw" })
    .click();
  await waitForParam(page, "rarityMode", "raw");
  const min = page.getByLabel("Minimum raw rarity points");
  await min.fill("100");
  await min.press("Enter");
  await waitForParam(page, "rarityMin", "100");
  await page.keyboard.press("Escape");
  await bar(page, "Raw 100+ RP").waitFor();
  await page
    .getByRole("button", { name: "Remove rarity range filter", exact: true })
    .waitFor();
  checks.push("raw rarity range from the Rarity popover");

  // A number typed and left by closing the menu still applies; one no
  // server reads is refused with a message.
  const rarityPill = page
    .locator("main")
    .getByRole("button", { name: /^Raw 100/ });
  await rarityPill.click();
  await page.getByLabel("Maximum raw rarity points").fill("500");
  await page.mouse.click(1380, 960);
  await waitForParam(page, "rarityMax", "500");
  await rarityPill.click();
  const typedMin = page.getByLabel("Minimum raw rarity points");
  await typedMin.fill("1e3");
  await typedMin.press("Enter");
  await page.getByRole("alert").filter({ hasText: "plain numbers" }).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("form", { name: "Rarity points" }).waitFor({
    state: "detached"
  });
  assert.equal(params(page).get("rarityMin"), "100");
  checks.push(
    "a typed range applies when the menu closes; unreadable numbers are refused"
  );

  // The metadata choice, in Extras.
  await bar(page, "Extras").click();
  await page
    .getByRole("group", { name: "Metadata" })
    .getByRole("button", { name: /^Missing/ })
    .click();
  await waitForParam(page, "metadata", "missing");
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Remove metadata filter", exact: true })
    .click();
  await page.waitForFunction(
    () => !new URL(location.href).searchParams.has("metadata")
  );
  checks.push("metadata choice in Extras");

  // Clear all keeps the edition and clears everything else.
  await page
    .getByLabel("Filters in use")
    .getByRole("button", { name: "Clear all", exact: true })
    .click();
  await waitForStatus(page, "72 OG Yunipals");
  // As before, clearing keeps the sort: a raw range had picked raw points.
  // The edition is in the address itself: /collection is OG.
  assert.equal(new URL(page.url()).pathname, "/collection");
  assert.deepEqual([...params(page).keys()].sort(), ["sort"]);
  assert.equal(params(page).get("sort"), "rarity-desc");
  assert.equal(await water.count(), 0);
  checks.push("Clear all keeps the edition and the sort");

  await bar(page, "Rarity").click();
  const levelOne = page
    .getByRole("group", { name: "Rarity level" })
    .getByRole("button", { name: /Level 1.*Under 200/ });
  await levelOne.click();
  // 36 EVM tokens and five Solana tokens are below 200. The sixth has 200.
  await waitForStatus(page, "41 OG Yunipals");
  await page.getByPlaceholder("Below 200").waitFor();
  await levelOne.click();
  await page.keyboard.press("Escape");
  await waitForStatus(page, "72 OG Yunipals");
  checks.push("Level 1 excludes exactly 200 points");

  // The explorer closes from the dimmed page around it, applying nothing.
  await page.getByRole("button", { name: "All traits", exact: true }).click();
  await page.getByRole("dialog").waitFor();
  await page.mouse.click(10, 990);
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  checks.push("explorer closes on a click outside it");

  // The explorer: a draft, counted before it is shown.
  await page.getByRole("button", { name: "All traits", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  // Base is its own edition: the OG view offers no Base shortcut.
  await dialog.getByText("Collections", { exact: true }).waitFor();
  assert.equal(
    await dialog.getByText("Only on Base chain", { exact: true }).count(),
    0
  );
  await dialog.getByRole("button", { name: /^Type/ }).first().click();
  await dialog.getByRole("button", { name: /^Fire/ }).click();
  assert.equal(params(page).get("t.Type"), null, "a draft until Show");
  const show = dialog.getByRole("button", { name: /^Show \d+ Yunipals?$/ });
  await show.waitFor();
  const promised = Number((await show.textContent()).match(/\d+/)[0]);
  await show.click();
  await waitForParam(page, "t.Type", "Fire");
  await waitForStatus(page, `${promised} OG Yunipals`);
  checks.push(`explorer counts the draft and shows it (${promised})`);

  // For sale is one tap, with Solana in view too: Solana has no listings,
  // so it leaves the view, without a dialog or a menu.
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
  await waitForStatus(page, "72 OG Yunipals");
  await bar(page, "For sale").click();
  await waitForParam(page, "sale", "listed");
  assert.deepEqual(params(page).getAll("chain"), [
    "ethereum",
    "polygon",
    "bnb"
  ]);
  // The button redraws just after the address changes: wait for it.
  await bar(page, "For sale")
    .and(page.locator('[aria-pressed="true"]'))
    .waitFor({ timeout: 5000 });
  assert.equal(await page.locator("dialog[open]").count(), 0, "no dialog");
  await page
    .locator("main p[aria-live=polite]")
    .filter({ hasText: "Solana has no listings" })
    .waitFor();
  // The sale filter's chip brings the chains back: no chip for each.
  assert.equal(
    await page
      .getByRole("button", { name: "Remove Ethereum chain filter" })
      .count(),
    0
  );
  checks.push("For sale is one tap, leaving Solana out with a note");
  await bar(page, "All traits").click();
  await dialog
    .getByRole("button", { name: "Remove sale and price filters", exact: true })
    .click();
  const restored = dialog.getByRole("button", { name: "Show 72 Yunipals" });
  await restored.waitFor();
  assert.equal(
    params(page).get("sale"),
    "listed",
    "preview keeps the URL intact"
  );
  await restored.click();
  await waitForStatus(page, "72 OG Yunipals");
  assert.equal(params(page).has("chain"), false);
  assert.equal(params(page).has("sale"), false);
  checks.push(
    "clearing a sale filter counts the restored Solana results before Show"
  );

  // A coin is an explicit choice, even outside the current chain filter.
  await visit(page, "/collection?chain=ethereum");
  await bar(page, "Price").click();
  const pol = page.getByRole("radio", { name: "POL on Polygon", exact: true });
  await pol.click();
  await waitForParam(page, "chain", "polygon");
  const maximum = page.getByLabel("Maximum listing price");
  await maximum.fill("0.1");
  await bar(page, "Show listings").click();
  await waitForParam(page, "priceMax", "0.1");
  await pol.click();
  await page.keyboard.press("Escape");
  assert.equal(params(page).get("priceMax"), "0.1");
  await bar(page, "For sale").click();
  await waitForParam(page, "chain", "ethereum");
  checks.push(
    "a coin switches chains and selecting it again preserves the range"
  );

  await visit(page, "/collection?chain=ethereum&chain=polygon");
  await page.getByRole("combobox", { name: "Sort collection" }).click();
  await page.getByRole("option", { name: "Price: low to high" }).click();
  await bar(page, "BNB on BNB Chain").click();
  await waitForParam(page, "sort", "price-asc");
  assert.equal(params(page).get("currency"), "native");
  assert.deepEqual(params(page).getAll("chain"), ["bnb"]);
  await page.reload();
  await bar(page, "For sale").click();
  await waitForParam(page, "chain", "ethereum,polygon");
  assert.equal(params(page).has("marketReturnChain"), false);
  checks.push(
    "price sort honors the chosen coin and restores EVM chains after reload"
  );

  // A manual switch in one draft must never reinterpret ETH as BNB.
  await visit(page, "/collection");
  await bar(page, "Price").click();
  await page
    .getByRole("radio", { name: "ETH on Ethereum", exact: true })
    .click();
  await maximum.fill("0.1");
  await bar(page, "Show listings").click();
  await waitForParam(page, "priceMax", "0.1");
  await page.keyboard.press("Escape");
  await bar(page, "All traits").click();
  await dialog
    .getByRole("button", { name: /^Chain/ })
    .first()
    .click();
  const draftChains = dialog.getByRole("group", { name: "Chains" });
  for (const name of ["BNB Chain", "Ethereum"])
    await draftChains.getByRole("button", { name, exact: true }).click();
  await show.click();
  await waitForParam(page, "chain", "bnb");
  assert.equal(params(page).get("sale"), "listed");
  for (const key of ["priceMax", "currency", "marketReturnChain"])
    assert.equal(params(page).has(key), false, key);
  checks.push(
    "manual chain changes inside a draft discard the previous coin and price"
  );

  /* Desktop: OG Base and TCG -------------------------------------------- */
  await visit(page, "/collection/og-base");
  await waitForStatus(page, "12 OG Yunipals");
  assert.equal(await bar(page, "Chain").count(), 0, "one chain: no Chain");
  await bar(page, "Type").click();
  await page.getByRole("checkbox", { name: /^Earth/ }).click();
  await waitForParam(page, "t.Type", "Earth");
  assert.equal(new URL(page.url()).pathname, "/collection/og-base");
  await waitForStatus(page, "4 OG Yunipals");
  checks.push("OG Base: no chain choice, traits filter its 12 Yunipals");

  // Price picks a chain's currency, ready for a range.
  await bar(page, "Price").click();
  const price = page.getByRole("group", { name: "Price", exact: true });
  const baseEth = price.getByRole("radio", {
    name: "ETH on Base",
    exact: true
  });
  await baseEth.click();
  await waitForParam(page, "currency", "native");
  assert.equal(params(page).get("sale"), "listed");
  await price.locator('[role=radio][aria-checked="true"]').waitFor();
  assert.equal(await baseEth.getAttribute("aria-checked"), "true");
  await price.getByLabel("Minimum listing price").waitFor();
  await page.keyboard.press("Escape");
  // With a sale filter on, Show still says how many: the marketplace counts.
  await page.getByRole("button", { name: "All traits", exact: true }).click();
  const saleShow = page
    .getByRole("dialog")
    .getByRole("button", { name: /^Show \d+ Yunipals?$/ });
  await saleShow.waitFor();
  const forSale = Number((await saleShow.textContent()).match(/\d+/)[0]);
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await waitForStatus(page, `${forSale} OG Yunipal`);
  await page
    .getByRole("button", { name: "Remove sale and price filters", exact: true })
    .click();
  await page.waitForFunction(
    () => !new URL(location.href).searchParams.has("sale")
  );
  checks.push(
    `a currency from the Price menu, counted in the explorer (${forSale}); chip clears it`
  );

  await visit(page, "/collection/tcg");
  for (const name of ["Type", "Color", "Horn", "Glitter", "Sequence"])
    await bar(page, name).waitFor();
  assert.equal(await bar(page, "Rarity").count(), 0);
  await bar(page, "Sequence").click();
  await page.getByLabel("Sequence from").fill("2");
  await page.keyboard.press("Escape");
  await waitForParam(page, "sequenceMin", "2");
  await bar(page, "Sequence 2+").click();
  await page.getByRole("switch", { name: /^Originals only/ }).click();
  await waitForParam(page, "originalOnly", "true");
  assert.equal(new URL(page.url()).pathname, "/collection/tcg");
  checks.push(
    "TCG bar: its own traits, a sequence kept when Escape closes the menu"
  );
  await page.close();

  /* Phone: one Filters button and the drill-down sheet -------------------- */
  const phone = await open({ width: 390, height: 844 });
  await visit(phone, "/collection");
  await waitForStatus(phone, "72 OG Yunipals");
  const phoneCards = await cardsTop(phone);
  assert.equal(await bar(phone, "Type").count(), 0, "traits are in the sheet");
  await phone.getByRole("button", { name: "Filters", exact: true }).click();
  const sheet = phone.getByRole("dialog");
  await sheet.getByRole("navigation", { name: "Traits" }).waitFor();
  const openPrice = () => sheet.getByRole("button", { name: /^Price/ }).click();
  await openPrice();
  const unlisted = sheet.getByRole("switch", { name: /^Not listed/ });
  await unlisted.click();
  await unlisted.click();
  await sheet.getByText("Nothing chosen yet").waitFor();
  await sheet.getByRole("button", { name: "Show 72 Yunipals" }).click();
  await sheet.waitFor({ state: "hidden" });
  assert.equal(params(phone).has("chain"), false);
  assert.equal(params(phone).has("sale"), false);
  checks.push("undoing Not listed within the sheet restores the whole edition");

  await bar(phone, "Filters").click();
  await sheet.getByRole("button", { name: /^Type/ }).first().click();
  // Phones choose the category and the order from two menus on one line.
  const category = sheet.getByRole("combobox", { name: "Category" });
  const order = sheet.getByRole("combobox", { name: "Order" });
  await category.waitFor();
  const [categoryBox, orderBox] = await Promise.all([
    category.boundingBox(),
    order.boundingBox()
  ]);
  assert.equal(Math.round(categoryBox.y), Math.round(orderBox.y));
  assert.equal(
    await sheet.getByRole("group", { name: "Categories" }).count(),
    0,
    "no category tabs on phones"
  );
  await order.click();
  await phone.getByRole("option", { name: "Rarest" }).click();
  assert.equal(await category.count(), 0, "categories only group by version");
  await order.click();
  await phone.getByRole("option", { name: "By version" }).click();
  await category.waitFor();
  await sheet.getByRole("button", { name: /^Water/ }).click();
  const phoneShow = sheet.getByRole("button", { name: /^Show \d+ Yunipals?$/ });
  await phoneShow.waitFor();
  await phoneShow.click();
  await waitForParam(phone, "t.Type", "Water");
  await phone
    .getByRole("button", { name: "Remove Type: Water filter", exact: true })
    .waitFor();
  assert.equal(
    await cardsTop(phone),
    phoneCards,
    "a phone's chip moves no card"
  );
  const filtersButton = phone.getByRole("button", {
    name: "Filters 1",
    exact: true
  });
  await filtersButton.waitFor();
  // Filters, For sale and the sort's short name share one line.
  const sortButton = phone.getByRole("combobox", { name: "Sort collection" });
  assert.equal((await sortButton.innerText()).trim(), "Rarest");
  const rows = await Promise.all(
    [filtersButton, bar(phone, "For sale"), sortButton].map(
      async (item) => (await item.boundingBox()).y
    )
  );
  assert.ok(
    rows.every((y) => Math.abs(y - rows[0]) < 2),
    `one line: ${rows}`
  );
  const ogHeight = (await filtersButton.boundingBox()).height;
  // Phones: For sale is one tap in the bar, and Price is in the sheet.
  assert.equal(await bar(phone, "Price").count(), 0, "Price is in the sheet");
  await bar(phone, "For sale").click();
  await waitForParam(phone, "sale", "listed");
  await filtersButton.click();
  await sheet.getByRole("button", { name: /^Price/ }).click();
  const sheetPrice = sheet.getByRole("radiogroup", { name: "Price in" });
  await sheetPrice
    .getByRole("radio", { name: "POL on Polygon", exact: true })
    .click();
  await sheet.getByRole("textbox", { name: "Maximum listing price" }).waitFor();
  assert.equal(
    await sheetPrice
      .getByRole("radio", { name: "POL on Polygon", exact: true })
      .getAttribute("aria-checked"),
    "true"
  );
  assert.equal(params(phone).get("currency"), null, "a draft until Show");
  const maxPrice = sheet.getByLabel("Maximum listing price");
  await maxPrice.fill("1e3");
  await sheet
    .getByRole("alert")
    .filter({ hasText: "decimal places" })
    .waitFor();
  const blocked = sheet.getByRole("button", { name: "Check price range" });
  assert.equal(await blocked.isDisabled(), true);
  await sheet.getByRole("button", { name: "Back to all filters" }).click();
  assert.equal(await blocked.isDisabled(), true);
  await openPrice();
  assert.equal(await maxPrice.inputValue(), "1e3");
  assert.equal(params(phone).has("priceMax"), false);
  await maxPrice.fill("0.1");
  await sheet.getByRole("button", { name: /^Show \d+ Yunipals?$/ }).click();
  await waitForParam(phone, "currency", "native");
  await waitForParam(phone, "priceMax", "0.1");
  assert.deepEqual(params(phone).getAll("chain"), ["polygon"]);
  checks.push("phones: For sale in one tap, Price in the Filters sheet");
  assert.ok(
    await phone.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    ),
    "no sideways scrolling"
  );
  await phone.keyboard.press("Escape");
  await visit(phone, "/collection/tcg");
  const tcgFilters = phone.getByRole("button", {
    name: "Filters",
    exact: true
  });
  await tcgFilters.waitFor();
  assert.equal((await tcgFilters.boundingBox()).height, ogHeight);
  checks.push(
    "phone: Filters sheet applies on Show; category and order menus on one line; one-line bar, same Filters button for OG and TCG; popovers stay on screen"
  );

  // The last filter can be removed: an address left with no filters is
  // not mistaken for arriving, which reopens the filters as last left.
  const last = await open({ width: 1440, height: 900 });
  await visit(last, "/collection?t.Color=Red");
  const inUse = last.getByLabel("Filters in use");
  await inUse.getByRole("button", { name: /Color: Red/ }).click();
  await last.waitForFunction(() => location.search === "");
  await inUse.waitFor({ state: "detached" });
  await last.waitForTimeout(500);
  assert.equal(new URL(last.url()).search, "", "the last filter stays removed");
  // Arriving by a link still reopens the filters as last left.
  await visit(last, "/collection?t.Color=Red");
  await inUse.waitFor();
  await last.goto(`${app.origin}/`);
  await last
    .getByRole("link", { name: "Browse the collection" })
    .first()
    .click();
  await last.waitForFunction(() => location.search.includes("t.Color=Red"));
  await last.context().close();
  checks.push("the last filter can be removed; arriving reopens saved filters");

  assert.deepEqual(errors, []);
  console.log(`Collection filter bar UI passed:\n- ${checks.join("\n- ")}`);
} finally {
  await browser.close();
  await server?.close();
}
