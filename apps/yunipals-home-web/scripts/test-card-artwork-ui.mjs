// Actual artwork hook, loader and thumbnails; only network responses are fixtures.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { createServer, transformWithEsbuild } from "vite";

const { values } = parseArgs({
  options: {
    playwright: { type: "string", default: process.env.PLAYWRIGHT_MODULE },
    chromium: { type: "string", default: process.env.CHROMIUM_EXECUTABLE }
  }
});
const root = fileURLToPath(new URL("..", import.meta.url));
const cacheDir = await mkdtemp(join(tmpdir(), "card-artwork-test-"));
const modules = {
  "virtual:artwork-portals.ts": `
export const portalApiUrl=()=>location.origin;
export async function fetchPortalStatus(signal){
 const res=await fetch('/status',{signal});if(!res.ok)throw Error('Temporarily unavailable');return res.json();
}`,
  "virtual:artwork-entry.tsx": `
import React from 'react';import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {environment} from '/src/environment';
import {BoosterArtwork} from '/src/pages/boosters/BoosterCollection';
import {BoosterCardViewer} from '/src/components/BoosterCardViewer';
import {ExpandableCardArtwork} from '/src/components/ExpandableCardArtwork';
import {MonsterActionCards} from '/src/pages/boosters/MonsterActionCards';
import {useBoosterArtwork} from '/src/hooks/useBoosterArtwork';
import '/src/globals.css';
environment.portalsEnabled=true;environment.portalGrading='0x1111111111111111111111111111111111111111';
const q=new QueryClient({defaultOptions:{queries:{retryDelay:10}}});
window.refresh=()=>q.invalidateQueries();
function HistoryActions(){
 const artwork=useBoosterArtwork(location.origin+'/original.json',{collection:'0x2222222222222222222222222222222222222222',tokenId:'1'});
 return <MonsterActionCards tokenId="1" canAdventure={location.search==="?availability"} canGrade={location.search==="?availability" && artwork.canGrade} hasHistory={artwork.hasHistory} loading={artwork.isActionsPending} error={location.search==="?availability" && Boolean(artwork.actionsError)} onRetry={()=>void artwork.refetch()}/>;
}
function IndexedDetail(){
 const collection='0x2222222222222222222222222222222222222222';
 const [grading,update]=React.useState({chainId:8453,cards:collection,grading:environment.portalGrading,canGrade:true,completed:false,evolution:null,evolutionMetadataHash:null});
 window.setGrade=patch=>update(prev=>patch===null?null:{...prev,...patch});
 const card={collection,tokenId:'1',grading};
 const uri=location.origin+'/original.json';
 const art=useBoosterArtwork(uri,card);
 return <><BoosterArtwork uri={uri} card={card} label="Yunipal #1" interactive/><MonsterActionCards tokenId="1" canAdventure canGrade={art.canGrade} hasHistory={art.hasHistory} loading={art.isActionsPending} error={Boolean(art.actionsError)}/></>;
}
function ActionPreview(){const[props,setProps]=React.useState(null);window.__actions=setProps;return props?<MonsterActionCards {...props}/>:<HistoryActions/>;}
function ArtworkExamples(){const[image,setImage]=React.useState('/loading-card.svg');window.__image=setImage;return <main className="mx-auto grid max-w-3xl grid-cols-2 gap-6 p-6"><article id="full-card"><BoosterCardViewer artwork={{image,name:'Full card'}}/></article><article id="static-card"><ExpandableCardArtwork image={image} label="Static card"/></article></main>;}
function thumbnailCard(tokenId) {
 const collection='0x2222222222222222222222222222222222222222';
 const card={collection,tokenId};
 const grading={chainId:8453,cards:collection,grading:environment.portalGrading,completed:true,canGrade:false,evolution:null,evolutionMetadataHash:null};
 if(location.search!=='?collection' || Number(tokenId)<=4) return {...card,grading};
 if(tokenId==='5')return {...card,grading:{...grading,completed:false,evolutionMetadataHash:'0x'+'b'.repeat(64)}};
 if(tokenId==='6')return card;
 if(tokenId==='7')return {...card,grading:{...grading,chainId:1}};
 if(tokenId==='8')return {...card,grading:null};
 if(tokenId==='9')return {...card,grading:{...grading,cards:environment.portalGrading}};
 return {...card,grading:{...grading,completed:false,canGrade:true}};
}
const ids=Array.from({length:location.search==='?collection'?24:2},(_,i)=>String(i+1));
if(location.search==='?viewers')createRoot(document.getElementById('root')).render(<ArtworkExamples/>);
else if(location.search==='?indexed')createRoot(document.getElementById('root')).render(<MemoryRouter><QueryClientProvider client={q}><IndexedDetail/></QueryClientProvider></MemoryRouter>);
else createRoot(document.getElementById('root')).render(<MemoryRouter><QueryClientProvider client={q}>
<div className="mx-auto grid max-w-3xl grid-cols-2 gap-6 p-6">{ids.map(tokenId=><article key={tokenId} className="rounded-card border border-line bg-lavender/20 p-4"><BoosterArtwork uri={location.origin+'/original.json'} label={'Yunipal #'+tokenId} card={thumbnailCard(tokenId)} display="thumbnail" eager/><p className="mt-3 font-bold">Yunipal #{tokenId}</p></article>)}</div>
{location.search!=='?collection'&&<ActionPreview/>}</QueryClientProvider></MemoryRouter>);
`
};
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
      name: "artwork-fixtures",
      enforce: "pre",
      resolveId(id) {
        if (Object.hasOwn(modules, id)) return "\0" + id;
        if (id === "@/lib/portals" || id === `${root}/src/lib/portals`)
          return "\0virtual:artwork-portals.ts";
      },
      load(id) {
        if (id.startsWith("\0") && Object.hasOwn(modules, id.slice(1)))
          return transformWithEsbuild(modules[id.slice(1)], id.slice(1), {
            loader: "tsx",
            jsx: "automatic"
          });
      },
      configureServer(vite) {
        vite.middlewares.use((req, res, next) => {
          if (req.url?.split("?")[0] !== "/") return next();
          res.setHeader("Content-Type", "text/html");
          res.end(
            '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@id/__x00__virtual:artwork-entry.tsx"></script></body></html>'
          );
        });
      }
    }
  ]
});
let browser;
try {
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  const { chromium } = await import(
    values.playwright
      ? pathToFileURL(values.playwright).href
      : "playwright-core"
  );
  browser = await chromium.launch({
    executablePath: values.chromium,
    args: ["--no-sandbox"]
  });
  const page = await browser.newPage({
    viewport: { width: 1000, height: 800 }
  });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  let originalFail = false,
    statusFail = true,
    gradedFail = true,
    gradedVersion = "2",
    historyCount;
  let releaseStatus;
  const statusGate = new Promise((resolve) => {
    releaseStatus = resolve;
  });
  let releaseOriginal;
  const originalGate = new Promise((resolve) => {
    releaseOriginal = resolve;
  });
  let releaseImage;
  const imageGate = new Promise((resolve) => {
    releaseImage = resolve;
  });
  const metadata = (name, image, version) => ({
    name,
    image,
    attributes: [],
    yunipals: {
      status: "ready",
      ...(version ? { version, historyCount } : {})
    }
  });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(origin).origin) return route.abort();
    if (url.pathname === "/status") {
      await statusGate;
      return route.fulfill({
        status: statusFail ? 503 : 200,
        json: statusFail
          ? {}
          : {
              enabled: true,
              deployment: {
                chainId: 8453,
                grading: "0x1111111111111111111111111111111111111111",
                cards: "0x2222222222222222222222222222222222222222"
              }
            }
      });
    }
    if (url.pathname === "/original.json") {
      await originalGate;
      return route.fulfill({
        status: originalFail ? 503 : 200,
        json: metadata("Original", origin + "original.svg")
      });
    }
    if (url.pathname.startsWith("/v1/portals/cards/"))
      return route.fulfill({
        status: gradedFail ? 503 : 200,
        json: metadata("Graded", origin + "graded.svg", gradedVersion)
      });
    if (
      url.pathname.endsWith(".svg") &&
      ["/original.svg", "/graded.svg"].includes(url.pathname)
    ) {
      await imageGate;
      return route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="plum"/></svg>'
      });
    }
    return route.continue();
  });
  await page.goto(origin);
  const loaders = page.locator(".card-artwork-loader");
  await loaders.first().waitFor();
  const historyLink = page.getByRole("link", { name: /View card history/ });
  const actionSection = page.getByRole("region", {
    name: "Explore this Yunipal"
  });
  await page
    .getByRole("status")
    .filter({ hasText: "Checking grading options" })
    .waitFor();
  assert.equal(await actionSection.getByRole("link").count(), 0);
  releaseStatus();
  await actionSection.waitFor({ state: "detached" });
  assert.notEqual(
    await page
      .locator(".yunipals-loader-orbit")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName),
    "none"
  );
  await page.screenshot({
    path: join(tmpdir(), "yunipals-card-loader-desktop.png")
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: join(tmpdir(), "yunipals-card-loader-mobile.png")
  });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth
    ),
    false
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await page
      .locator(".yunipals-loader-orbit")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName),
    "none"
  );
  console.log("PASS animated loader, mobile layout and reduced motion");
  releaseOriginal();
  await page.getByText("Original artwork", { exact: true }).first().waitFor();
  assert.equal(await loaders.count(), 2); // Still loading actual image bytes.
  releaseImage();
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('img[alt^="Yunipal"]')].every(
        (img) => img.complete && img.naturalWidth > 0
      ) && document.querySelectorAll('img[alt^="Yunipal"]').length === 2
  );
  await page.waitForFunction(
    () => document.querySelectorAll(".card-artwork-loader").length === 0
  );
  console.log(
    "PASS original artwork remains available during grading outage; loader covers image download"
  );
  statusFail = false;
  gradedFail = false;
  await page.evaluate(() => window.refresh());
  await page.waitForFunction(() =>
    [...document.querySelectorAll('img[alt^="Yunipal #"]')].every((img) =>
      img.src.endsWith("/graded.svg")
    )
  );
  assert.equal(
    await page.getByText("Original artwork", { exact: true }).count(),
    0
  );
  console.log(
    "PASS recovery replaces labelled original with current graded artwork"
  );
  await historyLink.waitFor();
  statusFail = true;
  gradedFail = true;
  originalFail = true;
  await page.evaluate(() => window.refresh());
  await page.waitForTimeout(300);
  assert(
    (
      await page.getByAltText("Yunipal #1", { exact: true }).getAttribute("src")
    ).endsWith("/graded.svg")
  );
  assert.equal(
    await page
      .getByText("Artwork could not be loaded.", { exact: true })
      .count(),
    0
  );
  console.log(
    "PASS cached graded artwork survives background refresh failures"
  );
  assert.equal(await historyLink.count(), 1);
  statusFail = false;
  gradedFail = false;
  originalFail = false;
  gradedVersion = "0";
  await page.evaluate(() => window.refresh());
  await page.waitForFunction(() =>
    [...document.querySelectorAll('img[alt^="Yunipal #"]')].every((img) =>
      img.src.endsWith("/original.svg")
    )
  );
  assert.equal(
    await page.getByText("Original artwork", { exact: true }).count(),
    0
  );
  console.log(
    "PASS ungraded cards retain their original artwork without a fallback notice"
  );
  await actionSection.waitFor({ state: "detached" });
  historyCount = "1";
  await page.evaluate(() => window.refresh());
  await historyLink.waitFor();
  historyCount = "0";
  await page.evaluate(() => window.refresh());
  await actionSection.waitFor({ state: "detached" });
  gradedVersion = "1";
  await page.evaluate(() => window.refresh());
  await historyLink.waitFor();
  console.log(
    "PASS history cards require grading history or changed artwork; empty sections stay hidden"
  );
  const indexed = await browser.newPage();
  const indexedReads = [];
  let releaseFiles;
  const files = new Promise((resolve) => {
    releaseFiles = resolve;
  });
  await indexed.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(origin).origin) return route.abort();
    if (url.pathname === "/status" || url.pathname.startsWith("/v1/")) {
      indexedReads.push(url.pathname + url.search);
      await files;
      return route.abort();
    }
    if (url.pathname === "/original.json") {
      await files;
      return route.abort();
    }
    return route.continue();
  });
  await indexed.goto(origin + "?indexed");
  const grade = indexed.getByRole("link", { name: /Explore grading/ });
  const history = indexed.getByRole("link", { name: /View card history/ });
  await grade.waitFor({ timeout: 3000 });
  assert.equal(await history.count(), 0);
  assert.equal(await indexed.getByText("Checking grading options…").count(), 0);
  await indexed.evaluate(() => window.setGrade({ canGrade: false }));
  await grade.waitFor({ state: "detached" });
  await indexed.evaluate(() => window.setGrade({ canGrade: true, chainId: 1 }));
  await indexed.getByRole("alert").waitFor();
  assert.equal(await grade.count(), 0);
  assert.deepEqual(indexedReads, []);
  const serum = "/v1/evolution/assets/" + "a".repeat(64) + ".json";
  const serumRequest = indexed.waitForRequest(origin + serum.slice(1));
  await indexed.evaluate(() =>
    window.setGrade({
      chainId: 8453,
      evolution: "0x3333333333333333333333333333333333333333",
      evolutionMetadataHash: "0x" + "a".repeat(64)
    })
  );
  await serumRequest;
  await grade.waitFor();
  await history.waitFor();
  const slab = "/v1/portals/cards/1.json?view=published";
  const slabRequest = indexed.waitForRequest(origin + slab.slice(1));
  await indexed.evaluate(() =>
    window.setGrade({ completed: true, canGrade: false })
  );
  await slabRequest;
  await grade.waitFor({ state: "detached" });
  assert.equal(await history.count(), 1);
  await indexed.evaluate(() => window.setGrade(null));
  await indexed.getByRole("alert").waitFor();
  assert.equal(await history.count(), 0);
  assert.deepEqual(indexedReads, [serum, slab]);
  releaseFiles();
  await indexed.close();
  console.log(
    "PASS indexed links require no status or live metadata reads and never wait for artwork"
  );
  const availability = await browser.newPage();
  let originalRequests = 0;
  let stallStatus = false;
  let published = false;
  let allowGrade = false;
  let releaseAvailability;
  const availabilityGate = new Promise((resolve) => {
    releaseAvailability = resolve;
  });
  await availability.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(origin).origin) return route.abort();
    if (url.pathname === "/original.json") {
      originalRequests++;
      await availabilityGate;
      return route.fulfill({
        json: metadata("Original", origin + "original.svg")
      });
    }
    if (url.pathname === "/status") {
      if (stallStatus) await availabilityGate;
      return route.fulfill({
        json: {
          enabled: true,
          deployment: {
            chainId: 8453,
            grading: "0x1111111111111111111111111111111111111111",
            cards: "0x2222222222222222222222222222222222222222"
          }
        }
      });
    }
    if (url.pathname.startsWith("/v1/portals/cards/")) {
      if (published && url.searchParams.get("view") === "artwork")
        return route.fulfill({
          json: {
            name: "Prismane Cursebreaker #1",
            image: origin + "graded.svg",
            yunipals: { version: "1", historyCount: "1" }
          }
        });
      if (!allowGrade) await availabilityGate;
      return route.fulfill({
        json: metadata("Ungraded", origin + "original.svg", "0")
      });
    }
    return route.continue();
  });
  await availability.goto(origin + "?availability");
  const availableSection = availability.getByRole("region", {
    name: "Explore this Yunipal"
  });
  await availableSection
    .getByRole("link", { name: /Explore adventures/ })
    .waitFor();
  await availableSection.getByText("Checking grading options…").waitFor();
  assert.equal(
    await availableSection
      .getByRole("link", { name: /Explore grading/ })
      .count(),
    0
  );
  await availableSection.getByRole("alert").waitFor({ timeout: 12500 });
  assert.equal(
    await availableSection
      .getByRole("link", { name: /Explore adventures/ })
      .count(),
    1
  );
  allowGrade = true;
  await availableSection.getByRole("button", { name: "Try again" }).click();
  await availableSection
    .getByRole("link", { name: /Explore grading/ })
    .waitFor();
  assert.equal(
    originalRequests,
    1,
    "Grading must not re-fetch or await original metadata"
  );
  await availableSection
    .getByText("Checking grading options…")
    .waitFor({ state: "detached" });
  console.log(
    "PASS immediate adventures, bounded grading timeout, retry recovery and independent original metadata"
  );
  stallStatus = true;
  allowGrade = false;
  published = true;
  const earlyArtwork = availability.waitForResponse(
    "**/v1/portals/cards/1.json?view=artwork",
    { timeout: 3000 }
  );
  await availability.reload();
  await earlyArtwork;
  await availableSection.getByText("Checking grading options…").waitFor();
  assert.equal(
    await availableSection
      .getByRole("link", { name: /View card history/ })
      .count(),
    0,
    "The early artwork response must wait for deployment validation"
  );
  await availableSection.getByRole("alert").waitFor({ timeout: 7500 });
  stallStatus = false;
  await availableSection.getByRole("button", { name: "Try again" }).click();
  await availableSection
    .getByRole("link", { name: /View card history/ })
    .waitFor({ timeout: 3000 });
  assert.equal(
    await availableSection.getByText("Checking grading options…").count(),
    0
  );
  assert.equal(
    await availableSection
      .getByRole("link", { name: /Explore grading/ })
      .count(),
    0
  );
  releaseAvailability();
  await availability.close();
  console.log(
    "PASS stalled portal status recovers to published history while original and thumbnail metadata are blocked"
  );
  let releaseActions;
  const actionGate = new Promise((resolve) => {
    releaseActions = resolve;
  });
  await page.route("**/images/monster-actions/*", async (route) => {
    await actionGate;
    if (route.request().url().includes("grading-v1")) return route.abort();
    return route.continue();
  });
  await page.evaluate(() =>
    window.__actions({
      tokenId: "1",
      canAdventure: true,
      canGrade: true,
      hasHistory: false
    })
  );
  await actionSection.scrollIntoViewIfNeeded();
  const actionLoaders = actionSection.locator(".card-artwork-loader");
  await page.waitForFunction(
    () => document.querySelectorAll("section .card-artwork-loader").length === 2
  );
  const adventureLink = actionSection.getByRole("link", {
    name: /Explore adventures/
  });
  assert.equal(await adventureLink.getAttribute("href"), "/adventures/cards/1");
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.screenshot({
    path: "/tmp/yunipals-action-loading-desktop.png",
    fullPage: true
  });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  assert.equal(
    await actionLoaders
      .first()
      .locator(".yunipals-loader-orbit")
      .evaluate((el) => getComputedStyle(el).animationName),
    "none"
  );
  const before = await adventureLink.boundingBox();
  await page.screenshot({
    path: "/tmp/yunipals-action-loading-mobile.png",
    fullPage: true
  });
  releaseActions();
  await page.waitForFunction(
    () => document.querySelectorAll("section .card-artwork-loader").length === 0
  );
  const after = await adventureLink.boundingBox();
  assert.ok(
    Math.abs(before.height - after.height) < 1,
    "Illustration loading must preserve the card height"
  );
  assert.equal(
    await actionSection.getByText("Illustration unavailable").count(),
    1
  );
  assert.equal(await actionSection.getByRole("link").count(), 2);
  // Removing the loader and painting the image can land on different frames,
  // even with the reduced-motion transition. Wait for the visible result.
  await page.waitForFunction(() => {
    const img = document.querySelector('section img[alt^="A grinning"]');
    return (
      img?.complete &&
      img.naturalWidth > 0 &&
      getComputedStyle(img).opacity === "1"
    );
  });
  console.log(
    "PASS progressive action availability, delayed illustrations, stable layout, usable links, failed image fallback and reduced motion on desktop/mobile"
  );
  // Metadata is already available here; hold the image response itself.
  let releaseArtwork;
  let artworkGate = new Promise((resolve) => {
    releaseArtwork = resolve;
  });
  let artworkFails = false;
  await page.route("**/*-card.svg", async (route) => {
    await artworkGate;
    if (artworkFails) return route.abort();
    return route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="plum"/></svg>'
    });
  });
  await page.goto(origin + "?viewers", { waitUntil: "domcontentloaded" });
  const full = page.locator("#full-card");
  const illustration = page.locator("#static-card");
  await full.locator(".card-artwork-loader").waitFor();
  await illustration.locator(".card-artwork-loader").waitFor();
  const fullBounds = await full.boundingBox();
  const staticBounds = await illustration.boundingBox();
  const staticLoaderBounds = await illustration
    .locator(".card-artwork-loader")
    .boundingBox();
  assert(staticLoaderBounds.width > 100 && staticLoaderBounds.height > 100);
  await page.screenshot({ path: "/tmp/yunipals-viewer-loading-mobile.png" });
  assert.equal(
    await full
      .locator(".yunipals-loader-orbit")
      .evaluate((el) => getComputedStyle(el).animationName),
    "none"
  );
  // The shared dialog must show the loader too, even when opened early.
  const enlarge = illustration.getByRole("button", {
    name: "View Static card larger"
  });
  await enlarge.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Static card" });
  await dialog.locator(".card-artwork-loader").waitFor();
  await page.screenshot({ path: "/tmp/yunipals-lightbox-loading-mobile.png" });
  releaseArtwork();
  await page.waitForFunction(
    () => document.querySelectorAll(".card-artwork-loader").length === 0
  );
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  assert(await enlarge.evaluate((el) => el === document.activeElement));
  assert(Math.abs(fullBounds.height - (await full.boundingBox()).height) < 1);
  assert(
    Math.abs(staticBounds.height - (await illustration.boundingBox()).height) <
      1
  );
  // Changing an existing card's source must restart its loading state.
  artworkGate = new Promise((resolve) => {
    releaseArtwork = resolve;
  });
  artworkFails = true;
  await page.evaluate(() => window.__image("/replacement-card.svg"));
  await full.locator(".card-artwork-loader").waitFor();
  await illustration.locator(".card-artwork-loader").waitFor();
  releaseArtwork();
  await full
    .getByText("The card image could not be loaded.", { exact: false })
    .waitFor();
  await illustration
    .getByText("Artwork unavailable", { exact: true })
    .waitFor();
  await page.waitForFunction(
    () => document.querySelectorAll(".card-artwork-loader").length === 0
  );
  // A retry gets the same loading treatment and restores interactive tilt.
  artworkGate = new Promise((resolve) => {
    releaseArtwork = resolve;
  });
  artworkFails = false;
  await full.getByRole("button", { name: "Try again" }).click();
  await full.locator(".card-artwork-loader").waitFor();
  releaseArtwork();
  await full.locator(".card-artwork-loader").waitFor({ state: "detached" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await full.getByRole("group", { name: "Interactive Yunipal card" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(() => {
    const card = document.querySelector("#full-card .tilt-card");
    return parseFloat(card.style.getPropertyValue("--rotate-y")) !== 0;
  });
  console.log(
    "PASS full card, static illustration and lightbox loaders during delayed image bytes, source changes, failures/retry, stable mobile layout, keyboard access and tilt recovery"
  );
  let releaseCards;
  const cardsGate = new Promise((resolve) => {
    releaseCards = resolve;
  });
  const requested = [];
  const evolved = "/v1/evolution/assets/" + "b".repeat(64) + ".json";
  const publishedPath = (id) => `/v1/portals/cards/${id}.json?view=published`;
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname + url.search;
    if (path === "/status" || path.startsWith("/v1/")) {
      requested.push(path);
      await cardsGate;
      const image =
        path === evolved
          ? "serum"
          : path === publishedPath(4)
            ? "promo"
            : "graded";
      return route.fulfill({
        json: metadata(image, origin + image + ".svg", "1")
      });
    }
    if (["/serum.svg", "/promo.svg"].includes(path))
      return route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"/>'
      });
    return route.fallback();
  });
  const thirdCard = page.waitForRequest(origin + publishedPath(3).slice(1));
  await page.goto(origin + "?collection");
  await page.waitForFunction(
    () => document.querySelectorAll('img[src$="/original.svg"]').length === 24
  );
  await thirdCard;
  assert.equal(requested.length, 3);
  releaseCards();
  await page.waitForFunction(
    () =>
      document.querySelectorAll('img[src$="/graded.svg"]').length === 3 &&
      document.querySelector('img[alt="Yunipal #4"][src$="/promo.svg"]') &&
      document.querySelector('img[alt="Yunipal #5"][src$="/serum.svg"]')
  );
  assert.equal(await page.locator('img[src$="/original.svg"]').count(), 19);
  assert.deepEqual(
    requested.sort(),
    [...[1, 2, 3, 4].map(publishedPath), evolved].sort()
  );
  console.log(
    "PASS 24 thumbnails use only four published grades and one immutable evolution file with no status or live metadata requests"
  );
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
