// Real grading composer, gift form and picker; RPC, wallet and API responses are fixtures.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { createServer, transformWithEsbuild } from "vite";

const { values } = parseArgs({
  options: {
    playwright: { type: "string" },
    chromium: { type: "string" }
  }
});
const root = fileURLToPath(new URL("..", import.meta.url));
const owner = "0x1111111111111111111111111111111111111111";
const other = "0x2222222222222222222222222222222222222222";
const cards = "0x3333333333333333333333333333333333333333";
const grading = "0x4444444444444444444444444444444444444444";
const hash = "0x" + "a".repeat(64);
const status = {
  enabled: true,
  indexing: false,
  rotationIndexed: true,
  now: Math.floor(Date.now() / 1000),
  deployment: {
    chainId: 8453,
    collection: other,
    registry: other,
    grading,
    cards,
    usdc: other
  },
  asOfBlock: "100",
  asOfBlockHash: hash,
  economicsVersion: "2",
  portalFeeMode: "accumulate_and_burn",
  portalEscrow: grading,
  statusReason: "open",
  supply: { live: "200", minted: "200", burned: "0" },
  escrow: { reserves: "0", liability: "0" },
  round: { id: "2", portalId: "160", startsAt: "1", endsAt: "9999999999" },
  open: true,
  paused: false,
  rubricId: hash,
  rotation: {
    requestId: "0",
    automatic: true,
    ready: false,
    canActivate: false,
    canRequest: true
  },
  portal: {
    id: "160",
    owner,
    retired: false,
    claimable: "0",
    active: true,
    slotEndsAt: "9999999999",
    asOfBlock: "100",
    asOfBlockHash: hash,
    kindId: "1",
    name: "Rainbow Portal",
    imageURI: "/images/portals/rainbow-portal-card.webp",
    gates: {
      sequenceStart: 0,
      sequenceLength: 100,
      colorGate: 0,
      typeGate: 0,
      originalOnly: false,
      glitterGate: false,
      diamondGate: false
    },
    payment: {
      aiFee: "100000",
      portalFee: "100000",
      aiRecipient: other,
      portalRecipient: other,
      version: "1"
    },
    rubric: {
      modelPolicy: hash,
      copyCap: 25,
      uri: "fixture:rubric",
      configured: true
    },
    gradingCase: {
      id: "rainbow-v1",
      title: "Rainbow Portal: color with intention",
      criteria: {
        creativity: "Judge creativity",
        harmony: "Judge harmony",
        craft: "Judge craft",
        impact: "Judge impact"
      }
    }
  }
};
status.rotation.queueCapacity = 11;
status.rotation.refillCount = 0;
status.rotation.canRequest = false;
status.rotation.upcoming = Array.from({ length: 11 }, (_, i) => ({
  id: String(i + 3),
  portalId: String(170 + i),
  startsAt: String(status.now + 660 * (i + 1)),
  endsAt: String(status.now + 660 * (i + 2)),
  portal: {
    ...status.portal,
    id: String(170 + i),
    active: false,
    gates:
      i === 1
        ? {
            ...status.portal.gates,
            colorGate: 3,
            typeGate: 10,
            originalOnly: true,
            glitterGate: true,
            diamondGate: true
          }
        : status.portal.gates,
    retired: i === 2
  }
}));
status.rotation.scheduled = status.rotation.upcoming[0];

status.revealedAdmissions = true;
const giftConfig = {
  ...status.deployment,
  gifts: other,
  promo: other,
  escrow: other,
  paused: false,
  sponsored: true
};
const modules = {
  "virtual:compose-wallet.ts": `
window.__sent=[];window.__fulfilled=false;window.__assignment=false;window.__graded=false;
const client={
 chain:{contracts:{multicall3:{address:'${other}'}}},getBlockNumber:async()=>100n,getBlock:async()=>({number:100n,timestamp:BigInt(Math.floor(Date.now()/1000))}),getChainId:async()=>8453,
 estimateFeesPerGas:async()=>({maxFeePerGas:2n,maxPriorityFeePerGas:1n}),call:async()=>({}),
 readContract:async({functionName})=>{
  if(functionName==='balanceOf')return 0n;
  if(functionName==='getChainId')return 8453n;
  if(functionName==='assignment')return window.__assignment?[1n,175n,9999999999n,window.__fulfilled,window.__fulfilled]:[0n,0n,0n,false,false];
  if(functionName==='historyCount')return window.__graded?1n:0n;
  return {registry:'${other}',usdc:'${other}',cards:'${cards}',portalEconomicsVersion:2n,collection:'${other}',claimController:'${grading}',randomAdmission:'${other}',quoteRandomness:100n,ownerOf:'${owner}',promoRegistry:'${other}',issuer:'${other}',linkEscrow:'${other}',gifts:'${other}',grading:'${grading}'}[functionName];
 },
 multicall:async({contracts})=>contracts.some(c=>c.functionName==='tokenURI')
 ?[true,0n,location.search.includes('wrongOwner')?'${other}':'${owner}',0n,location.origin+'/fixture/card-600.json']
 :contracts.some(c=>c.functionName==='getChainId') ? Promise.all(contracts.map(client.readContract))
 :contracts.map(c=>c.args[0]===160n)
};
export const useAccount=()=>({address:'${owner}',isConnected:true,chainId:8453});
export const usePublicClient=()=>client;
export const useWalletClient=()=>({data:{sendTransaction:async(request)=>{window.__sent.push(request);window.__assignment=true;return '${hash}';}}});
export const useSwitchChain=()=>({switchChain:()=>{}});
export const useConnectModal=()=>({openConnectModal:()=>{}});`,
  "virtual:compose-tracker.ts": `const tracker={assertAvailable:()=>{},add:()=>({id:'1'}),wait:async()=>({status:'success'})};export const usePortalTransactions=()=>({tracker});`,
  "virtual:compose-entry.tsx": `import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route}from'react-router-dom';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{PortalPage}from'/src/pages/portals/PortalPage';import{GradingGiftPage}from'/src/pages/portals/GradingGiftPage';import{environment}from'/src/environment';import'/src/globals.css';environment.portalApiUrl=location.origin+'/fixture';environment.yunipalsIndexerUrl=environment.portalApiUrl;environment.portalGrading='${grading}';environment.evolutionEnabled=true;const query=new QueryClient({defaultOptions:{queries:{retry:false}}});createRoot(document.getElementById('root')).render(<React.StrictMode><QueryClientProvider client={query}><MemoryRouter initialEntries={[location.search.includes('gift')?'/grading/gifts':'/grading'+location.search]}><Routes><Route path='/grading/gifts' element={<GradingGiftPage/>}/><Route path='/grading' element={<PortalPage/>}/></Routes></MemoryRouter></QueryClientProvider></React.StrictMode>);`
};
const cacheDir = await mkdtemp(join(tmpdir(), "grading-compose-"));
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
      name: "compose-fixtures",
      enforce: "pre",
      resolveId(id) {
        if (modules[id]) return "\0" + id;
        if (id === "wagmi" || id === "@rainbow-me/rainbowkit")
          return "\0virtual:compose-wallet.ts";
        if (id.endsWith("/usePortalTransactions"))
          return "\0virtual:compose-tracker.ts";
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
          if (!req.url.startsWith("/__compose")) return next();
          res.setHeader("Content-Type", "text/html");
          res.end(
            await vite.transformIndexHtml(
              req.url,
              '<html><meta name="viewport" content="width=device-width, initial-scale=1"><body><div id="root"></div><script type="module" src="/@id/__x00__virtual:compose-entry.tsx"></script></body></html>'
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
  });
  page.setDefaultTimeout(15000);
  const errors = [],
    metadata = [],
    pages = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (url.pathname === "/fixture/v1/portals")
      return route.fulfill({ json: status });
    if (url.pathname === "/fixture/v1/portals/quote") {
      assert.equal(url.searchParams.get("roundId"), "0");
      assert(await page.evaluate(() => window.__fulfilled));
      return route.fulfill({
        json: {
          ...status,
          round: { ...status.round, id: "0", portalId: "175" },
          portal: { ...status.portal, id: "175" },
          input: { hash, uri: "/images/portals/dragon-before.webp" },
          artVersion: "0",
          nonce: "0",
          tokenId: url.searchParams.get("tokenId")
        }
      });
    }
    if (url.pathname === "/fixture/v1/portals/gifts/config")
      return route.fulfill({ json: giftConfig });
    if (url.pathname === "/fixture/v1/boosters/portal-cards") {
      pages.push(url.searchParams.get("after"));
      const remaining = [
        600,
        ...Array.from({ length: 46 }, (_, i) => i + 602)
      ].filter((id) => id > Number(url.searchParams.get("after") ?? 0));
      const selected = url.searchParams.get("tokenId");
      const ids = selected ? [Number(selected)] : remaining.slice(0, 12);
      return route.fulfill({
        json: {
          owner,
          grading,
          collection: status.deployment.collection,
          cards,
          registry: other,
          chainId: 8453,
          indexedBlock: "100",
          referencePackId: "1",
          nextCursor:
            !selected && remaining.length > 12 ? String(ids.at(-1)) : null,
          items: ids.map((id) => ({
            tokenId: String(id),
            level: 0,
            sources: [
              {
                tokenId: String(id),
                packId: "1",
                known: true,
                matchingPortals: (url.searchParams.get("portalIds") ?? "")
                  .split(",")
                  .filter((id) => id === "160")
              }
            ]
          }))
        }
      });
    }
    if (
      /\/fixture\/(card-\d+|v1\/portals\/cards\/\d+)\.json$/.test(url.pathname)
    ) {
      metadata.push(url.pathname);
      return route.fulfill({
        json: {
          name: "Yunipal",
          image: new URL("/images/portals/dragon-before.webp", url).href,
          attributes: []
        }
      });
    }
    if (url.pathname.startsWith("/fixture/"))
      return route.fulfill({ status: 404, json: { error: "No fixture" } });
    return route.continue();
  });
  async function choosePortal(value) {
    if (!(await page.getByRole("listbox").isVisible())) {
      await page.getByRole("combobox", { name: "Portal (optional)" }).click();
    }
    await page.locator(`[role="option"][data-select-value="${value}"]`).click();
  }
  const origin = server.resolvedUrls.local[0];
  await page.goto(`${origin}__compose?gift`);
  await page
    .getByRole("button", { name: "Choose one of my cards", exact: true })
    .click();
  const picker = page.getByRole("dialog", { name: "Choose your card" });
  await picker
    .getByRole("button", { name: "Choose Yunipal #600", exact: true })
    .waitFor();
  assert(
    pages.includes("0"),
    "loads available cards directly from the indexer"
  );
  assert.equal(
    await picker
      .getByRole("button", { name: "Choose Yunipal #508", exact: true })
      .count(),
    0
  );
  assert.equal(
    await picker
      .getByRole("button", { name: "Choose Yunipal #601", exact: true })
      .count(),
    0
  );
  await picker
    .getByRole("img", { name: "Yunipal #600", exact: true })
    .waitFor();
  assert(
    metadata.length < 20,
    `only near-viewport artwork loads (${metadata.length})`
  );
  assert.equal(
    await picker.evaluate(
      (el) => getComputedStyle(el, "::backdrop").backdropFilter
    ),
    "none"
  );
  const enlarge = picker.getByRole("button", {
    name: "Enlarge Yunipal #600",
    exact: true
  });
  await enlarge.click();
  await page.getByRole("button", { name: "Close large card view" }).click();
  assert(await enlarge.evaluate((el) => el === document.activeElement));
  for (let pageNumber = 0; pageNumber < 3; pageNumber++) {
    await picker.getByRole("button", { name: "Check more cards" }).click();
    await picker
      .getByRole("button", {
        name: `Choose Yunipal #${[624, 636, 647][pageNumber]}`,
        exact: true
      })
      .waitFor();
  }
  await picker.evaluate((el) => {
    el.scrollTop = 0;
  });
  const scroll = await picker.evaluate(async (el) => {
    const frames = [];
    let last = performance.now();
    for (let i = 0; i < 60; i++)
      await new Promise((resolve) =>
        requestAnimationFrame((now) => {
          frames.push(now - last);
          last = now;
          el.scrollTop += 80;
          resolve();
        })
      );
    return {
      max: Math.max(...frames),
      slow: frames.filter((ms) => ms > 50).length,
      scrollTop: el.scrollTop
    };
  });
  assert(scroll.scrollTop > 1000);
  console.log("Picker scroll frame sample:", JSON.stringify(scroll));
  await picker
    .getByRole("button", { name: "Choose Yunipal #647", exact: true })
    .scrollIntoViewIfNeeded();
  await picker
    .getByRole("img", { name: "Yunipal #647", exact: true })
    .waitFor();
  await picker
    .getByRole("button", { name: "Choose Yunipal #647", exact: true })
    .click();
  await page.evaluate(() => (window.__graded = true));
  await page.getByRole("button", { name: "Create gift", exact: true }).click();
  await page.getByText(/Already graded cards cannot be used/).waitFor();
  assert.equal(
    await page.evaluate(() => window.__sent.length),
    0,
    "stale grade rejected before any approval"
  );
  await page.goto(`${origin}__compose`);
  await page
    .getByRole("button", { name: "Choose a card", exact: true })
    .click();
  await picker
    .getByRole("button", { name: "Choose Yunipal #600", exact: true })
    .click();
  await page
    .getByLabel("Your spell", { exact: true })
    .fill("Turn this Yunipal into a moonlit glass guardian.");
  await page.getByRole("combobox", { name: "Portal (optional)" }).click();
  await page.waitForFunction(() =>
    document
      .querySelector('[role="option"][data-select-value="2"]')
      ?.textContent.includes("PORTAL MATCH")
  );
  assert(
    await page.locator('[role="option"][data-select-value="3"]').isDisabled(),
    "nonmatching portals cannot be selected"
  );
  await choosePortal("2");
  await page
    .getByRole("button", { name: "Change card", exact: true })
    .waitFor();
  assert.equal(
    await page.getByLabel("Your spell", { exact: true }).inputValue(),
    "Turn this Yunipal into a moonlit glass guardian."
  );
  await choosePortal("random");
  await page
    .getByRole("button", { name: "Review your spell", exact: true })
    .click();
  await page.waitForFunction(() => window.__sent.length === 1);
  assert.equal(
    await page.getByRole("dialog", { name: "Review your spell" }).isVisible(),
    false
  );
  await page.evaluate(() => (window.__fulfilled = true));
  const review = page.getByRole("dialog", { name: "Review your spell" });
  await review.waitFor();
  await review.getByText(/Rainbow Portal #175/).waitFor();
  await review.getByRole("button", { name: "Check balance again" }).click();
  await review
    .getByRole("button", { name: "Close", exact: true, disabled: false })
    .waitFor();
  assert.equal(
    await page.evaluate(() => window.__sent.length),
    1,
    "a balance refresh cannot start a second draw"
  );
  await review.getByRole("button", { name: "Close", exact: true }).click();
  await page
    .getByRole("button", { name: "Review your spell", exact: true })
    .click();
  await review.waitFor();
  assert.equal(
    await page.evaluate(() => window.__sent.length),
    1,
    "reopening review does not pay for another draw"
  );
  await review.getByRole("button", { name: "Close", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "/tmp/grading-compose-mobile.png",
    fullPage: true
  });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  // The gift handoff selects the received card directly, without opening a collection picker.
  await page.goto(`${origin}__compose?card=600`);
  await page.getByText("Yunipal #600", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Change card", exact: true })
    .waitFor();
  assert.equal(await picker.count(), 0);
  await page
    .getByLabel("Your spell", { exact: true })
    .fill("A gift of starlight.");
  assert.equal(await page.evaluate(() => window.__sent.length), 0);
  await page.goto(`${origin}__compose?card=600&wrongOwner=1`);
  await page
    .getByText(
      "Connect the wallet that received this card, or choose another card."
    )
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Change card", exact: true })
      .count(),
    0
  );
  await page.getByRole("button", { name: "Recheck gift card" }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS: gift picker excludes graded/reserved cards, lazy artwork, scroll, enlargement/focus, stale gift guard, optional portal/card preservation, real prepare/VRF/review and retry reuse; deep-linked gift selection and wrong-owner rejection"
  );
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
