// Render real artwork using only the assets included in the curated release.
import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { createServer, transformWithEsbuild } from "vite";
import { evolutionPublicAssets } from "./boosters/evolution-public-assets.mjs";

const { values } = parseArgs({
  options: {
    playwright: { type: "string", default: process.env.PLAYWRIGHT_MODULE },
    chromium: { type: "string", default: process.env.CHROMIUM_EXECUTABLE }
  }
});
const root = fileURLToPath(new URL("..", import.meta.url));
const cacheDir = await mkdtemp(join(tmpdir(), "card-artwork-test-"));
// Vite normally serves every public file and would hide release omissions.
const publicDir = join(cacheDir, "release-public");
for (const asset of evolutionPublicAssets) {
  const target = join(publicDir, asset);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(join(root, "public", asset), target);
}
const modules = {
  "virtual:artwork-entry.tsx": `
import React from 'react';import {createRoot} from 'react-dom/client';
import {SerumCatalogue} from '/src/pages/adventures/SerumArtwork';
import {AdventureFinishGallery} from '/src/pages/adventures/AdventureFinishGallery';
import '/src/globals.css';
createRoot(document.getElementById('root')).render(<main className="mx-auto max-w-6xl p-5"><SerumCatalogue/><AdventureFinishGallery/></main>);
`
};
const server = await createServer({
  root,
  cacheDir,
  publicDir,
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
          if (req.url !== "/") return next();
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
    viewport: { width: 1280, height: 1000 }
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  const forms = [
    "Veil",
    "Runes",
    "Hide",
    "Crest",
    "Fangs",
    "Talons",
    "Spines",
    "Wings",
    "Wraith",
    "Sovereign",
    "Avatar"
  ];
  const essences = [
    "Bloom",
    "Ember",
    "Tidal",
    "Frost",
    "Storm",
    "Crystal",
    "Solar",
    "Starlight",
    "Dreadthorn",
    "Bloodmoon",
    "Voidheart"
  ];
  const catalogue = page.locator("section").first();
  for (const form of forms) {
    await page.getByRole("combobox", { name: "Form", exact: true }).click();
    await page.getByRole("option", { name: form, exact: true }).click();
    assert.equal(await catalogue.locator("li").count(), 11);
    for (const essence of essences)
      await catalogue
        .getByRole("heading", { name: essence + " " + form, exact: true })
        .waitFor();
    await catalogue.locator("li").last().scrollIntoViewIfNeeded();
    await page.waitForFunction(() =>
      [...document.querySelectorAll("section:first-child li img")].every(
        (img) => img.complete && img.naturalWidth > 0
      )
    );
  }
  const sheetUrl = await page
    .getByRole("link", { name: "View all 121 bottles" })
    .getAttribute("href");
  const sheet = await page.request.get(new URL(sheetUrl, page.url()).href);
  assert.equal(sheet.status(), 200);
  assert.match(sheet.headers()["content-type"], /^image\/webp/);
  await page.getByRole("combobox", { name: "Form", exact: true }).click();
  await page.getByRole("option", { name: "Veil", exact: true }).click();
  await page.screenshot({
    path: "/tmp/yunipals-serum-catalogue-desktop.png",
    fullPage: true
  });
  for (const finish of ["Normal", "Golden", "Black"]) {
    const trigger = page.getByRole("button", {
      name: "View " + finish + " finish concept larger",
      exact: true
    });
    await trigger.click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    await page.waitForFunction(() =>
      [...document.querySelectorAll("dialog img")].some(
        (img) => img.complete && img.naturalWidth > 0
      )
    );
    const viewer = dialog.getByRole("group", {
      name: "Interactive Yunipal card",
      exact: true
    });
    await viewer.focus();
    await viewer.press("ArrowRight");
    await page.waitForFunction(
      () =>
        parseFloat(
          document
            .querySelector("dialog .tilt-card")
            .style.getPropertyValue("--rotate-y")
        ) > 0
    );
    await page.keyboard.press("Escape");
    assert.equal(await dialog.count(), 0);
    assert.equal(
      await trigger.evaluate((el) => el === document.activeElement),
      true
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page
    .getByRole("button", {
      name: "View Golden finish concept larger",
      exact: true
    })
    .click();
  await page.getByRole("dialog").waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  await page.screenshot({
    path: "/tmp/yunipals-finish-lightbox-mobile.png",
    fullPage: true
  });
  await page.keyboard.press("Escape");
  await page.screenshot({
    path: "/tmp/yunipals-serum-catalogue-mobile.png",
    fullPage: true
  });
  assert.deepEqual(errors, []);
  console.log(
    "PASS all 121 serum images, essence overview/form switching, all three finish dialogs, tilt keyboard control, Escape/focus restoration and mobile/reduced motion"
  );
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
