// Real portal form, picker, eligibility reads and API parsers; wallet and data are fixtures.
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
const modules = {
  "virtual:portal-wallet.ts": `
import {useSyncExternalStore} from 'react';
let owner='${owner}';const listeners=new Set();
window.__wallet=value=>{owner=value;listeners.forEach(fn=>fn());};
const client={getBlockNumber:async()=>100n,multicall:async({contracts,allowFailure})=>{
 const response=await fetch('/__checks',{method:'POST',body:JSON.stringify(contracts,(_,v)=>typeof v==='bigint'?v.toString():v)});
 if(!response.ok)throw Error('RPC unavailable');
 const results=(await response.json()).map((result,i)=>['pendingRequest','historyCount'].includes(contracts[i].functionName)?BigInt(result):result);
 if(allowFailure===false)return results;
 return results.map(result=>({status:'success',result}));
}};
export function usePortals(status,random){
 const address=useSyncExternalStore(fn=>{listeners.add(fn);return()=>listeners.delete(fn);},()=>owner);
 return {address,isConnected:!!address,chainId:8453,client,busy:false,phase:'idle',prepare:async(tokenId,spell)=>{window.__prepared={tokenId,spell,random};}};
}
export const useAccount=()=>({});
export const usePublicClient=()=>undefined;
export const useWalletClient=()=>({});
export const useSwitchChain=()=>({switchChain:()=>{}});
export const useConnectModal=()=>({openConnectModal:()=>window.__wallet('${owner}')});`,
  "virtual:portal-unrelated.tsx": `export const boosterButtonClass='rounded-full bg-grape p-3 text-white';export const PortalCompetitions=()=>null;export const usePortalTransactions=()=>({tracker:null});`,
  "virtual:portal-entry.tsx": `
import React from 'react';import {createRoot} from 'react-dom/client';
import {MemoryRouter,Routes,Route,useNavigate} from 'react-router-dom';import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {PortalCompetitions} from '/src/pages/portals/PortalCompetitions.tsx';
import {PortalPage} from '/src/pages/portals/PortalPage';import {PortalCardHistory} from '/src/pages/portals/PortalCardHistory';import {environment} from '/src/environment';import '/src/globals.css';
environment.portalApiUrl=new URL('/fixture',location.href).href;
environment.yunipalsIndexerUrl=new URL('/fixture',location.href).href;
const query=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
window.__refresh=()=>query.invalidateQueries({queryKey:['portals','active']});
window.__refreshCounts=()=>query.invalidateQueries({queryKey:['portals','matching-cards']});
window.__refreshCard=()=>query.invalidateQueries({queryKey:['portals','card']});
function GradingPage(){window.__navigate=useNavigate();return location.pathname==='/__portal-progress'?<PortalCompetitions/>:<PortalPage/>;}
createRoot(document.getElementById('root')).render(<React.StrictMode><MemoryRouter initialEntries={[location.pathname==='/__portal-progress'?'/grading/cards/508':'/grading']}><QueryClientProvider client={query}><Routes><Route path="/grading/cards/:tokenId" element={<PortalCardHistory/>}/><Route path="*" element={<GradingPage/>}/></Routes></QueryClientProvider></MemoryRouter></React.StrictMode>);`
};
const cacheDir = await mkdtemp(join(tmpdir(), "portal-picker-vite-"));
const server = await createServer({
  root,
  cacheDir,
  configFile: false,
  esbuild: { jsx: "automatic" },
  define: {
    "import.meta.env.VITE_PORTALS_API_URL": JSON.stringify("/fixture"),
    "import.meta.env.VITE_YUNIPALS_INDEXER_URL": JSON.stringify("/fixture"),
    "import.meta.env.VITE_PORTALS_GRADING_ADDRESS": JSON.stringify(grading),
    "import.meta.env.VITE_PORTALS_ENABLED": JSON.stringify("true")
  },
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
      name: "portal-picker-fixtures",
      enforce: "pre",
      resolveId(id) {
        if (Object.hasOwn(modules, id)) return "\0" + id;
        if (
          id === "wagmi" ||
          id === "@rainbow-me/rainbowkit" ||
          id.endsWith("/hooks/usePortals")
        )
          return "\0virtual:portal-wallet.ts";
        if (
          id.endsWith("/BoosterActionButton") ||
          id.endsWith("/usePortalTransactions") ||
          id.endsWith("/PortalCompetitions")
        )
          return "\0virtual:portal-unrelated.tsx";
      },
      load(id) {
        if (id.startsWith("\0") && modules[id.slice(1)])
          return transformWithEsbuild(modules[id.slice(1)], id.slice(1), {
            loader: "tsx",
            jsx: "automatic"
          });
      },
      configureServer(vite) {
        vite.middlewares.use(async (req, res, next) => {
          if (!["/__portal-picker", "/__portal-progress"].includes(req.url))
            return next();
          res.setHeader("Content-Type", "text/html");
          res.end(
            await vite.transformIndexHtml(
              req.url,
              '<html><meta name="viewport" content="width=device-width, initial-scale=1"><body><div id="root"></div><script type="module" src="/@id/__x00__virtual:portal-entry.tsx"></script></body></html>'
            )
          );
        });
      }
    }
  ]
});
let browser;
let mode = "normal";
const requests = [];
const monster = (tokenId, address = owner) => ({
  id: `8453:${cards}:${tokenId}`,
  tokenId,
  collection: cards,
  owner: address,
  mintedTo: address,
  originalKey: "original",
  requestKey: "request",
  typeKey: "type",
  variantId: "0",
  monsterType: "1",
  color: "1",
  horn: "1",
  glitter: "0",
  isOriginal: false,
  burned: false,
  mintBlock: "1",
  metadataUri: "/fixture/card.json"
});
try {
  await server.listen();
  const { chromium } = await import(
    values.playwright ? pathToFileURL(values.playwright).href : "playwright"
  );
  browser = await chromium.launch({
    headless: true,
    executablePath: values.chromium,
    args: ["--no-sandbox"]
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 1000 }
  });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.error(error.message);
  });
  let countMode = "normal";
  const progressCard = {
    tokenId: "508",
    pending: "7",
    historyCount: "0",
    nextBefore: null,
    history: [],
    publication: [],
    publicationPending: false,
    originalArtwork: { uri: "/images/portals/rainbow-portal-card.webp", hash },
    processing: {
      requestId: "7",
      acceptedAt: String(Math.floor(Date.now() / 1000)),
      stage: "queued",
      estimate: null
    }
  };
  const selectedRounds = [];
  let cardRpcChecks = 0;
  let reportReads = 0;
  let reportFails = false;
  let reportTheme = { batchId: "3", title: "Moonlit guardians" };
  let reportRequestId = "7";
  const competitionPages = [];
  const standingsHash = "b".repeat(64);
  let standingsLeaders = [];
  let thumbnailReads = 0;
  let fullArtworkReads = 0;
  let releaseThumbnail;
  let thumbnailGate = Promise.resolve();
  let thumbnailFails = false;
  let fullArtworkFails = false;
  const countRequests = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1" && url.hostname !== "art.example.test")
      return route.abort();
    if (url.pathname.includes(standingsHash)) {
      const thumbnail = url.pathname.endsWith(".thumb-v1.png");
      if (thumbnail) {
        thumbnailReads++;
        await thumbnailGate;
      } else fullArtworkReads++;
      if ((thumbnail && thumbnailFails) || (!thumbnail && fullArtworkFails))
        return route.fulfill({ status: 503, body: "" });
      return route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1360"><rect x="14" y="10" width="692" height="1338" rx="78" fill="lavender"/><text x="360" y="160" text-anchor="middle" font-size="64">92.3</text><text x="360" y="220" text-anchor="middle" font-size="24">PORTAL MATCH</text><rect x="64" y="374" width="592" height="888" rx="50" fill="purple"/></svg>'
      });
    }
    if (url.pathname.startsWith("/images/test-grading-report")) {
      reportReads++;
      return route.fulfill({
        status: reportFails ? 503 : 200,
        json: { requestId: reportRequestId, competitionTheme: reportTheme }
      });
    }
    if (url.pathname === "/fixture/v1/portals/competitions") {
      const before = url.searchParams.get("before");
      competitionPages.push(before);
      const id = before ? String(BigInt(before) - 1n) : "10";
      return route.fulfill({
        json: {
          competition: {
            address: other,
            fee: "100000",
            batchSize: "111",
            nextBatch: "10",
            accepting: true,
            phase: "open",
            theme: { title: "Current challenge", brief: "Today's theme", hash }
          },
          batches: [
            {
              id,
              funded: 111,
              completed: 111,
              settled: true,
              ready: true,
              pool: "11100000",
              theme: {
                title: id === "3" ? "Moonlit guardians" : "Another challenge",
                brief: "Fixture theme"
              },
              leaders: standingsLeaders
            }
          ],
          nextBefore: id === "10" ? "5" : null
        }
      });
    }
    if (url.pathname === "/images/test-graded-slab.svg")
      return route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1360"><rect x="4" y="4" width="712" height="1352" rx="60" fill="lavender" stroke="purple" stroke-width="8"/><text x="360" y="100" text-anchor="middle" font-size="32">Graded slab test fixture</text><rect x="40" y="280" width="640" height="1020" rx="30" fill="plum"/></svg>'
      });
    if (url.pathname === "/fixture/v1/portals/cards/508")
      return route.fulfill({ json: progressCard });
    if (url.pathname === "/fixture/v1/portals") {
      const roundId = url.searchParams.get("roundId");
      selectedRounds.push(roundId);
      const selected = status.rotation.upcoming.find(
        (item) => item.id === roundId
      );
      return route.fulfill({
        json: selected
          ? {
              ...status,
              round: selected,
              portal: { ...status.portal, ...selected.portal }
            }
          : status
      });
    }
    if (url.pathname === "/fixture/v1/boosters/portal-card-counts") {
      countRequests.push(url.searchParams.get("portalIds"));
      if (countMode === "error")
        return route.fulfill({ status: 503, json: { error: "Unavailable" } });
      return route.fulfill({
        json: {
          owner: url.searchParams.get("owner"),
          grading,
          collection: other,
          cards,
          chainId: 8453,
          indexedBlock: "100",
          items: url.searchParams
            .get("portalIds")
            .split(",")
            .map((portalId) => ({
              portalId,
              count:
                countMode === "empty" || url.searchParams.get("owner") !== owner
                  ? 0
                  : portalId === "170"
                    ? 3
                    : portalId === "160"
                      ? 2
                      : 0,
              retired: false
            }))
        }
      });
    }
    if (url.pathname === "/__checks") {
      cardRpcChecks++;
      if (mode === "error")
        return route.fulfill({ status: 503, body: "unavailable" });
      const contracts = JSON.parse(route.request().postData());
      return route.fulfill({
        json: contracts.map((c) => {
          const id = c.args.at(-1);
          if (c.functionName === "validCard") return true;
          if (c.functionName === "tokenURI")
            return new URL("/fixture/card.json", url).href;
          if (c.functionName === "matches")
            return mode !== "empty" && Number(id) >= 3;
          if (c.functionName === "pendingRequest")
            return id === "3" ? "9" : "0";
          if (c.functionName === "historyCount") return id === "7" ? "1" : "0";
          if (c.functionName === "ownerOf") return id === "5" ? other : owner;
          throw Error(
            `Unexpected fixture contract function: ${c.functionName}`
          );
        })
      });
    }
    if (url.pathname === "/fixture/v1/boosters/portal-cards") {
      if (mode === "error")
        return route.fulfill({ status: 503, json: { error: "Unavailable" } });
      const tokenId = url.searchParams.get("tokenId");
      const after = url.searchParams.get("after");
      if (!tokenId) requests.push(after === "0" ? null : after);
      const ids = tokenId
        ? [tokenId]
        : after === "0"
          ? ["1", "2"]
          : after === "2"
            ? ["4"]
            : ["6"];
      const portalIds = (url.searchParams.get("portalIds") ?? "")
        .split(",")
        .filter(Boolean);
      return route.fulfill({
        json: {
          owner: url.searchParams.get("owner"),
          grading,
          collection: other,
          cards,
          registry: other,
          chainId: 8453,
          indexedBlock: "100",
          referencePackId: "1",
          items: ids.map((id) => ({
            tokenId: id,
            level: 0,
            sources: [
              {
                tokenId: id,
                packId: "1",
                known: true,
                matchingPortals:
                  mode !== "empty" && Number(id) >= 3 ? portalIds : []
              }
            ]
          })),
          nextCursor: tokenId
            ? null
            : after === "0"
              ? "2"
              : after === "2"
                ? "4"
                : null
        }
      });
    }
    if (url.pathname.endsWith(".json") && url.pathname.startsWith("/fixture/"))
      return route.fulfill({
        json: {
          name: "Fixture Yunipal",
          image: new URL("/images/portals/rainbow-portal-card.webp", url).href,
          attributes: [],
          portalVersion: "1"
        }
      });
    return route.continue();
  });
  async function choosePortal(value) {
    if (!(await page.getByRole("listbox").isVisible())) {
      await page.getByRole("combobox", { name: "Portal (optional)" }).click();
    }
    await page.locator(`[role="option"][data-select-value="${value}"]`).click();
  }
  const origin = server.resolvedUrls.local[0];
  await page.goto(`${origin}__portal-picker`);
  await page
    .getByRole("button", { name: "Choose a card", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByLabel("Portal (optional)")
      .getAttribute("data-select-value"),
    "random"
  );
  assert.equal(
    await page
      .getByRole("link", { name: "Create or manage grading gifts" })
      .count(),
    0
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Draw a portal", exact: true })
      .count(),
    0
  );
  await page
    .getByLabel("Your spell", { exact: true })
    .fill("Keep my spell while I choose a portal.");
  await page.getByRole("combobox", { name: "Portal (optional)" }).click();
  const currentOption = page.locator('[role="option"][data-select-value="2"]');
  await currentOption.getByText("2 matching cards", { exact: true }).waitFor();
  assert.equal(await currentOption.locator("img").count(), 5);
  const portalThumb = currentOption.locator("img").first();
  await portalThumb.evaluate((img) => img.decode());
  assert.equal(
    await portalThumb.getAttribute("src"),
    "/images/portals/rainbow-portal-card-v3.webp"
  );
  const thumbBox = await portalThumb.boundingBox();
  assert(thumbBox.width >= 48 && thumbBox.width <= 56);
  assert(Math.abs(thumbBox.height / thumbBox.width - 1.5) < 0.02);
  assert.equal(
    await currentOption.locator('img[src$="any-v1.webp"]').count(),
    2
  );
  await page.screenshot({
    path: "/tmp/portal-requirements-dropdown-desktop.png"
  });
  await choosePortal("2");
  assert.equal(
    await page.getByLabel("Your spell", { exact: true }).inputValue(),
    "Keep my spell while I choose a portal."
  );
  await page
    .getByText("Explore matching portals and requirements", { exact: true })
    .click();
  const schedule = page.getByRole("region", { name: "Upcoming portals" });
  await schedule.getByText("11 of 11 future windows revealed").waitFor();
  assert.equal(await schedule.getByRole("listitem").count(), 11);
  await schedule.getByText("3 matching cards", { exact: true }).waitFor();
  assert.equal(
    await schedule.getByText("No matching cards", { exact: true }).count(),
    9
  );
  assert.equal(countRequests[0].split(",").length, 11); // current + upcoming, retired excluded
  const requestCount = countRequests.length;
  await page.evaluate(() => window.__refresh());
  await page.waitForTimeout(3500); // status polling / countdown do not reload counts
  assert.equal(countRequests.length, requestCount);
  assert.equal(cardRpcChecks, 0, "badges do not trigger card RPC checks");
  for (const card of await schedule.getByRole("listitem").all()) {
    if (
      !(await card.getByText("Redeemed · this window stays closed").count())
    ) {
      assert.equal(
        await card
          .getByRole("group", { name: "Entry requirements" })
          .locator("img")
          .count(),
        4
      );
    }
  }
  const gated = schedule
    .getByRole("listitem")
    .filter({ hasText: "Rainbow Portal #171" });
  assert.equal(
    await gated.locator('img[src$="finish-glitter-v1.webp"]').count(),
    1
  );
  assert.equal(
    await gated.locator('img[src$="horn-diamond-v1.webp"]').count(),
    1
  );
  // Twelve distinct portals must be split into bounded API calls, not truncated.
  const beforeFullQueue = countRequests.length;
  status.rotation.upcoming[2].portal.retired = false;
  await page.evaluate(() => window.__refresh());
  await schedule
    .getByText("No matching cards", { exact: true })
    .nth(9)
    .waitFor();
  assert.equal(
    new Set(
      countRequests.slice(beforeFullQueue).flatMap((ids) => ids.split(","))
    ).size,
    12
  );
  assert(countRequests.every((ids) => ids.split(",").length <= 11));
  status.rotation.upcoming[2].portal.retired = true;
  await page.evaluate(() => window.__refresh());
  await schedule.getByText("Redeemed · this window stays closed").waitFor();

  await schedule.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/portal-counts-desktop.png" });
  assert(
    await page
      .getByRole("button", { name: "Schedule full", exact: true })
      .isDisabled()
  );
  await schedule.getByText("Redeemed · this window stays closed").waitFor();
  assert.equal(await schedule.locator("details").count(), 0);
  await schedule.getByText("Yellow", { exact: true }).first().waitFor();
  await schedule.getByText("Yuniair", { exact: true }).first().waitFor();
  const colorThumbnail = schedule
    .locator('img[src$="color-yellow-v1.webp"]')
    .first();
  await colorThumbnail.scrollIntoViewIfNeeded();
  await colorThumbnail.evaluate((image) => image.decode());
  assert(await colorThumbnail.evaluate((image) => image.naturalWidth > 0));
  const closingTime = schedule
    .locator("time")
    .filter({ hasText: "Closes in" })
    .first();
  await closingTime.waitFor();
  assert.equal(
    await closingTime.getAttribute("datetime"),
    new Date(Number(status.rotation.upcoming[0].endsAt) * 1000).toISOString()
  );
  assert(await closingTime.getAttribute("title"));
  await schedule.getByText("Diamond horn", { exact: true }).waitFor();
  await schedule.getByText("Glitter", { exact: true }).waitFor();
  await schedule.getByText("Original cards only", { exact: true }).waitFor();
  await schedule.getByText("Red", { exact: true }).waitFor();
  await schedule.getByText("Yunifairy", { exact: true }).waitFor();
  assert.equal(await closingTime.textContent(), "Closes in 22 min");
  status.now += 60;
  await page.evaluate(() => window.__refresh());
  await schedule.getByText("Closes in 21 min", { exact: true }).waitFor();
  status.now -= 60;
  await page.evaluate(() => window.__refresh());
  await schedule.getByText("Sequence 0–99", { exact: true }).first().waitFor();
  status.revealedAdmissions = true;
  await page.evaluate(() => window.__refresh());
  const revealed = page.getByRole("region", {
    name: "Revealed portals · submit now"
  });
  await revealed.waitFor();
  assert.equal(
    await revealed
      .getByRole("link", { name: "Submit a monster", exact: true })
      .count(),
    1
  );
  await revealed
    .getByRole("link", { name: "Submit a monster", exact: true })
    .last()
    .click();
  await page
    .getByRole("link", { name: "Selected portal", exact: true })
    .waitFor();
  await page
    .getByRole("heading", { name: "Rainbow Portal #170", exact: true })
    .first()
    .waitFor();
  assert(selectedRounds.includes("3"));
  assert(
    await page
      .getByRole("button", { name: "Review your spell", exact: true })
      .isEnabled()
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await revealed.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/revealed-portals-mobile.png" });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  await page.getByRole("combobox", { name: "Portal (optional)" }).click();
  await page.screenshot({
    path: "/tmp/portal-requirements-dropdown-mobile.png"
  });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  await choosePortal("2");
  await page
    .getByRole("heading", { name: "Rainbow Portal #160", exact: true })
    .waitFor();
  const submitLinks = revealed.getByRole("link", {
    name: "Submit a monster",
    exact: true
  });
  countMode = "error";
  await page.evaluate(() => window.__refreshCounts());
  await revealed.getByRole("button", { name: "Retry card counts" }).waitFor();
  await page
    .getByLabel("Portal (optional)")
    .getByText("Count unavailable", { exact: true })
    .waitFor();
  assert.equal(await submitLinks.count(), 0);
  countMode = "empty";
  await revealed.getByRole("button", { name: "Retry card counts" }).click();
  await revealed
    .getByText("No matching cards", { exact: true })
    .first()
    .waitFor();
  assert.equal(await submitLinks.count(), 0);
  await page.evaluate(() => window.__wallet(undefined));
  await revealed.getByText(/Connect your wallet/).waitFor();
  await page
    .getByLabel("Portal (optional)")
    .getByText("Connect wallet to see matches", { exact: true })
    .waitFor();
  assert.equal(await submitLinks.count(), 0);
  countMode = "normal";
  await page.evaluate((value) => window.__wallet(value), owner);
  await page.evaluate(() => window.__refreshCounts());
  await revealed.getByText("3 matching cards", { exact: true }).waitFor();
  assert.equal(await submitLinks.count(), 1);
  status.revealedAdmissions = false;
  await page.evaluate(() => window.__refresh());
  await schedule.waitFor();
  await page.setViewportSize({ width: 1280, height: 1000 });
  status.rotation.upcoming.pop();
  status.rotation.refillCount = 1;
  status.rotation.canRequest = true;
  await page.evaluate(() => window.__refresh());
  await schedule.getByText("10 of 11 future windows revealed").waitFor();
  assert(
    await page
      .getByRole("button", { name: "Refill upcoming portals", exact: true })
      .isEnabled()
  );
  await page.getByText("How your card is graded", { exact: true }).click();
  await page
    .getByRole("heading", { name: "Rainbow Portal grading criteria" })
    .waitFor();
  assert.equal(
    await page
      .getByText("Rainbow Portal: color with intention", { exact: true })
      .count(),
    0
  );
  assert.equal(
    await page.getByLabel("Card number", { exact: true }).count(),
    0
  );
  await page
    .getByRole("button", { name: "Choose a card", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Choose your card" });
  await dialog.waitFor();
  await dialog
    .getByRole("button", { name: "Choose Yunipal #4", exact: true })
    .waitFor();
  assert.deepEqual([...new Set(requests)], [null, "2"]);
  for (const id of ["1", "2", "3", "5"])
    assert.equal(
      await dialog
        .getByRole("button", { name: `Choose Yunipal #${id}`, exact: true })
        .count(),
      0
    );
  await dialog.getByRole("button", { name: "Check more cards" }).click();
  await dialog
    .getByRole("button", { name: "Choose Yunipal #6", exact: true })
    .waitFor();
  assert.equal(
    await dialog
      .getByRole("button", { name: "Choose Yunipal #7", exact: true })
      .count(),
    0
  );
  await dialog
    .getByRole("button", { name: "Choose Yunipal #4", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  await page
    .getByRole("button", { name: "Change card", exact: true })
    .waitFor();
  await page
    .getByLabel("Your spell", { exact: true })
    .fill("A stained-glass crown and a curious expression.");
  await page
    .getByRole("button", { name: "Review your spell", exact: true })
    .click();
  assert.equal(await page.evaluate(() => window.__prepared.tokenId), "4");
  assert.equal(cardRpcChecks, 0, "picker and match badges use indexed reads");
  await page.getByRole("button", { name: "Change card", exact: true }).click();
  await dialog.waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(
    await page
      .getByRole("button", { name: "Change card", exact: true })
      .evaluate((el) => el === document.activeElement),
    true
  );
  // Changing portals retains the card and spell; match eligibility is rechecked.
  await choosePortal("random");
  await page
    .getByRole("button", { name: "Change card", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Review your spell", exact: true })
    .click();
  assert.equal(await page.evaluate(() => window.__prepared.random), true);
  assert.equal(await page.evaluate(() => window.__prepared.tokenId), "4");
  await choosePortal("2");
  await page.evaluate(() => window.__wallet(undefined));
  await page
    .getByRole("button", { name: "Connect wallet to choose a card" })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Change card", exact: true })
      .count(),
    0
  );
  await page
    .getByRole("button", { name: "Connect wallet to choose a card" })
    .click();
  await page
    .getByRole("button", { name: "Choose a card", exact: true })
    .click();
  await dialog.waitFor();
  await dialog.getByRole("button", { name: "Close card picker" }).click();
  // Error and empty states stay distinct, and Retry recovers without reloading.
  mode = "error";
  await page
    .getByRole("button", { name: "Choose a card", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Try again" }).waitFor();
  assert.equal(
    await dialog.getByText("No matching cards in this wallet").count(),
    0
  );
  mode = "empty";
  await dialog.getByRole("button", { name: "Try again" }).click();
  await dialog
    .getByText("No matching cards in this wallet", { exact: true })
    .waitFor();
  await dialog.getByRole("button", { name: "Close card picker" }).click();
  mode = "normal";
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Choose a card", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Choose Yunipal #4", exact: true })
    .waitFor();
  assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  const artwork = dialog.getByRole("img", { name: "Yunipal #4", exact: true });
  await artwork.waitFor();
  await artwork.evaluate((img) => img.decode());
  await page.screenshot({ path: "/tmp/portal-picker-mobile.png" });
  await dialog.getByRole("button", { name: "Close card picker" }).click();
  await schedule.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/portal-schedule-mobile.png" });
  await page.evaluate((value) => window.__wallet(value), other);
  await page.waitForFunction(
    () =>
      !document.querySelector("main").textContent.includes("3 matching cards")
  );
  await schedule
    .getByText("No matching cards", { exact: true })
    .first()
    .waitFor();
  await page.evaluate((value) => window.__wallet(value), owner);
  await schedule.getByText("3 matching cards", { exact: true }).waitFor();
  countMode = "error";
  await page.evaluate(() => window.__refreshCounts());
  await schedule.getByRole("button", { name: "Retry card counts" }).waitFor();
  assert.equal(
    await schedule.getByText("No matching cards", { exact: true }).count(),
    0
  );
  await schedule
    .getByText("Count unavailable", { exact: true })
    .first()
    .waitFor();
  countMode = "empty";
  await schedule.getByRole("button", { name: "Retry card counts" }).click();
  await schedule
    .getByText("No matching cards", { exact: true })
    .first()
    .waitFor();
  await page.evaluate(() => window.__wallet(undefined));
  await schedule
    .getByText(
      "Connect your wallet to see how many of your cards match each portal."
    )
    .waitFor();
  assert.equal(
    await schedule.getByText("No matching cards", { exact: true }).count(),
    0
  );
  status.rotation.upcoming = [];
  status.rotation.scheduled = null;
  status.rotation.refillCount = 12;
  await page.evaluate(() => window.__refresh());
  await schedule.getByText("0 of 11 future windows revealed").waitFor();
  await schedule
    .getByText("The next chapter is still a surprise.", { exact: false })
    .waitFor();
  // A gift handoff selects from current chain state without ownership indexing
  // or opening the picker. Keep this separate from the plain-page badge tests.
  const listingsBeforeGift = requests.length;
  await page.evaluate((value) => window.__wallet(value), owner);
  await page.evaluate(() => window.__navigate("/grading?card=4"));
  await page.getByText("Yunipal #4", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Change card", exact: true })
    .waitFor();
  assert.equal(await dialog.count(), 0);
  assert.equal(requests.length, listingsBeforeGift);
  assert.equal(
    await page
      .getByLabel("Portal (optional)")
      .getAttribute("data-select-value"),
    "random"
  );
  await page
    .getByRole("button", { name: "Review your spell", exact: true })
    .click();
  assert.equal(await page.evaluate(() => window.__prepared.tokenId), "4");
  assert.equal(await page.evaluate(() => window.__prepared.random), true);
  await page.evaluate((value) => window.__wallet(value), other);
  await page
    .getByRole("alert")
    .filter({ hasText: "Connect the wallet that received this card" })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Change card", exact: true })
      .count(),
    0
  );
  await page.evaluate((value) => window.__wallet(value), owner);
  await page.getByText("Yunipal #4", { exact: true }).waitFor();
  await page.evaluate(() => window.__navigate("/grading?card=7"));
  await page
    .getByRole("alert")
    .filter({ hasText: "This card is already graded, busy or unavailable" })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Change card", exact: true })
      .count(),
    0
  );
  mode = "error";
  await page.evaluate(() => window.__navigate("/grading?card=6"));
  await page
    .getByRole("alert")
    .filter({ hasText: "RPC unavailable" })
    .waitFor();
  mode = "normal";
  await page.getByRole("button", { name: "Recheck gift card" }).click();
  await page.getByText("Yunipal #6", { exact: true }).waitFor();
  assert.equal(requests.length, listingsBeforeGift);
  console.log(
    "PASS: gift handoff selects the received card without ownership indexing; wallet changes, graded cards and unavailable reads fail closed, and rechecking recovers"
  );
  progressCard.processing.acceptedAt = String(Math.floor(Date.now() / 1000));
  await page.goto(`${origin}__portal-progress`);
  const progress = page.getByRole("region", {
    name: "Your spell is in the portal"
  });
  await progress.waitFor();
  await progress.getByText(/Estimated 3–10 min remaining/).waitFor();
  for (const [stage, title] of [
    ["creating", "A little magic is taking shape"],
    ["grading", "Time for the finishing touches"],
    ["publishing", "Getting ready for the big reveal"]
  ]) {
    progressCard.processing.stage = stage;
    await page.evaluate(() => window.__refreshCard());
    await page.getByRole("heading", { name: title }).waitFor();
  }
  const finalProgress = page.getByRole("region", {
    name: "Getting ready for the big reveal"
  });
  progressCard.processing.estimate = {
    minSeconds: 120,
    maxSeconds: 240,
    sampleSize: 10
  };
  progressCard.processing.acceptedAt = String(
    Math.floor(Date.now() / 1000) - 300
  );
  await page.evaluate(() => window.__refreshCard());
  await finalProgress
    .getByText("Taking a little longer", { exact: true })
    .waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  await finalProgress.screenshot({
    path: "/tmp/portal-spell-progress-mobile.png"
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await finalProgress
      .locator("img")
      .evaluate((el) => getComputedStyle(el).animationName),
    "none"
  );
  progressCard.pending = "0";
  progressCard.publicationPending = true;
  progressCard.processing = null;
  await page.evaluate(() => window.__refreshCard());
  await finalProgress.waitFor();
  progressCard.publicationPending = false;
  await page.evaluate(() => window.__refreshCard());
  await finalProgress.waitFor({ state: "hidden" });
  await page
    .getByRole("heading", { name: "Original artwork", exact: true })
    .waitFor();
  const original = page.getByRole("img", {
    name: "Original artwork for card #508",
    exact: true
  });
  assert(await original.isVisible());
  const originalPreview = page.getByRole("button", {
    name: "View Original artwork for card #508 larger"
  });
  const checkOriginalViewer = async () => {
    await originalPreview.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", {
      name: "Original artwork for card #508",
      exact: true
    });
    await dialog.waitFor();
    const viewer = dialog.getByRole("group", {
      name: "Interactive Yunipal card"
    });
    assert.equal(
      await viewer.locator(".tilt-card > img").getAttribute("src"),
      progressCard.originalArtwork.uri
    );
    await page.waitForFunction(() => {
      const img = document.querySelector("dialog .tilt-card img");
      return img?.complete && img.naturalWidth > 0;
    });
    await viewer.focus();
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(
      () =>
        parseFloat(
          document
            .querySelector("dialog .tilt-card")
            .style.getPropertyValue("--rotate-y")
        ) > 0
    );
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    assert(
      await originalPreview.evaluate((el) => el === document.activeElement)
    );
    assert.equal(await page.evaluate(() => document.body.style.overflow), "");
  };
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await checkOriginalViewer();
  await page.emulateMedia({ reducedMotion: "reduce" });
  progressCard.historyCount = "1";
  progressCard.history = [
    {
      id: "7",
      request: {
        submitter: owner,
        portalId: "160",
        kindId: "1",
        roundId: "2",
        acceptedAt: "1",
        artVersion: "0"
      },
      result: {
        artwork: progressCard.originalArtwork,
        scores: [87, 79, 69, 89],
        copied: false,
        reportURI: "/images/test-grading-report.json",
        spellURI: "fixture:spell",
        completedAt: "2"
      }
    }
  ];
  progressCard.publication = [
    {
      requestId: "7",
      spell: "Turn this pal into a rainbow guardian.",
      result: {
        slab: {
          ...progressCard.originalArtwork,
          uri: "/images/test-graded-slab.svg",
          version: "1",
          renderer: "fixture",
          manifest: progressCard.originalArtwork,
          rawArtworkHash: hash,
          cardName: "Prismatic Dreamweaver"
        },
        gradingReason: "A colorful transformation."
      }
    }
  ];
  await page.evaluate(() => window.__refreshCard());
  await page
    .getByRole("heading", { name: "Prismatic Dreamweaver", exact: true })
    .waitFor();
  await page.getByText("Latest transformation", { exact: true }).waitFor();
  await page.getByText("81.0", { exact: true }).waitFor();
  assert.equal(await original.isVisible(), false);
  const originalToggle = page
    .locator("summary")
    .filter({ hasText: "Original artwork" });
  await originalToggle.focus();
  await page.keyboard.press("Enter");
  assert(await original.isVisible());
  await page.keyboard.press("Enter");
  assert.equal(await original.isVisible(), false);
  assert.equal(
    reportReads,
    0,
    "Collapsed notes must not fetch grading reports"
  );
  await page.getByText("Spell and grading notes", { exact: true }).click();
  const challengeLink = page.getByRole("link", {
    name: "View grading challenge #3 · Moonlit guardians"
  });
  await challengeLink.waitFor();
  assert.equal(
    await challengeLink.getAttribute("href"),
    "/grading?before=4#competition-standings"
  );
  await page
    .getByText(progressCard.publication[0].spell, { exact: true })
    .waitFor();
  const fullSize = page.getByRole("button", { name: "View full-size card" });
  const slabPreview = page.getByRole("button", {
    name: "Open graded slab for artwork version 1"
  });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await fullSize.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", {
      name: "Prismatic Dreamweaver · Artwork version 1"
    });
    await dialog.waitFor();
    assert.equal(page.context().pages().length, 1);
    const viewer = dialog.getByRole("group", {
      name: "Interactive Yunipal card"
    });
    const tiltCard = viewer.locator(".tilt-card");
    const image = viewer.locator(".tilt-card > img");
    assert.equal(
      await image.getAttribute("src"),
      progressCard.publication[0].result.slab.uri
    );
    // Image.complete can become true before React commits the onLoad state.
    // Wait for the viewer to apply the intrinsic ratio before measuring layout.
    await page.waitForFunction(() => {
      const card = document.querySelector("dialog .tilt-card");
      const img = card?.querySelector("img");
      return (
        img?.complete &&
        img.naturalWidth > 0 &&
        img.naturalHeight > 0 &&
        Number(card.style.getPropertyValue("--card-aspect-ratio")) ===
          img.naturalWidth / img.naturalHeight &&
        getComputedStyle(card).opacity === "1"
      );
    });
    assert(
      await image.evaluate((img) => {
        const bounds = img.getBoundingClientRect();
        return (
          getComputedStyle(img).objectFit === "contain" &&
          bounds.left >= 0 &&
          bounds.right <= innerWidth &&
          bounds.top >= 0 &&
          bounds.bottom <= innerHeight
        );
      })
    );
    const slabRatio = await tiltCard.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return box.width / box.height;
    });
    assert(
      Math.abs(slabRatio - 720 / 1360) < 0.01,
      `Tilt effects must follow slab proportions (viewport ${width}, ratio ${slabRatio})`
    );
    // Reduced motion stays still; enabling motion restores the shared tilt controls.
    await viewer.focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(
      await tiltCard.evaluate((el) => el.style.getPropertyValue("--rotate-y")),
      "0deg"
    );
    await page.screenshot({ path: `/tmp/graded-card-viewer-${width}.png` });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(
      () =>
        parseFloat(
          document
            .querySelector("dialog .tilt-card")
            .style.getPropertyValue("--rotate-y")
        ) > 0
    );
    const bounds = await viewer.boundingBox();
    await page.mouse.move(
      bounds.x + bounds.width * 0.2,
      bounds.y + bounds.height * 0.3
    );
    await page.waitForFunction(
      () =>
        parseFloat(
          document
            .querySelector("dialog .tilt-card")
            .style.getPropertyValue("--rotate-y")
        ) < 0
    );
    if (width === 390) {
      const session = await page.context().newCDPSession(page);
      const touch = (x) => [{ x, y: bounds.y + bounds.height / 2 }];
      await session.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: touch(bounds.x + bounds.width * 0.3)
      });
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: touch(bounds.x + bounds.width * 0.8)
      });
      await page.waitForFunction(
        () =>
          parseFloat(
            document
              .querySelector("dialog .tilt-card")
              .style.getPropertyValue("--rotate-y")
          ) > 0
      );
      await session.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: []
      });
      await session.detach();
    }
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    assert(await fullSize.evaluate((el) => el === document.activeElement));
    assert.equal(await page.evaluate(() => document.body.style.overflow), "");
    await slabPreview.click();
    await dialog.waitFor();
    await dialog.getByRole("button", { name: "Close large card view" }).click();
    await dialog.waitFor({ state: "detached" });
    assert(await slabPreview.evaluate((el) => el === document.activeElement));
    await originalToggle.click();
    await checkOriginalViewer();
    await originalToggle.click();
    await page.emulateMedia({ reducedMotion: "reduce" });
  }
  await challengeLink.focus();
  await page.keyboard.press("Enter");
  await page
    .getByRole("article", { name: "Competition 3 standings" })
    .waitFor();
  assert.equal(competitionPages.at(-1), "4");
  await page.getByRole("button", { name: "Latest competitions" }).click();
  await page
    .getByRole("article", { name: "Competition 10 standings" })
    .waitFor();
  assert.equal(competitionPages.at(-1), null);
  await page.evaluate(() => window.__navigate(-1));
  await page
    .getByRole("article", { name: "Competition 3 standings" })
    .waitFor();
  await page.evaluate(() => window.__navigate(-1));
  await page.getByText("Spell and grading notes", { exact: true }).click();
  await challengeLink.waitFor();
  assert.equal(
    reportReads,
    1,
    "Immutable reports should be reused after navigation"
  );

  // Old reports without a challenge and failed/mismatched reports must never
  // send collectors to the current challenge or an unrelated attempt.
  reportTheme = null;
  progressCard.history[0].result.reportURI =
    "/images/test-grading-report-legacy.json";
  await page.evaluate(() => window.__refreshCard());
  await page.waitForFunction(
    () => !document.querySelector('a[href*="before=4"]')
  );
  await page
    .getByText(progressCard.publication[0].spell, { exact: true })
    .waitFor();
  reportFails = true;
  progressCard.history[0].result.reportURI =
    "/images/test-grading-report-retry.json";
  await page.evaluate(() => window.__refreshCard());
  const retryChallenge = page.getByRole("button", {
    name: "Retry grading challenge"
  });
  await retryChallenge.waitFor();
  assert.equal(await challengeLink.count(), 0);
  reportFails = false;
  reportTheme = { batchId: "3", title: "Moonlit guardians" };
  await retryChallenge.click();
  await challengeLink.waitFor();
  reportRequestId = "99";
  progressCard.history[0].result.reportURI =
    "/images/test-grading-report-mismatch.json";
  await page.evaluate(() => window.__refreshCard());
  await retryChallenge.waitFor();
  assert.equal(await challengeLink.count(), 0);
  console.log(
    "PASS: lazy grading report, archived challenge navigation, browser back, legacy reports and report failure recovery"
  );
  // The standings response is enough to render previews without a wallet/RPC
  // client or card-history requests. Full-size art loads only when opened.
  const base = "https://art.example.test";
  const fullImage = `${base}/images/${standingsHash}.png`;
  const thumbnailImage = `${base}/images/${standingsHash}.thumb-v1.png`;
  standingsLeaders = [
    {
      entryId: "2",
      requestId: "2",
      submitter: owner,
      score: 369,
      rank: 1,
      amount: "27750000",
      paid: false,
      artwork: {
        tokenId: "509",
        name: "Emberglass Dreamweaver",
        image: fullImage,
        thumbnail: thumbnailImage
      }
    }
  ];
  thumbnailGate = new Promise((resolve) => {
    releaseThumbnail = resolve;
  });
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.evaluate(() => window.__navigate("/grading?before=2"));
  const standings = page.getByRole("article", {
    name: "Competition 1 standings"
  });
  const preview = standings.getByRole("img", {
    name: "Emberglass Dreamweaver"
  });
  await preview.waitFor();
  await preview.scrollIntoViewIfNeeded();
  assert.equal(await preview.getAttribute("src"), thumbnailImage);
  assert.equal(
    await preview.evaluate((el) => getComputedStyle(el).opacity),
    "0"
  );
  assert.equal(fullArtworkReads, 0);
  await standings
    .locator(".card-artwork-loader .yunipals-loader-mark")
    .waitFor();
  await page.screenshot({ path: "/tmp/yunipals-standings-loader.png" });
  releaseThumbnail();
  await page.waitForFunction(() => {
    const img = document.querySelector('img[alt="Emberglass Dreamweaver"]');
    return (
      img?.complete &&
      img.naturalWidth > 0 &&
      getComputedStyle(img).opacity === "1"
    );
  });
  assert.equal(thumbnailReads, 1);
  await standings
    .locator(".card-artwork-loader")
    .waitFor({ state: "detached" });
  assert.equal(await preview.getAttribute("width"), "720");
  assert.equal(await preview.getAttribute("height"), "1360");
  assert.equal(await preview.getAttribute("style"), null);
  const previewSize = await preview.boundingBox();
  assert(Math.abs(previewSize.width / previewSize.height - 720 / 1360) < 0.01);
  const enlarge = standings.getByRole("button", {
    name: "View Emberglass Dreamweaver larger"
  });
  await enlarge.focus();
  await page.keyboard.press("Enter");
  await page.locator("dialog[open]").waitFor();
  await page.waitForFunction(
    (src) =>
      [...document.querySelectorAll("dialog img")].some(
        (img) => img.src === src && img.complete && img.naturalWidth > 0
      ),
    fullImage
  );
  assert(fullArtworkReads > 0);
  const enlarged = page.locator("dialog img");
  assert.equal(await enlarged.getAttribute("src"), fullImage);
  assert.deepEqual(
    await enlarged.evaluate((img) => ({
      width: img.naturalWidth,
      height: img.naturalHeight
    })),
    { width: 720, height: 1360 }
  );
  assert.equal(
    await page
      .locator("dialog .tilt-card")
      .evaluate((el) => getComputedStyle(el).maskImage),
    "none"
  );
  await page.screenshot({ path: "/tmp/yunipals-standings-graded-viewer.png" });
  await page.keyboard.press("Escape");
  await page.locator("dialog").waitFor({ state: "detached" });
  assert(await enlarge.evaluate((el) => el === document.activeElement));
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  // An unavailable derivative falls back to the original instead of a broken image.
  thumbnailFails = true;
  standingsLeaders[0].artwork.thumbnail += "?retry-fixture";
  await page.evaluate(() => window.__navigate("/grading?before=3"));
  await page
    .getByRole("article", { name: "Competition 2 standings" })
    .scrollIntoViewIfNeeded();
  await page.waitForFunction((src) => {
    const img = document.querySelector(
      'article img[alt="Emberglass Dreamweaver"]'
    );
    return (
      img?.src === src &&
      img.complete &&
      img.naturalWidth > 0 &&
      getComputedStyle(img).opacity === "1"
    );
  }, fullImage);
  fullArtworkFails = true;
  standingsLeaders[0].artwork.image += "?failure-fixture";
  await page.evaluate(() => window.__navigate("/grading?before=4"));
  const failedStandings = page.getByRole("article", {
    name: "Competition 3 standings"
  });
  await failedStandings.scrollIntoViewIfNeeded();
  await failedStandings
    .getByText("Artwork unavailable", { exact: true })
    .waitFor();
  await failedStandings
    .locator(".card-artwork-loader")
    .waitFor({ state: "detached" });
  console.log(
    "PASS: branded standings thumbnail loading, transparent graded slab, full-size keyboard viewer, thumbnail fallback and unavailable artwork"
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS: grading copy, eligibility, pagination, selection, review, keyboard focus, portal/wallet changes, retry, empty state, mobile layout and graded-card lightbox tilt"
  );
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
