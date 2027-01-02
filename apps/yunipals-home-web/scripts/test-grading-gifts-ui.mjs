import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { createServer, transformWithEsbuild } from "vite";
import { privateKeyToAccount } from "viem/accounts";
import {
  verifyTypedData,
  decodeFunctionData,
  encodeEventTopics,
  encodeAbiParameters,
  parseAbi
} from "viem";
const { values } = parseArgs({
  options: {
    playwright: { type: "string" },
    chromium: { type: "string" },
    screenshot: { type: "string" }
  }
});
const root = fileURLToPath(new URL("..", import.meta.url));
const addr = (n) => `0x${n.toString(16).padStart(40, "0")}`;
const secret = `0x${"0".repeat(63)}1`,
  signer = privateKeyToAccount(secret);
const config = {
  chainId: 8453,
  cards: addr(1),
  usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  grading: addr(3),
  registry: addr(4),
  collection: addr(5),
  gifts: addr(6),
  promo: addr(7),
  escrow: addr(8),
  paused: false,
  sponsored: true
};
const gift = {
  id: "1",
  tokenId: "508",
  owner: config.escrow,
  creator: addr(10),
  config,
  image: "/images/portals/dragon-before.webp",
  usdcAmount: "2000000",
  ethAmount: "1000000000000000",
  opened: false,
  alreadyGraded: false,
  nonce: "1",
  link: {
    depositor: addr(10),
    signer: signer.address,
    expiresAt: String(Math.floor(Date.now() / 1000) + 31536000),
    version: "1",
    available: true
  },
  now: String(Math.floor(Date.now() / 1000)),
  sponsored: true
};
const createdGift = {
  ...gift,
  id: "2",
  usdcAmount: "1000000",
  ethAmount: "500000000000000",
  owner: addr(9),
  opened: false,
  link: { ...gift.link, available: false }
};
const createdLog = {
  address: config.gifts,
  topics: encodeEventTopics({
    abi: parseAbi([
      "event GiftCreated(uint256 indexed giftId, uint256 indexed tokenId, address indexed creator, uint256 usdcAmount, uint256 ethAmount)"
    ]),
    eventName: "GiftCreated",
    args: { giftId: 2n, tokenId: 506n, creator: addr(9) }
  }),
  data: encodeAbiParameters(
    [{ type: "uint256" }, { type: "uint256" }],
    [1000000n, 500000000000000n]
  )
};
const modules = {
  "virtual:gift-wallet.ts": `import {useState} from 'react';export const useAccount=()=>{const[address,setAddress]=useState('${addr(9)}');window.__setGiftAccount=setAddress;return{address,chainId:window.__walletChain ?? 8453};};export const useWalletClient=()=>({data:{sendTransaction:async(tx)=>{await window.__walletGate;if(window.__rejectWallet)throw new Error('Transaction cancelled in your wallet.');window.__sent.push({...tx,value:tx.value.toString()});return '0x'+window.__sent.length.toString(16).padStart(64,'0');}}});export const useSwitchChain=()=>({switchChain:()=>{}});export const useConnectModal=()=>({openConnectModal:()=>{}});
 export const usePublicClient=({chainId})=>{window.__balanceChain=chainId;return({getBalance:async({address})=>window.__readGiftBalance('ETH',address),getBlock:async()=>({timestamp:BigInt(Math.floor(Date.now()/1000))}),call:async()=>({}),waitForTransactionReceipt:async({hash,onReplaced})=>{window.__waited.push(hash);await window.__receiptGate;if(window.__receiptFailure)throw new Error('RPC unavailable');if(window.__cancelReplacement){onReplaced({reason:'cancelled',transaction:{hash:'0x'+'b'.repeat(64)}});}return {status:window.__revert?'reverted':'success',transactionHash:hash,logs:[${JSON.stringify(createdLog)}]};},readContract:async({address,functionName,args})=>functionName==='ownerOf'?'${addr(9)}':['historyCount','allowance'].includes(functionName)?0n:functionName==='balanceOf'?window.__readGiftBalance('USDC',args[0]):({cards:'${config.cards}',usdc:'${config.usdc}',promoRegistry:'${config.promo}',issuer:'${config.gifts}',linkEscrow:'${config.escrow}',gifts:'${config.gifts}',grading:'${config.grading}'}[functionName])});};`,
  "virtual:gift-entry.tsx": `import React from 'react';import{createRoot}from'react-dom/client';import{BrowserRouter,Routes,Route,useNavigate,useLocation}from'react-router-dom';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{GradingGiftPage}from'/src/pages/portals/GradingGiftPage';import{environment}from'/src/environment';import'/src/globals.css';environment.portalApiUrl=location.origin+'/fixture';environment.portalGrading='${config.grading}';environment.portalChainId=8453;window.__readGiftBalance=async(symbol,account)=>{await window.__balanceGate;if(window.__balanceFailure===symbol)throw new Error('RPC unavailable');return account==='${addr(9)}'?(symbol==='USDC'?25500000n:12345000000000000n):0n;};window.__sent=[];window.__waited=[];function Navigation(){window.__giftNavigate=useNavigate();const location=useLocation();return <output hidden data-testid="location">{location.pathname+location.search+location.hash}</output>;}const query=new QueryClient({defaultOptions:{queries:{retry:false}}});createRoot(document.getElementById('root')).render(<React.StrictMode><QueryClientProvider client={query}><BrowserRouter><Navigation/><Routes><Route path='/grading/gifts/:giftId' element={<GradingGiftPage/>}/><Route path='/grading/gifts' element={<GradingGiftPage/>}/><Route path='/grading' element={<h1>Grading destination</h1>}/></Routes></BrowserRouter></QueryClientProvider></React.StrictMode>);`
};
const cacheDir = await mkdtemp(join(tmpdir(), "gift-ui-"));
const server = await createServer({
  root,
  cacheDir,
  configFile: false,
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: {
      "@": `${root}/src`,
      "@protopals/yunipals-market-core": fileURLToPath(
        new URL("../../../packages/yunipals-market-core/src", import.meta.url)
      )
    }
  },
  server: { host: "127.0.0.1", port: 0, hmr: false },
  plugins: [
    {
      name: "gift-fixtures",
      enforce: "pre",
      resolveId(id) {
        if (modules[id]) return "\0" + id;
        if (id === "wagmi" || id === "@rainbow-me/rainbowkit")
          return "\0virtual:gift-wallet.ts";
      },
      load(id) {
        if (modules[id.slice(1)])
          return transformWithEsbuild(modules[id.slice(1)], id.slice(1), {
            loader: "tsx",
            jsx: "automatic"
          });
      },
      configureServer(vite) {
        vite.middlewares.use(async (req, res, next) => {
          if (!req.url?.startsWith("/grading")) return next();
          res.setHeader("Content-Type", "text/html");
          res.end(
            await vite.transformIndexHtml(
              req.url,
              '<html><meta name="viewport" content="width=device-width, initial-scale=1"><body><div id="root"></div><script type="module" src="/@id/__x00__virtual:gift-entry.tsx"></script></body></html>'
            )
          );
        });
      }
    }
  ]
});
let browser;
try {
  await server.listen();
  const { chromium } = await import(
    values.playwright ? pathToFileURL(values.playwright).href : "playwright"
  );
  browser = await chromium.launch({
    executablePath: values.chromium,
    headless: true,
    args: ["--no-sandbox"]
  });
  const page = await browser.newPage({
      viewport: { width: 1280, height: 1000 }
    }),
    errors = [],
    requests = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let releaseGift;
  const giftGate = new Promise((resolve) => {
    releaseGift = resolve;
  });
  let releaseHistory;
  const historyGate = new Promise((resolve) => {
    releaseHistory = resolve;
  });
  let claims = 0;
  let preflightFailures = 0;
  const relayBodies = [];
  let relayMode = "normal";
  let historyMode = "rows";
  const historyEvents = [
    { name: "GiftCreated", hash: `0x${"c".repeat(64)}`, block: "99" },
    { name: "Transfer", hash: `0x${"c".repeat(64)}`, block: "99" }
  ];
  await page.route("**/*", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    requests.push(
      request.url() +
        (request.postData() ?? "") +
        JSON.stringify(request.headers())
    );
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (url.pathname === "/fixture/v1/portals/gifts/config")
      return route.fulfill({ json: config });
    if (url.pathname === "/fixture/v1/portals/gifts/2")
      return route.fulfill({ json: createdGift });
    if (url.pathname === "/fixture/v1/portals/gifts/2/history")
      return route.fulfill({
        json: { indexedThroughBlock: "100", events: [] }
      });
    if (url.pathname === "/fixture/v1/portals/gifts/1") {
      await giftGate;
      return route.fulfill({ json: gift });
    }
    if (url.pathname === "/fixture/v1/portals/gifts/1/history") {
      await historyGate;
      return route.fulfill(
        historyMode === "error"
          ? { status: 503, json: { error: "Unavailable" } }
          : {
              json: {
                indexedThroughBlock: "100",
                events: historyMode === "empty" ? [] : historyEvents
              }
            }
      );
    }
    if (url.pathname === "/fixture/v1/portals/gifts/relay") {
      relayBodies.push(request.postData());
      if (preflightFailures > 0) {
        preflightFailures--;
        return route.fulfill({
          status: 503,
          headers: { "Retry-After": "1" },
          json: {
            error:
              "Gift opening is temporarily unavailable. No transaction was submitted. Please try again shortly.",
            code: "gift_preflight_unavailable"
          }
        });
      }
      if (relayMode === "unavailable")
        return route.fulfill({
          status: 503,
          json: {
            error:
              "Sponsorship is unavailable. You can submit with your wallet."
          }
        });
      if (relayMode === "network-error")
        return route.fulfill({
          status: 503,
          json: { error: "Portals are temporarily unavailable." }
        });
      const body = JSON.parse(request.postData());
      claims++;
      assert.equal(body.recipient.toLowerCase(), addr(9));
      assert(["claim", "claim-open"].includes(body.action));
      assert(
        await verifyTypedData({
          address: signer.address,
          domain: {
            name: "YunipalsGiftLinks",
            version: "1",
            chainId: 8453,
            verifyingContract: config.escrow
          },
          primaryType: "ClaimGift",
          types: {
            ClaimGift: [
              { name: "giftId", type: "uint256" },
              { name: "version", type: "uint256" },
              { name: "recipient", type: "address" },
              { name: "open", type: "bool" },
              { name: "deadline", type: "uint64" }
            ]
          },
          message: {
            giftId: 1n,
            version: 1n,
            recipient: addr(9),
            open: body.action === "claim-open",
            deadline: BigInt(body.deadline)
          },
          signature: body.signature
        })
      );
      gift.opened = body.action === "claim-open";
      gift.owner = addr(9);
      gift.link.available = false;
      return route.fulfill({
        json: { hash: `0x${"a".repeat(64)}`, state: "submitted" }
      });
    }
    return route.continue();
  });
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await page.goto(`${origin}/grading/gifts/1#${secret}`);
  await page
    .getByRole("status")
    .filter({ hasText: "Loading gift contents…" })
    .locator(".yunipals-loader-mark")
    .waitFor();
  const loadingHistory = page.getByRole("region", {
    name: "Gift history",
    exact: true
  });
  await loadingHistory.locator("summary").click();
  await loadingHistory
    .getByRole("status")
    .filter({ hasText: "Loading gift history…" })
    .locator(".yunipals-loader-mark")
    .waitFor();
  releaseGift();
  releaseHistory();
  await page
    .getByRole("button", { name: "Open your gift", exact: true })
    .waitFor();
  assert.equal(page.url(), `${origin}/grading/gifts/1#${secret}`);
  await page.reload();
  await page
    .getByRole("button", { name: "Open your gift", exact: true })
    .waitFor();
  assert.equal(page.url(), `${origin}/grading/gifts/1#${secret}`);
  assert.equal(claims, 0);
  // Pasting a link into an already-open gift page only changes the fragment.
  // Exercise native browser navigation as well as React Router without reloads.
  const openGift = page.getByRole("button", {
    name: "Open your gift",
    exact: true
  });
  const invalidLink = page.getByText(
    "This link is missing its secret, expired, replaced or already claimed. Ask the sender for the current link.",
    { exact: true }
  );
  await page.evaluate(() => {
    window.__navigationMarker = true;
    window.location.hash = "";
  });
  await invalidLink.waitFor();
  assert.equal(await openGift.count(), 0);
  await page.evaluate((key) => {
    window.location.hash = key;
  }, secret);
  await openGift.waitFor();
  await page.goBack();
  await invalidLink.waitFor();
  await page.goForward();
  await openGift.waitFor();
  // A well-formed but incorrect secret must replace the old valid secret too.
  await page.evaluate(() => {
    window.location.hash = `0x${"0".repeat(63)}2`;
  });
  await invalidLink.waitFor();
  assert.equal(await openGift.count(), 0);
  await page.evaluate(
    (key) => window.__giftNavigate(`/grading/gifts/1#${key}`),
    secret
  );
  await openGift.waitFor();
  await page.evaluate(() => window.__giftNavigate("/grading/gifts/1#invalid"));
  await invalidLink.waitFor();
  assert.equal(await openGift.count(), 0);
  await page.evaluate(
    (key) => window.__giftNavigate(`/grading/gifts/1#${key}`),
    secret
  );
  await openGift.waitFor();
  assert.equal(await page.evaluate(() => window.__navigationMarker), true);
  assert.equal(page.url(), `${origin}/grading/gifts/1#${secret}`);
  assert.equal(claims, 0);
  assert.equal(await page.evaluate(() => window.__sent.length), 0);
  assert.equal(
    await page.getByText("Transaction options", { exact: true }).count(),
    0
  );
  assert.equal(await page.getByRole("checkbox").count(), 0);
  await page.evaluate(() => window.__setGiftAccount(undefined));
  await page
    .getByRole("button", { name: "Connect wallet to receive your gift" })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Open your gift", exact: true })
      .count(),
    0
  );
  assert.equal(
    await page
      .getByRole("button", { name: "View Yunipals card 508 larger" })
      .count(),
    0
  );
  await page
    .getByRole("img", {
      name: "A sealed holographic Yunipals gift pack with a golden bow"
    })
    .waitFor();
  await page.screenshot({
    path: "/tmp/yunipals-gift-pack-desktop.png",
    fullPage: true
  });
  await page.evaluate((account) => window.__setGiftAccount(account), addr(9));
  await page
    .getByRole("button", { name: "Open your gift", exact: true })
    .waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  await page
    .getByRole("button", { name: "View Yunipals gift pack larger" })
    .scrollIntoViewIfNeeded();
  await page.waitForFunction(() => {
    const img = document.querySelector(
      'img[alt="A sealed holographic Yunipals gift pack with a golden bow"]'
    );
    return img?.complete && img.naturalWidth > 0;
  });
  assert.equal(
    await page
      .getByRole("button", { name: "View Yunipals card 508 larger" })
      .count(),
    0
  );
  assert.equal(await page.getByText("Card #508", { exact: false }).count(), 0);
  await page
    .getByText("A gift pack for your first grading", { exact: true })
    .waitFor();
  assert.equal(await page.getByText(/USDC|ETH/).count(), 0);
  await page.screenshot({
    path: "/tmp/yunipals-gift-pack-mobile.png",
    fullPage: true
  });
  if (values.screenshot)
    await page.screenshot({ path: values.screenshot, fullPage: true });
  preflightFailures = 1;
  await page.evaluate(() => {
    window.__receiptFailure = true;
  });
  await page
    .getByRole("button", { name: "Open your gift", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Your gift transaction" });
  await dialog
    .getByText(
      "Reconnecting to open your gift… No transaction has been submitted."
    )
    .waitFor();
  await dialog.getByRole("button", { name: "Check status" }).waitFor();
  assert.equal(relayBodies.length, 2);
  assert.equal(
    relayBodies[0],
    relayBodies[1],
    "Recovery must reuse the exact signed authorization"
  );
  assert.equal(claims, 1);
  assert.equal(
    await page.getByRole("dialog", { name: "Yunipals pack opening" }).count(),
    0
  );
  assert.equal(
    await page
      .getByRole("button", { name: "View Yunipals card 508 larger" })
      .count(),
    0
  );
  assert.equal(
    await dialog
      .getByRole("link", { name: "View transaction" })
      .getAttribute("href"),
    `https://basescan.org/tx/0x${"a".repeat(64)}`
  );
  await page.evaluate(() => {
    window.__receiptFailure = false;
  });
  await dialog.getByRole("button", { name: "Check status" }).click();
  const opening = page.getByRole("dialog", { name: "Yunipals pack opening" });
  await opening.waitFor();
  assert.equal(await dialog.isVisible(), false);
  await opening.getByRole("button", { name: "Rip pack seal" }).click();
  await opening
    .getByRole("button", { name: "Grade my card", exact: true })
    .waitFor();
  assert.equal(await page.getByText(/USDC|ETH/).count(), 0);
  await page.screenshot({ path: "/tmp/yunipals-gift-reveal-mobile.png" });
  assert.equal(
    await opening
      .getByRole("button", { name: "Grade my card" })
      .evaluate((el) => el === document.activeElement),
    true
  );
  await opening.getByRole("button", { name: "Grade my card" }).click();
  await page.getByRole("heading", { name: "Grading destination" }).waitFor();
  assert.equal(
    await page.getByTestId("location").textContent(),
    "/grading?card=508"
  );
  assert.equal(claims, 1);
  assert(!requests.some((request) => request.includes(secret)));
  await page.goto(`${origin}/grading/gifts/1#${secret}`);
  await page.reload();
  await page.getByText("View the card and its history").waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Open your gift", exact: true })
      .count(),
    0
  );
  // Creation reads balances from the gift chain, even if the wallet is on another network.
  await page.evaluate(() => {
    window.__walletChain = 1;
  });
  assert.equal(
    await page
      .getByRole("link", { name: "Grading portals", exact: true })
      .count(),
    0
  );
  assert.equal(
    await page
      .getByRole("link", { name: "Create a gift", exact: true })
      .count(),
    0
  );
  await page.evaluate(() => window.__giftNavigate("/grading/gifts"));
  await page
    .getByRole("heading", { name: "One card. Its first grading." })
    .waitFor();
  for (const label of ["USDC included", "ETH included"]) {
    assert.equal(await page.getByLabel(label, { exact: true }).count(), 0);
  }
  const costDetails = page.locator("details").filter({
    has: page.locator("summary", { hasText: "Cost and wallet details" })
  });
  assert.equal(await costDetails.getAttribute("open"), null);
  assert.equal(
    await page.getByText("Balance: 25.5 USDC", { exact: true }).isVisible(),
    false
  );
  await costDetails.locator("summary").click();
  await page.getByText("Balance: 25.5 USDC", { exact: true }).waitFor();
  await page.getByText("Balance: 0.012345 ETH", { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.__balanceChain), 8453);
  for (const label of ["TCG card ID", "Manage an existing gift"]) {
    const input = page.getByLabel(label, { exact: true });
    assert(await input.evaluate((el) => el.classList.contains("rounded-full")));
  }
  const refresh = page.getByRole("button", { name: "Refresh wallet balances" });
  await page.evaluate(() => {
    window.__balanceGate = new Promise((resolve) => {
      window.__releaseBalances = resolve;
    });
  });
  await refresh.click();
  await page.waitForFunction(
    () =>
      document.querySelector('[aria-label="Refresh wallet balances"]').disabled
  );
  await page.evaluate(() => {
    window.__releaseBalances();
  });
  await page.waitForFunction(
    () =>
      !document.querySelector('[aria-label="Refresh wallet balances"]').disabled
  );
  assert.equal(
    await page.getByLabel("USDC included", { exact: true }).count(),
    0
  );
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 1000 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await page.screenshot({
      path: `/tmp/yunipals-grading-gift-balances-${width}.png`,
      fullPage: true
    });
  }
  await page.evaluate(() => {
    window.__setGiftAccount(undefined);
  });
  await page
    .getByText("Connect wallet to see balance", { exact: true })
    .first()
    .waitFor();
  assert.equal(
    await page.getByText("Balance: 25.5 USDC", { exact: true }).count(),
    0
  );
  await page.evaluate((account) => {
    window.__setGiftAccount(account);
  }, addr(10));
  await page.getByText("Balance: 0 USDC", { exact: true }).waitFor();
  await page.getByText("Balance: 0 ETH", { exact: true }).waitFor();
  await page.evaluate(() => {
    window.__balanceFailure = "ETH";
  });
  await refresh.click();
  await page.getByText("Balance unavailable", { exact: true }).waitFor();
  assert.equal(
    await page.getByText("Balance: 0 ETH", { exact: true }).count(),
    0
  );
  await page.getByText("Balance: 0 USDC", { exact: true }).waitFor();
  await page.evaluate(() => {
    window.__balanceFailure = undefined;
  });
  await refresh.click();
  await page.getByText("Balance: 0 ETH", { exact: true }).waitFor();
  // Every creation step uses the shared dialog; rejection never broadcasts.
  await page.evaluate((account) => {
    window.__walletChain = 8453;
    window.__setGiftAccount(account);
    window.__rejectWallet = true;
  }, addr(9));
  await page.getByLabel("TCG card ID", { exact: true }).fill("506");
  // The balance can fall after the page loads. Stop before asking for card approval.
  await page.getByText("Balance: 25.5 USDC", { exact: true }).waitFor();
  const quotes = page.locator('a[href^="https://www.bitpont.com/"]');
  assert.equal(await quotes.count(), 0);
  await page.evaluate(() => {
    window.__originalBalance = window.__readGiftBalance;
    window.__readGiftBalance = async (symbol) =>
      symbol === "USDC" ? 999999n : 12345000000000000n;
  });
  await page.getByRole("button", { name: "Create gift", exact: true }).click();
  await dialog.getByText(/You need 0\.000001 USDC more/).waitFor();
  assert.equal(await page.evaluate(() => window.__sent.length), 0);
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByText("Get USDC on Base", { exact: true }).click();
  assert.deepEqual(
    await quotes.evaluateAll((links) => links.map((link) => link.href)),
    [
      "https://www.bitpont.com/swap/base/eth/usdc/#swap-workspace",
      "https://www.bitpont.com/bridge/solana/usdc/base/usdc/#bridgeTicket",
      "https://www.bitpont.com/bridge/ethereum/usdc/base/usdc/#bridgeTicket"
    ]
  );
  await page.evaluate(() => {
    window.__readGiftBalance = async () => 0n;
  });
  await refresh.click();
  await page.getByText(/You need 1 USDC and 0\.0005 ETH more/).waitFor();
  assert.equal(await quotes.count(), 0);
  await page.evaluate(() => {
    window.__readGiftBalance = window.__originalBalance;
  });
  await refresh.click();
  await page.getByText("Balance: 25.5 USDC", { exact: true }).waitFor();
  assert.equal(await quotes.count(), 0);
  await page.getByRole("button", { name: "Create gift", exact: true }).click();
  await dialog.getByText("Transaction cancelled in your wallet.").waitFor();
  assert.equal(await page.evaluate(() => window.__sent.length), 0);
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page.evaluate(() => {
    window.__rejectWallet = false;
    window.__walletGate = new Promise((resolve) => {
      window.__releaseWallet = resolve;
    });
    window.__receiptGate = new Promise((resolve) => {
      window.__releaseReceipt = resolve;
    });
  });
  await page.getByRole("button", { name: "Create gift", exact: true }).click();
  await dialog.getByText("Approve card", { exact: true }).waitFor();
  await dialog.getByText("Confirm in your wallet.", { exact: true }).waitFor();
  await page.evaluate(() => window.__releaseWallet());
  await dialog
    .getByText("Waiting for confirmation…", { exact: true })
    .waitFor();
  assert.equal(await page.evaluate(() => window.__sent.length), 1);
  // Hold the next wallet prompt to observe the USDC step separately.
  await page.evaluate(() => {
    window.__walletGate = new Promise((resolve) => {
      window.__releaseWallet = resolve;
    });
    window.__releaseReceipt();
  });
  await dialog.getByText("Approve USDC", { exact: true }).waitFor();
  await page.evaluate(() => window.__releaseWallet());
  await dialog.getByRole("button", { name: "Done", exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.__sent.length), 3);
  assert.deepEqual(
    await page.evaluate(() => window.__sent.map((tx) => tx.to)),
    [config.cards, config.usdc, config.gifts]
  );
  assert.equal(
    await page.evaluate(() => window.__sent[2].value),
    "500000000000000"
  );
  const createCall = decodeFunctionData({
    abi: parseAbi([
      "function create(uint256 tokenId, uint256 usdcAmount) payable returns (uint256)"
    ]),
    data: await page.evaluate(() => window.__sent[2].data)
  });
  assert.equal(createCall.functionName, "create");
  assert.deepEqual(createCall.args, [506n, 1000000n]);
  const approval = decodeFunctionData({
    abi: parseAbi([
      "function approve(address spender, uint256 amount) returns (bool)"
    ]),
    data: await page.evaluate(() => window.__sent[1].data)
  });
  assert.deepEqual(approval.args, [config.gifts, 1000000n]);
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page
    .getByRole("heading", { name: "Grading gift #2", exact: true })
    .waitFor();
  // Replacement cancellations must stop before depositing the gift.
  await page.evaluate(() => {
    window.__cancelReplacement = true;
  });
  await page.getByRole("button", { name: "Share gift", exact: true }).click();
  await dialog
    .getByText("The transaction was cancelled in your wallet.")
    .waitFor();
  assert.equal(await page.evaluate(() => window.__sent.length), 4);
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page.evaluate(() => {
    window.__cancelReplacement = false;
    window.__revert = true;
  });
  await page.getByRole("button", { name: "Share gift", exact: true }).click();
  await dialog
    .getByText("The transaction reverted. Your gift was not changed.")
    .waitFor();
  assert.equal(await page.evaluate(() => window.__sent.length), 5);
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page.evaluate(() => {
    window.__revert = false;
  });
  await page.getByRole("button", { name: "Share gift", exact: true }).click();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  const giftLink = await page
    .getByLabel("Gift link", { exact: true })
    .inputValue();
  assert.match(giftLink, /\/grading\/gifts\/2#0x[0-9a-f]{64}$/);
  assert.equal(await page.evaluate(() => window.__sent.length), 7);
  assert(!requests.some((request) => request.includes(giftLink.split("#")[1])));
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (data) => {
        window.__shared = data;
      }
    });
  });
  await page.getByRole("button", { name: "Share gift", exact: true }).click();
  assert.equal(await page.evaluate(() => window.__shared.url), giftLink);
  assert.equal(
    await page.evaluate(() => window.__sent.length),
    7,
    "Sharing an existing link must not create another transaction"
  );
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: undefined
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__copied = text;
        }
      }
    });
  });
  await page.getByRole("button", { name: "Share gift", exact: true }).click();
  assert.equal(await page.evaluate(() => window.__copied), giftLink);
  assert.equal(await page.evaluate(() => window.__sent.length), 7);
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  await page.screenshot({
    path: "/tmp/yunipals-gift-sharing.png",
    fullPage: true
  });
  // History uses the shared table, including distinct events in one transaction.
  gift.opened = false;
  gift.owner = config.escrow;
  gift.link.available = true;
  await page.goto(`${origin}/grading/gifts/1#${secret}`);
  await page.reload();
  await page
    .getByRole("button", { name: "Open your gift", exact: true })
    .waitFor();
  const history = page.getByRole("region", {
    name: "Gift history",
    exact: true
  });
  await history.locator("summary").click();
  const table = history.getByRole("table", {
    name: "Confirmed gift history",
    exact: true
  });
  await table.getByRole("rowheader", { name: "Gift created" }).waitFor();
  await table.getByRole("rowheader", { name: "Gift transferred" }).waitFor();
  assert.equal(
    await table.getByRole("link", { name: "View transaction" }).count(),
    2
  );
  assert.equal(
    await table
      .getByRole("link", { name: "View transaction" })
      .first()
      .getAttribute("href"),
    `https://basescan.org/tx/0x${"c".repeat(64)}`
  );
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 1000 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await page.screenshot({
      path: `/tmp/yunipals-gift-history-${width}.png`,
      fullPage: true
    });
  }
  historyMode = "error";
  await history.getByRole("button", { name: "Refresh gift history" }).click();
  await history.getByRole("alert").waitFor();
  historyMode = "empty";
  await history.getByRole("button", { name: "Refresh gift history" }).click();
  await history.getByText("Waiting for confirmed activity.").waitFor();
  // Persistent preflight failures stop after three attempts without submitting.
  const attemptsBefore = relayBodies.length;
  preflightFailures = 3;
  await page
    .getByRole("button", { name: "Open your gift", exact: true })
    .click();
  await dialog
    .getByText(
      "Gift opening is temporarily unavailable. No transaction was submitted. Please try again shortly."
    )
    .waitFor();
  assert.equal(relayBodies.length, attemptsBefore + 3);
  assert.equal(claims, 1);
  assert.equal(
    await dialog.getByRole("button", { name: "Open gift · pay gas" }).count(),
    0
  );
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  // Stop recovery if the recipient switches wallets during the wait.
  const walletChangeBefore = relayBodies.length;
  preflightFailures = 1;
  await page
    .getByRole("button", { name: "Open your gift", exact: true })
    .click();
  await dialog
    .getByText(
      "Reconnecting to open your gift… No transaction has been submitted."
    )
    .waitFor();
  await page.evaluate((account) => window.__setGiftAccount(account), addr(10));
  await dialog
    .getByText("Your wallet changed. Review the gift again.")
    .waitFor();
  assert.equal(relayBodies.length, walletChangeBefore + 1);
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page.evaluate((account) => window.__setGiftAccount(account), addr(9));
  // Unknown relay errors cannot invite a second, paid transaction.
  relayMode = "network-error";
  const unknownBefore = relayBodies.length;
  await page
    .getByRole("button", { name: "Open your gift", exact: true })
    .click();
  await dialog.getByText("Portals are temporarily unavailable.").waitFor();
  assert.equal(
    relayBodies.length,
    unknownBefore + 1,
    "Unknown submission outcomes must not retry"
  );
  assert.equal(
    await dialog.getByRole("button", { name: "Open gift · pay gas" }).count(),
    0
  );
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  relayMode = "unavailable";
  await page
    .getByRole("button", { name: "Open your gift", exact: true })
    .click();
  const paidFallback = dialog.getByRole("button", {
    name: "Open gift · pay gas",
    exact: true
  });
  await paidFallback.waitFor();
  assert.equal(await page.evaluate(() => window.__sent.length), 0);
  await paidFallback.click();
  await opening.waitFor();
  await opening.getByRole("button", { name: "Close pack opening" }).click();
  await page.getByRole("heading", { name: "Grading destination" }).waitFor();
  assert.equal(await page.evaluate(() => window.__sent.length), 1);
  assert.equal(await page.evaluate(() => window.__sent[0].to), config.escrow);
  assert.equal(claims, 1, "Paid fallback must not call the relay again");
  // The depositor can reopen the original bearer URL and share it unchanged.
  gift.link.depositor = addr(9);
  await page.goto(`${origin}/grading/gifts/1#${secret}`);
  await page.reload();
  await page
    .getByRole("button", { name: "Open your gift", exact: true })
    .waitFor();
  await page
    .getByRole("heading", { name: "A little magic, just for you" })
    .waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Share gift", exact: true }).count(),
    0
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Replace link", exact: true })
      .count(),
    0
  );
  assert.equal(
    await page
      .getByRole("button", {
        name: "Invalidate link & reclaim gift",
        exact: true
      })
      .count(),
    0
  );
  const options = page
    .locator("details")
    .filter({ has: page.locator("summary", { hasText: "Gift link options" }) });
  assert.equal(await options.getAttribute("open"), null);
  assert(
    await options.evaluate((element) => {
      const history = document.querySelector('[aria-label="Gift history"]');
      return Boolean(
        history.compareDocumentPosition(element) &
          Node.DOCUMENT_POSITION_FOLLOWING
      );
    })
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => {
    const img = document.querySelector(
      'img[alt="A sealed holographic Yunipals gift pack with a golden bow"]'
    );
    return img?.complete && img.naturalWidth > 0;
  });
  await page.screenshot({
    path: "/tmp/yunipals-gift-recipient-sender-mobile.png",
    fullPage: true
  });
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.screenshot({
    path: "/tmp/yunipals-gift-recipient-sender-desktop.png",
    fullPage: true
  });
  await options.locator("summary").click();
  await options
    .getByRole("button", { name: "Replace link", exact: true })
    .waitFor();
  await options
    .getByRole("button", {
      name: "Invalidate link & reclaim gift",
      exact: true
    })
    .waitFor();
  const originalLink = `${origin}/grading/gifts/1#${secret}`;
  assert.equal(
    await page.getByLabel("Current gift link", { exact: true }).inputValue(),
    originalLink
  );
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__copied = text;
        }
      }
    });
  });
  await page.getByRole("button", { name: "Copy link", exact: true }).click();
  assert.equal(await page.evaluate(() => window.__copied), originalLink);
  assert.equal(await page.evaluate(() => window.__sent.length), 0);
  assert.equal(gift.link.version, "1");
  // Without the secret, do not mislabel replacement as ordinary sharing.
  await page.evaluate(() => window.__giftNavigate("/grading/gifts/1"));
  await options.locator("summary").waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Open your gift", exact: true })
      .count(),
    0
  );
  assert.equal(
    await page.getByLabel("Current gift link", { exact: true }).count(),
    0
  );
  // In-app navigation retains the expanded details, but clears the old secret.
  await options
    .getByRole("button", { name: "Replace link", exact: true })
    .waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Share gift", exact: true }).count(),
    0
  );
  // Claiming without opening preserves the surprise and does not start grading.
  gift.link.depositor = addr(10);
  gift.owner = config.escrow;
  gift.opened = false;
  gift.link.available = true;
  relayMode = "normal";
  await page.goto(`${origin}/grading/gifts/1#${secret}`);
  await page.reload();
  await page.getByRole("button", { name: "Keep wrapped", exact: true }).click();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page
    .getByText(
      "Gift claimed. Keep it unopened or use Share gift to pass it on."
    )
    .waitFor();
  assert.equal(await opening.count(), 0);
  assert.equal(
    await page
      .getByRole("button", { name: "View Yunipals card 508 larger" })
      .count(),
    0
  );
  assert.equal(
    await page.getByTestId("location").textContent(),
    `/grading/gifts/1#${secret}`
  );
  // A spent link stays reloadable; the new owner can still open or regift it.
  await page.reload();
  await page.getByRole("button", { name: "Share gift", exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Open your gift", exact: true })
    .waitFor();
  assert.equal(page.url(), `${origin}/grading/gifts/1#${secret}`);
  // Reduced motion still has a deliberate reveal, followed by the same handoff.
  gift.owner = config.escrow;
  gift.link.available = true;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`${origin}/grading/gifts/1#${secret}`);
  await page.reload();
  await page
    .getByRole("button", { name: "Open your gift", exact: true })
    .click();
  await opening.waitFor();
  assert.equal(
    await opening.getByRole("button", { name: "Grade my card" }).count(),
    0
  );
  await opening.getByRole("button", { name: "Rip pack seal" }).click();
  await opening.getByRole("button", { name: "Grade my card" }).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("heading", { name: "Grading destination" }).waitFor();
  assert.equal(
    await page.getByTestId("location").textContent(),
    "/grading?card=508"
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS: gift links update without reload on native fragment, router and back/forward navigation; full gift link survives reload without transmitting the secret in URLs, bodies or headers; page view does not claim; recipient-bound sponsored claim/open; opened-state recovery; mobile layout; fixed grading gift funding and calldata, collapsed creator costs and Base balances, refresh, wallet changes and RPC error recovery; standard submission dialog, approvals, sponsored receipt retry without resubmitting, rejection/revert/cancellation, default ETH, removed navigation and native/copy sharing without new transactions; shared history table, empty/error states, and explicit sponsorship fallback; branded gift/history loaders and sender reuse of an original link without a transaction; recipient-mode sender links hide sharing and collapse replacement/invalidation below history; sealed gift artwork without card spoilers; confirmed animated and reduced-motion reveal with grading handoff; keep-wrapped preserves surprise."
  );
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
