// Real history page, schema, query and artwork viewer; all network data is local.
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
const fixtureOrigin = "https://grading.example.test";
const hash = "0x" + "a".repeat(64);
const asset = (file) => ({ hash, uri: `${fixtureOrigin}/${file}` });
const card = {
  tokenId: "14",
  historyCount: "1",
  pending: "0",
  publicationPending: false,
  originalArtwork: asset("original.png"),
  nextBefore: null,
  history: [
    {
      id: "4",
      request: {
        submitter: "0x" + "1".repeat(40),
        portalId: "57",
        kindId: "1",
        roundId: "0",
        acceptedAt: "100",
        artVersion: "0"
      },
      result: {
        artwork: asset("art.png"),
        scores: [57, 85, 88, 85],
        copied: false,
        reportURI: asset("report.json").uri,
        spellURI: asset("spell.json").uri,
        completedAt: "200"
      }
    }
  ],
  publication: [
    {
      requestId: "4",
      spell: "A winged transformation",
      result: {
        slab: {
          ...asset("full.png"),
          thumbnail: asset("preview.webp"),
          version: "1",
          renderer: "fixture",
          manifest: asset("manifest.json"),
          rawArtworkHash: hash,
          cardName: "Prismwing Spellheart"
        }
      }
    }
  ]
};
const entry = `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {MemoryRouter,Routes,Route} from 'react-router-dom';
import {PortalCardHistory} from '/src/pages/portals/PortalCardHistory';
import '/src/globals.css';
const client=new QueryClient({defaultOptions:{queries:{refetchOnWindowFocus:false,retryDelay:10}}});
window.refresh=()=>client.invalidateQueries({queryKey:['portals','card']});
createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/grading/cards/14']}><Routes><Route path='/grading/cards/:tokenId' element={<PortalCardHistory/>}/></Routes></MemoryRouter></QueryClientProvider>);
`;
const cacheDir = await mkdtemp(join(tmpdir(), "graded-card-vite-"));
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
      name: "graded-card-test",
      enforce: "pre",
      resolveId(id) {
        if (id === "virtual:history") return "\0virtual:history";
        if (id === "@/environment" || id === `${root}/src/environment`)
          return "\0environment";
      },
      load(id) {
        if (id === "\0environment")
          return `export const environment={portalApiUrl:'${fixtureOrigin}',boosterIpfsGateway:'${fixtureOrigin}/ipfs/'};`;
        if (id === "\0virtual:history")
          return transformWithEsbuild(entry, "history.tsx", {
            loader: "tsx",
            jsx: "automatic"
          });
      },
      configureServer(vite) {
        vite.middlewares.use(async (req, res, next) => {
          if (req.url !== "/__history") return next();
          res.setHeader("Content-Type", "text/html");
          res.end(
            await vite.transformIndexHtml(
              req.url,
              '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"/></head><body><div id="root"></div><script type="module" src="/@id/__x00__virtual:history"></script></body></html>'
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
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const { chromium } = await import(
    values.playwright
      ? pathToFileURL(values.playwright).href
      : "playwright-core"
  );
  browser = await chromium.launch({
    executablePath: values.chromium,
    args: ["--no-sandbox"]
  });
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1280, height: 1000 },
      reducedMotion: "reduce"
    });
    let body = structuredClone(card),
      failures = false,
      previewFailed = false,
      fullFailed = false;
    let apiReads = 0;
    const images = [];
    let releaseApi, releasePreview;
    const apiGate = new Promise((resolve) => (releaseApi = resolve));
    const previewGate = new Promise((resolve) => (releasePreview = resolve));
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.origin !== fixtureOrigin) return route.abort();
      if (url.pathname === "/v1/portals/cards/14") {
        apiReads++;
        await apiGate;
        return route.fulfill({
          status: failures ? 503 : 200,
          json: failures ? { error: "Temporarily unavailable" } : body
        });
      }
      if (url.pathname.endsWith(".json"))
        return route.fulfill({ json: { requestId: "4" } });
      images.push(url.pathname);
      if (url.pathname === "/preview.webp") await previewGate;
      if (
        (previewFailed && url.pathname === "/preview.webp") ||
        (fullFailed && url.pathname === "/full.png")
      )
        return route.fulfill({ status: 404 });
      return route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1360"><rect width="720" height="1360" fill="purple"/></svg>'
      });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(origin + "/__history");
    await page.getByText("Loading your graded card", { exact: true }).waitFor();
    releaseApi();
    await page.getByRole("heading", { name: "Prismwing Spellheart" }).waitFor();
    await page.locator("article [role=status]").waitFor();
    releasePreview();
    const image = page.locator("article img");
    await page.waitForFunction(() => {
      const img = document.querySelector("article img");
      return (
        img?.complete &&
        img.naturalWidth > 0 &&
        getComputedStyle(img).opacity === "1"
      );
    });
    assert.equal(await image.getAttribute("src"), asset("preview.webp").uri);
    assert.equal(images.includes("/full.png"), false);
    await page.clock.install();
    const completedReads = apiReads;
    await page.clock.runFor(6000);
    assert.equal(apiReads, completedReads, "Completed cards must not poll");
    await page.getByRole("button", { name: "View full-size card" }).click();
    await page.getByRole("dialog").waitFor();
    await page.waitForFunction(() =>
      [...document.querySelectorAll("dialog img")].some(
        (i) => i.src.endsWith("/full.png") && i.complete
      )
    );
    await page.keyboard.press("Escape");
    failures = true;
    await page.evaluate(() => window.refresh());
    await page.getByRole("heading", { name: "Prismwing Spellheart" }).waitFor();
    assert.equal(
      await page.getByRole("alert").count(),
      0,
      "Refresh errors must retain the card"
    );
    failures = false;
    body = { ...body, pending: "5" };
    await page.evaluate(() => window.refresh());
    await page
      .getByText("Your spell is in the portal", { exact: true })
      .waitFor();
    body = structuredClone(card);
    await page.clock.runFor(5100);
    await page
      .getByText("Your spell is in the portal", { exact: true })
      .waitFor({ state: "hidden" });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth
      ),
      false
    );
    previewFailed = true;
    await page.reload();
    await page.waitForFunction(() =>
      document.querySelector("article img")?.src.endsWith("/full.png")
    );
    fullFailed = true;
    await page.reload();
    await page
      .getByText("Artwork temporarily unavailable", { exact: true })
      .waitFor();
    previewFailed = false;
    fullFailed = false;
    body = structuredClone(card);
    delete body.publication[0].result.slab.thumbnail;
    await page.reload();
    await page.waitForFunction(() =>
      document.querySelector("article img")?.src.endsWith("/full.png")
    );
    body = {
      ...structuredClone(card),
      promo: { giftId: "1", openedAt: "200" },
      promoImage: asset("promo.png").uri
    };
    await page.reload();
    await page.waitForFunction(() =>
      document.querySelector("article img")?.src.endsWith("/promo.png")
    );
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log(
    "Graded card loading passed: desktop/mobile preview, full-size viewer, loaders, failures and polling."
  );
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
