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
assert.ok(["localhost", "127.0.0.1"].includes(app.hostname));
const { chromium } = await import(
  values.playwright ? pathToFileURL(values.playwright).href : "playwright-core"
);
const browser = await chromium.launch({
  executablePath: values.chromium,
  args: ["--no-sandbox"]
});
const errors = [];
const requests = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 }
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.includes("/__fixtures/")) requests.push(url);
  });
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === app.origin
      ? route.continue()
      : route.abort()
  );
  const visit = async (query) => {
    await page.goto(`${app.origin}/collection?${query}`);
    await page.locator("article").first().waitFor();
    assert.equal(
      await page
        .getByRole("navigation", { name: "Yunipals collections", exact: true })
        .getByRole("link", { name: /^OG(?: Collection)?$/, exact: true })
        .getAttribute("aria-current"),
      "page"
    );
    assert.equal(
      await page.getByText("Browse Exomon on Solana", { exact: true }).count(),
      0
    );
  };
  // The address's chains, reading /collection/exomon as `chain=solana`:
  // Solana on its own is the Exomon view, which has its own address.
  const chains = () => {
    const url = new URL(page.url());
    return [
      ...url.searchParams.getAll("chain"),
      ...(url.pathname === "/collection/exomon" ? ["solana"] : [])
    ];
  };
  const waitQuery = async (key, value) =>
    page.waitForFunction(
      ({ key, value }) => {
        const query = new URLSearchParams(location.search);
        if (location.pathname === "/collection/exomon")
          query.append("chain", "solana");
        return query.get(key) === value;
      },
      { key, value }
    );
  const select = async (locator, option) => {
    await locator.click();
    await page.getByRole("option", { name: option, exact: true }).click();
  };
  // Chains and sale filters sit in the filter bar's popovers.
  const popover = async (name, group) => {
    const panel = page.getByRole("group", { name: group, exact: true });
    if (!(await panel.isVisible()))
      await page
        .locator("main")
        .getByRole("button", {
          name: name === "Chain" ? /^Chain(?:\s*\d+)?$/ : name,
          exact: true
        })
        .click();
    return panel;
  };
  const chain = async (name) =>
    (await popover("Chain", "Chains"))
      .getByRole("button", { name, exact: true })
      .click();
  const sale = async (name) =>
    (await popover("For sale", "For sale"))
      .getByRole("button", { name })
      .click();
  await visit("edition=og");
  assert.ok(
    (await page.getByText("Price unavailable", { exact: true }).count()) > 0
  );
  assert.ok(
    requests.some(
      (url) =>
        url.pathname.endsWith("/tokens") &&
        url.searchParams.get("chain") === "solana"
    )
  );
  assert.ok(
    requests.some(
      (url) =>
        url.pathname.endsWith("/tokens") &&
        url.searchParams.getAll("chain").join(",") === "ethereum,polygon,bnb"
    )
  );
  await page.getByRole("button", { name: "Load more Yunipals" }).click();
  await page
    .locator('article a[href^="/collection/ethereum/"]')
    .first()
    .waitFor();
  await chain("Solana");
  await waitQuery("chain", "solana");
  await chain("Ethereum");
  await page.waitForFunction(
    () =>
      [
        ...new URLSearchParams(location.search).getAll("chain"),
        ...(location.pathname === "/collection/exomon" ? ["solana"] : [])
      ].join(",") === "ethereum,solana"
  );

  // A currency narrows to its chain at once; a range applies in it, and
  // clearing brings Solana back, after a reload too.
  const price = async (name) =>
    (await popover("Price", "Price"))
      .getByRole("radio", { name, exact: true })
      .click();
  await price("ETH on Ethereum");
  await waitQuery("currency", "native");
  assert.deepEqual(chains(), ["ethereum"]);
  assert.equal(await page.locator("dialog[open]").count(), 0, "no dialog");
  const priceMenu = await popover("Price", "Price");
  await priceMenu
    .getByRole("textbox", { name: "Minimum listing price" })
    .fill("0.1");
  await priceMenu.getByRole("button", { name: "Show listings" }).click();
  await waitQuery("priceMin", "0.1");
  await page
    .locator("main p[aria-live=polite]")
    .filter({ hasText: "Solana has no listings" })
    .waitFor();
  await page.reload();
  await page
    .getByRole("button", { name: "Remove sale and price filters" })
    .click();
  await page.waitForFunction(
    () =>
      [
        ...new URLSearchParams(location.search).getAll("chain"),
        ...(location.pathname === "/collection/exomon" ? ["solana"] : [])
      ].join(",") === "ethereum,solana"
  );

  // For sale is one tap over every chain; a chain picked by hand afterwards
  // ends the way back.
  await visit("edition=og");
  await page
    .locator("main")
    .getByRole("button", { name: "For sale", exact: true })
    .click();
  await waitQuery("sale", "listed");
  assert.deepEqual(chains(), ["ethereum", "polygon", "bnb"]);
  await chain("Ethereum");
  await page
    .getByRole("button", { name: "Remove sale and price filters" })
    .click();
  await waitQuery("sale", null);
  assert.deepEqual(chains(), ["polygon", "bnb"]);

  // A price sort over every chain asks which currency, without choosing one.
  await visit("edition=og");
  await select(
    page.getByRole("combobox", { name: "Sort collection" }),
    "Price: low to high"
  );
  const question = page.getByRole("region", { name: "Sort by price" });
  await question.waitFor();
  assert.equal(new URL(page.url()).searchParams.get("sort"), null);
  await question
    .getByRole("button", { name: "BNB on BNB Chain", exact: true })
    .click();
  await waitQuery("sort", "price-asc");
  assert.equal(new URL(page.url()).searchParams.get("currency"), "native");
  assert.deepEqual(chains(), ["bnb"]);
  await question.waitFor({ state: "detached" });
  await page
    .getByRole("button", { name: "Remove sale and price filters" })
    .click();
  await waitQuery("chain", null);

  // Mobile: Solana alone gives way to every chain with listings in one tap.
  await page.setViewportSize({ width: 390, height: 844 });
  await visit("edition=og&chain=solana");
  assert.equal(
    await page
      .locator("main")
      .getByRole("button", { name: "Chain", exact: true })
      .count(),
    0,
    "phone traits and chains are in the Filters sheet"
  );
  await page
    .locator("main")
    .getByRole("button", { name: "For sale", exact: true })
    .click();
  await waitQuery("sale", "listed");
  assert.equal(chains().includes("solana"), false);
  await page
    .getByRole("button", { name: "Remove sale and price filters" })
    .click();
  await waitQuery("chain", "solana");
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth
    ),
    false
  );
  assert.deepEqual(errors, []);
  assert.ok(
    requests.some(
      (url) =>
        url.pathname.endsWith("/v2/market/tokens") &&
        url.searchParams.get("priceMin") === "0.1"
    )
  );
  console.log(
    "OG Solana desktop/mobile filtering, one-tap sale filters, currency choice, reload restoration and manual chain overrides passed."
  );
} finally {
  await browser.close();
}
