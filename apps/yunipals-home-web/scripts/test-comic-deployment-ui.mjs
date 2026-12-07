import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
const directory = process.argv[2];
assert.ok(directory, "Prepared signing package directory required");
const bytes = await readFile(directory + "/deployment.json"),
  plan = JSON.parse(bytes);
const packageHash = createHash("sha256").update(bytes).digest("hex"),
  hash = "0x" + "a".repeat(64);
let state = "waiting",
  tamper = false,
  tracks = 0;
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  if (path === "/status") {
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        packageHash,
        state,
        checkedAt: Date.now(),
        indexedBlock: "12345",
        message:
          state === "indexed"
            ? "Both contracts are deployed and indexed. Arena entries remain paused for service setup."
            : state === "ready"
              ? "Ready for deployment."
              : "Waiting for indexed confirmation."
      })
    );
    return;
  }
  if (path === "/track") {
    tracks++;
    state = "indexing";
    res.setHeader("Content-Type", "application/json");
    res.end("{}");
    return;
  }
  if (path === "/deployment.json") {
    res.end(tamper ? Buffer.concat([bytes, Buffer.from(" ")]) : bytes);
    return;
  }
  const allowed = {
    "/": ["index.html", "text/html"],
    "/launch.js": ["launch.js", "text/javascript"],
    "/cover.webp": ["cover.webp", "image/webp"]
  }[path];
  if (!allowed) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.setHeader("Content-Type", allowed[1]);
  res.end(await readFile(directory + "/" + allowed[0]));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/`;
const require = createRequire(
  new URL("../../yunipals-anime-engine/package.json", import.meta.url)
);
const { chromium } = require("playwright-core");
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BINARY,
  args: ["--no-sandbox"]
});
const output = process.env.COMIC_DEPLOY_UI_OUTPUT ?? "/tmp/comic-deployment-ui";
await mkdir(output, { recursive: true });
async function open(width, mode = "success", address = plan.config.admin) {
  const context = await browser.newContext({
    viewport: { width, height: 900 }
  });
  await context.addInitScript(
    ({ address, mode, hash }) => {
      window.calls = [];
      window.ethereum = {
        request: async ({ method, params }) => {
          window.calls.push({ method, params });
          if (method === "eth_requestAccounts" || method === "eth_accounts")
            return [address];
          if (method === "eth_chainId") return "0x2105";
          if (method === "wallet_switchEthereumChain") return null;
          if (method === "eth_sendTransaction") {
            if (mode === "ambiguous")
              throw Error("Wallet disconnected after submission");
            if (mode === "rejected")
              throw Object.assign(Error("User rejected"), { code: 4001 });
            return hash;
          }
          throw Error("Forbidden wallet RPC read: " + method);
        }
      };
    },
    { address, mode, hash }
  );
  const page = await context.newPage();
  page.on("pageerror", (e) => {
    throw e;
  });
  await page.route("**/*", (route) => {
    assert.ok(
      route.request().url().startsWith(url),
      "No external RPC or scripts"
    );
    return route.continue();
  });
  await page.goto(url);
  await page.getByText(plan.config.admin, { exact: true }).waitFor();
  return { page, context };
}
try {
  for (const width of [390, 1440]) {
    state = "waiting";
    const { page, context } = await open(width);
    await page.getByRole("button", { name: "Connect wallet" }).click();
    const send = page.getByRole("button", {
      name: "Deploy arena + comic collection"
    });
    assert.equal(await send.isDisabled(), true);
    state = "ready";
    await page.waitForFunction(() => !document.getElementById("send").disabled);
    await send.click();
    await page.waitForFunction(() =>
      document.getElementById("hash").value.startsWith("0x")
    );
    await page
      .getByText("Waiting for indexed confirmation.", { exact: true })
      .waitFor();
    assert.equal(await send.isDisabled(), true);
    const tx = (await page.evaluate(() => window.calls)).find(
      (x) => x.method === "eth_sendTransaction"
    ).params[0];
    assert.equal(tx.data, plan.transaction.data);
    assert.equal(tx.nonce, "0x" + plan.transaction.nonce.toString(16));
    assert.equal(tx.value, "0x0");
    await page.reload();
    await page
      .getByText("Waiting for indexed confirmation.", { exact: true })
      .waitFor();
    assert.equal(
      (await page.evaluate(() => window.calls)).filter(
        (x) => x.method === "eth_sendTransaction"
      ).length,
      0
    );
    state = "indexed";
    await page.getByText(/Both contracts are deployed and indexed/).waitFor();
    assert.equal(await send.isDisabled(), true);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth
      ),
      false
    );
    await page.screenshot({
      path: `${output}/deployment-${width}.png`,
      fullPage: true
    });
    await context.close();
  }
  for (const mode of ["ambiguous", "rejected"]) {
    state = "ready";
    const { page, context } = await open(390, mode);
    await page.getByRole("button", { name: "Connect wallet" }).click();
    await page
      .getByRole("button", { name: "Deploy arena + comic collection" })
      .click();
    await page.waitForFunction(
      () => document.getElementById("error").textContent.length > 0
    );
    await page.reload();
    await page.getByRole("button", { name: "Connect wallet" }).click();
    await page.waitForFunction(
      () => !document.getElementById("connect").disabled
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Deploy arena + comic collection" })
        .isDisabled(),
      mode === "ambiguous"
    );
    await context.close();
  }
  state = "ready";
  const wrong = await open(390, "success", "0x" + "1".repeat(40));
  await wrong.page.getByRole("button", { name: "Connect wallet" }).click();
  await wrong.page
    .getByText(/Select the required arena admin wallet/)
    .waitFor();
  assert.equal(
    await wrong.page
      .getByRole("button", { name: "Deploy arena + comic collection" })
      .isDisabled(),
    true
  );
  await wrong.context.close();
  tamper = true;
  const context = await browser.newContext(),
    page = await context.newPage();
  await page.goto(url);
  await page.getByText(/Deployment package fingerprint changed/).waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Deploy arena + comic collection" })
      .isDisabled(),
    true
  );
  await context.close();
  assert.ok(tracks >= 4);
  console.log(
    "Deployment browser checks passed: exact wallet payload; no RPC reads; delayed indexing; reload; ambiguous submission; rejection; wrong wallet; package tampering; 390px/1440px."
  );
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}
