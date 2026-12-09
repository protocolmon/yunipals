import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://127.0.0.1:5177" },
    playwright: { type: "string" },
    chromium: { type: "string" }
  }
});
const app = new URL(values.url);
assert.ok(
  app.protocol === "http:" && ["localhost", "127.0.0.1"].includes(app.hostname)
);
const { chromium } = await import(pathToFileURL(values.playwright).href);
const browser = await chromium.launch({
  executablePath: values.chromium,
  args: ["--no-sandbox"]
});
const route = `${app.origin}/collector/0x000000000000000000000000000000000000000c`;
const report = { tests: [] };
try {
  // Loading and failed reads must never describe the wallet as empty. A real
  // empty response can show zero, and Retry must recover to the actual cards.
  const stateContext = await browser.newContext();
  const statePage = await stateContext.newPage();
  const errors = [];
  statePage.on("pageerror", error => errors.push(error.message));
  let state = "loading";
  let releaseLoading;
  const loadingGate = new Promise((resolve) => {
    releaseLoading = resolve;
  });
  let requestStarted;
  const firstRequest = new Promise((resolve) => {
    requestStarted = resolve;
  });
  await stateContext.route("**/*", async (intercepted) => {
    const url = new URL(intercepted.request().url());
    if (url.origin !== app.origin) return intercepted.abort();
    if (!url.pathname.includes("/v2/owners/")) return intercepted.continue();
    requestStarted();
    if (state === "loading") await loadingGate;
    if (state === "error")
      return intercepted.fulfill({
        status: 503,
        json: { error: "database_unavailable" }
      });
    if (state === "empty") {
      const response = await intercepted.fetch();
      const body = await response.json();
      return intercepted.fulfill({
        json: { ...body, items: [], nextCursor: null, previousCursor: null }
      });
    }
    return intercepted.continue();
  });
  await statePage.goto(`${route}?edition=airdrop`);
  await firstRequest;
  assert.equal(
    await statePage.getByText(/Showing 0 visible results/).count(),
    0
  );
  state = "error";
  releaseLoading();
  await statePage
    .getByText(/We couldn’t load this collection right now/)
    .waitFor();
  assert.equal(
    await statePage.getByText(/Showing 0 visible results/).count(),
    0
  );
  state = "empty";
  await statePage.getByRole("button", { name: "Retry", exact: true }).click();
  await statePage.getByText(/Showing 0 visible results/).waitFor();
  state = "success";
  await statePage.reload();
  await statePage.getByText(/Showing 24 visible results/).waitFor();
  await statePage.setViewportSize({ width: 390, height: 844 });
  state = "error";
  await statePage.reload();
  await statePage
    .getByText(/We couldn’t load this collection right now/)
    .waitFor();
  assert.equal(
    await statePage.getByText(/Showing 0 visible results/).count(),
    0
  );
  await stateContext.close();
  assert.deepEqual(errors, []);
  report.tests.push(
    "loading/error/empty/recovery counts on desktop and mobile"
  );

  console.log(JSON.stringify(report));
} finally {
  await browser.close();
}
