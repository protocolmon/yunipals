import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { createServer, transformWithEsbuild } from "vite";
import { privateKeyToAccount } from "viem/accounts";
import { verifyTypedData } from "viem";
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
  usdc: addr(2),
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
const modules = {
  "virtual:gift-wallet.ts": `import {useState} from 'react';export const useAccount=()=>{const[address,setAddress]=useState('${addr(9)}');window.__setGiftAccount=setAddress;return{address,chainId:window.__walletChain ?? 8453};};export const useWalletClient=()=>({data:{}});export const useSwitchChain=()=>({switchChain:()=>{}});export const useConnectModal=()=>({openConnectModal:()=>{}});
 export const usePublicClient=({chainId})=>{window.__balanceChain=chainId;return({getBalance:async({address})=>window.__readGiftBalance('ETH',address),getBlock:async()=>({timestamp:BigInt(Math.floor(Date.now()/1000))}),waitForTransactionReceipt:async()=>({status:'success'}),readContract:async({address,functionName,args})=>functionName==='balanceOf'?window.__readGiftBalance('USDC',args[0]):({cards:'${config.cards}',usdc:'${config.usdc}',promoRegistry:'${config.promo}',issuer:'${config.gifts}',linkEscrow:'${config.escrow}',gifts:'${config.gifts}',grading:'${config.grading}'}[functionName])});};`,
  "virtual:gift-entry.tsx": `import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route}from'react-router-dom';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{GradingGiftPage}from'/src/pages/portals/GradingGiftPage';import{environment}from'/src/environment';import'/src/globals.css';environment.portalApiUrl=location.origin+'/fixture';environment.portalGrading='${config.grading}';environment.portalChainId=8453;window.__readGiftBalance=async(symbol,account)=>{await window.__balanceGate;if(window.__balanceFailure===symbol)throw new Error('RPC unavailable');return account==='${addr(9)}'?(symbol==='USDC'?25500000n:12345000000000000n):0n;};const query=new QueryClient({defaultOptions:{queries:{retry:false}}});createRoot(document.getElementById('root')).render(<React.StrictMode><QueryClientProvider client={query}><MemoryRouter initialEntries={['/grading/gifts/1']}><Routes><Route path='/grading/gifts/:giftId' element={<GradingGiftPage/>}/><Route path='/grading/gifts' element={<GradingGiftPage/>}/></Routes></MemoryRouter></QueryClientProvider></React.StrictMode>);`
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
          if (req.url !== "/__gift") return next();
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
  let claims = 0;
  await page.route("**/*", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    requests.push(request.url() + (request.postData() ?? ""));
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (url.pathname === "/fixture/v1/portals/gifts/config")
      return route.fulfill({ json: config });
    if (url.pathname === "/fixture/v1/portals/gifts/1")
      return route.fulfill({ json: gift });
    if (url.pathname === "/fixture/v1/portals/gifts/1/history")
      return route.fulfill({
        json: { indexedThroughBlock: "100", events: [] }
      });
    if (url.pathname === "/fixture/v1/portals/gifts/relay") {
      const body = JSON.parse(request.postData());
      claims++;
      assert.equal(body.recipient.toLowerCase(), addr(9));
      assert.equal(body.action, "claim-open");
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
            open: true,
            deadline: BigInt(body.deadline)
          },
          signature: body.signature
        })
      );
      gift.opened = true;
      gift.link.available = false;
      return route.fulfill({
        json: { hash: `0x${"a".repeat(64)}`, state: "submitted" }
      });
    }
    return route.continue();
  });
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await page.goto(`${origin}/__gift#${secret}`);
  await page
    .getByRole("button", { name: "Claim & open", exact: true })
    .waitFor();
  assert.equal(new URL(page.url()).hash, "");
  assert.equal(claims, 0);
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  await page
    .getByRole("button", { name: "View Yunipals card 508 larger" })
    .scrollIntoViewIfNeeded();
  await page.waitForFunction(() => {
    const img = document.querySelector('img[alt="Yunipals card 508"]');
    return img?.complete && img.naturalWidth > 0;
  });
  if (values.screenshot)
    await page.screenshot({ path: values.screenshot, fullPage: true });
  await page.getByRole("button", { name: "Claim & open", exact: true }).click();
  await page
    .getByText("Gift opened. Your card, USDC and ETH are in your wallet.")
    .waitFor();
  assert.equal(claims, 1);
  assert(!requests.some((request) => request.includes(secret)));
  await page.getByText("View the card and its history").waitFor();
  await page.reload();
  await page.getByText("View the card and its history").waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Claim & open", exact: true })
      .count(),
    0
  );
  // Creation reads balances from the gift chain, even if the wallet is on another network.
  await page.evaluate(() => {
    window.__walletChain = 1;
  });
  await page.getByRole("link", { name: "Create a gift", exact: true }).click();
  await page.getByText("Balance: 25.5 USDC", { exact: true }).waitFor();
  await page.getByText("Balance: 0.012345 ETH", { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.__balanceChain), 8453);
  for (const label of [
    "TCG card ID",
    "USDC included",
    "ETH included",
    "Manage an existing gift"
  ]) {
    const input = page.getByLabel(label, { exact: true });
    assert(await input.evaluate((el) => el.classList.contains("rounded-full")));
  }
  await page.getByLabel("USDC included", { exact: true }).fill("2.5");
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
    await page.getByLabel("USDC included", { exact: true }).inputValue(),
    "2.5"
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
  assert.deepEqual(errors, []);
  console.log(
    "PASS: secret removed from address bar and never transmitted; page view does not claim; recipient-bound sponsored claim/open; opened-state recovery; mobile layout; creation input styles, Base balances, refresh, wallet changes and RPC error recovery."
  );
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
