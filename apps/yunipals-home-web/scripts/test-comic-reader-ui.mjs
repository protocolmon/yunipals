import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createServer, transformWithEsbuild } from "vite";
const root = fileURLToPath(new URL("..", import.meta.url));
const output = process.argv[2] ?? "/tmp/yunipals-comic-reader-ui";
await mkdir(output, { recursive: true });
const png = await readFile(
  new URL("../public/images/yunipals-base-banner.webp", import.meta.url)
);
const base = "http://127.0.0.1:5217";
const manifest = {
  version: "arena-comic/v1",
  tournamentId: "1",
  inputHash: "0x" + "a".repeat(64),
  outcomeHash: "0x" + "b".repeat(64),
  championId: "cedar",
  title: "Yunipals Arena #1",
  pdf: "https://comic.example.test/comic.pdf",
  pages: ["COVER", "SF1", "SF2", "FINAL"].map((id) => ({
    id,
    image: `https://comic.example.test/${id}.png`,
    sha256: "c".repeat(64),
    width: 1024,
    height: 1536,
    alt: `${id} fixture comic illustration`
  }))
};
const modules = {
  "virtual:comic-entry.tsx": `import React from 'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{MemoryRouter,Routes,Route}from'react-router-dom';import{ArenaComicPage,ArenaComicsCollection}from'/src/pages/arena/ComicPages';createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><MemoryRouter initialEntries={['/arena/comics']}><Routes><Route path='/arena/comics' element={<ArenaComicsCollection/>}/><Route path='/arena/comics/:id' element={<ArenaComicPage/>}/></Routes></MemoryRouter></QueryClientProvider>);`,
  "virtual:comic-wagmi.ts": `export const useAccount=()=>({address:undefined,isConnected:false});`,
  "virtual:comic-deployment.ts": `export const useArenaDeployment=()=>({kind:'comic',apiUrl:'${base}/api',scope:'comic:v3',basePath:'/arena',label:'Arena',entry:'2',champion:'6'});const request=async(path)=>{const response=await fetch('${base}/api'+path);if(!response.ok)throw Error('Unavailable');return response.json();};export const useArenaRequest=()=>request;`
};
const server = await createServer({
  root,
  configFile: false,
  cacheDir: output + "/cache",
  server: { host: "127.0.0.1", port: 5217, strictPort: true },
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: {
      "@": root + "/src",
      "@protopals/yunipals-market-core": fileURLToPath(
        new URL("../../../packages/yunipals-market-core/src", import.meta.url)
      )
    }
  },
  plugins: [
    {
      name: "comic-fixture",
      enforce: "pre",
      resolveId(id) {
        if (modules[id]) return "\0" + id;
        if (id === "wagmi") return "\0virtual:comic-wagmi.ts";
        if (
          id.endsWith("/lib/arenaDeployment") ||
          id === "@/lib/arenaDeployment"
        )
          return "\0virtual:comic-deployment.ts";
      },
      load(id) {
        return modules[id.slice(1)];
      },
      async transform(code, id) {
        if (id.startsWith("\0virtual:") && id.endsWith("tsx"))
          return transformWithEsbuild(code, id, {
            loader: "tsx",
            jsx: "automatic"
          });
      },
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const url = new URL(req.url, base);
          if (url.pathname.startsWith("/api/")) {
            res.setHeader("content-type", "application/json");
            const body = url.pathname.endsWith("/media")
              ? {
                  state: "ready",
                  incarnation: "0x" + "d".repeat(64),
                  publication: "0x" + "e".repeat(64),
                  payoutsReleased: true
                }
              : url.pathname.endsWith("comic.json")
                ? manifest
                : url.pathname === "/api/comics"
                  ? {
                      items: [
                        {
                          tokenId: "1",
                          collection: "0x" + "1".repeat(40),
                          incarnation: "0x" + "d".repeat(64)
                        }
                      ],
                      nextCursor: null
                    }
                  : null;
            if (/\.(png|webp)$/.test(url.pathname)) {
              res.setHeader("content-type", "image/png");
              res.end(png);
            } else res.end(JSON.stringify(body));
          } else if (url.pathname === "/") {
            res.setHeader("content-type", "text/html");
            res.end(
              '<html><head><link rel="stylesheet" href="/src/globals.css"></head><body><div id="root"></div><script type="module" src="/@id/__x00__virtual:comic-entry.tsx"></script></body></html>'
            );
          } else next();
        });
      }
    }
  ]
});
await server.listen();
const require = createRequire(
  new URL("../../yunipals-anime-engine/package.json", import.meta.url)
);
const { chromium } = require("playwright-core");
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BINARY,
  args: ["--no-sandbox"]
});
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } }),
      errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("https://comic.example.test/**", (route) =>
      route.fulfill({ contentType: "image/png", body: png })
    );
    await page.goto(base);
    await page
      .getByRole("heading", { name: "Arena Comics", exact: true })
      .waitFor();
    await page.getByRole("link", { name: /Arena #1/ }).click();
    await page.getByText("Cover · 1 / 4", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Next comic page" }).click();
    await page.getByText("Semifinal 1 · 2 / 4", { exact: true }).waitFor();
    await page.keyboard.press("ArrowRight");
    await page.getByText("Semifinal 2 · 3 / 4", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Next comic page" }).click();
    await page.getByText("Final · 4 / 4", { exact: true }).waitFor();
    assert.equal(
      await page.getByRole("button", { name: "Next comic page" }).isDisabled(),
      true
    );
    await page.getByRole("button", { name: "Enlarge" }).click();
    assert.equal(await page.locator("dialog").evaluate((el) => el.open), true);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("dialog").evaluate((el) => el.open), false);
    assert.equal(
      await page
        .getByRole("button", { name: "Enlarge" })
        .evaluate((el) => el === document.activeElement),
      true
    );
    assert.equal(
      await page
        .getByRole("link", { name: "Download PDF" })
        .getAttribute("href"),
      manifest.pdf
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth
      ),
      false
    );
    await page.screenshot({
      path: `${output}/comic-${width}.png`,
      fullPage: true
    });
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Public collection and reader passed at 390px and 1440px: four pages, keyboard, zoom, focus, PDF, no horizontal overflow."
  );
} finally {
  await browser.close();
  await server.close();
}
