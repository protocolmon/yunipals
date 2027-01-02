// Real crew builder, wallet picker and response validation; wallet/RPC/API are fixtures.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { createServer, transformWithEsbuild } from "vite";

const { values } = parseArgs({
  options: { playwright: { type: "string" }, chromium: { type: "string" } }
});
const root = fileURLToPath(new URL("..", import.meta.url));
const owner = "0x1111111111111111111111111111111111111111";
const hash = "0x" + "a".repeat(64);
const day = Math.floor(Date.now() / 86400000);
let rules = {
  enabled: true,
  day,
  timestamp: day * 86400 + 100,
  requestId: "10",
  ready: true,
  color: 1,
  monsterType: 1
};
const card = (id, color, horn, monsterType, bornToday = false) => ({
  tokenId: String(id),
  owner,
  level: 0,
  sources: [
    {
      tokenId: String(id),
      originalTokenId: "1",
      sequence: id,
      mintedAt: (day - (bornToday ? 0 : 1)) * 86400 + 1,
      isOriginal: false,
      packTypeId: "1",
      variantId: id,
      monsterType,
      color,
      horn,
      glitter: 0
    }
  ],
  effectiveSequence: id,
  artVersion: "0",
  historyHash: hash,
  localDoses: 0,
  presence: 0,
  finish: 0,
  history: {
    tokenId: String(id),
    level: 0,
    presence: 0,
    finish: 0,
    doses: [],
    parents: []
  },
  nextAdventureAt: 0,
  unused: null,
  pendingAdventure: null,
  pendingEvolution: null,
  pendingGrade: null,
  graded: false,
  reservedBy: null,
  transferLocked: false,
  artwork: { uri: "/fixture.png", hash },
  metadataURI: "/fixture.json"
});
const cards = [
  card(1, 1, 2, 2),
  card(2, 2, 2, 2),
  card(3, 2, 1, 1, true),
  card(4, 2, 1, 1)
];
const unavailableCards = [
  { graded: true },
  { nextAdventureAt: day * 86400 + 3600 },
  { pendingAdventure: "99" },
  { pendingEvolution: "99" },
  { pendingGrade: "99" },
  { reservedBy: owner },
  { transferLocked: true },
  { owner: "0x2222222222222222222222222222222222222222" }
].map((state, index) => ({ ...card(20 + index, 1, 2, 1), ...state }));
const pickerCard = ({ artwork, historyHash, history, ...summary }) => summary;
const modules = {
  "virtual:crew-wallet.ts": `const noRead=async()=>{window.__rpcReads=(window.__rpcReads??0)+1;throw Error('Unexpected browser RPC read')};const client={getTransactionReceipt:noRead,readContract:noRead,estimateFeesPerGas:noRead,simulateContract:async(tx)=>{window.__draw={day:String(tx.args[0]),value:String(tx.value)}},waitForTransactionReceipt:async()=>({status:'success'})};const wallet={getChainId:async()=>8453,getAddresses:async()=>['${owner}'],writeContract:async()=>{window.__drawSubmissions=(window.__drawSubmissions??0)+1;return '${hash}'}};export const useAccount=()=>({address:'${owner}',chainId:8453});export const usePublicClient=()=>client;export const useWalletClient=(opts)=>{if(location.pathname.startsWith('/adventures/cards/')&&opts?.query?.enabled!==false)throw Error('Unexpected wallet query');return {data:wallet}};export const useReadContract=()=>{throw Error('Unexpected contract read')};export const useSwitchChain=()=>({});`,
  "virtual:adventure-actions.ts": `export const useConnectModal=()=>({openConnectModal:()=>{}});`,
  "virtual:crew-art.tsx": `export const BoosterArtwork=({label})=><img width="240" height="320" src="/images/evolution/finishes/normal.webp" alt={label}/>;`,
  "virtual:crew-entry.tsx": `import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter,useLocation,Routes,Route}from'react-router-dom';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{DailyCrewBuilder}from'/src/pages/adventures/DailyCrewBuilder';import{AdventureCrewRequirements}from'/src/pages/adventures/AdventureCrewRequirements';import{useAdventureOverview}from'/src/pages/adventures/useAdventureOverview';import{AdventurePage}from'/src/pages/adventures/AdventurePage';import{environment}from'/src/environment';import'/src/globals.css';environment.evolutionEnabled=true;environment.portalApiUrl='/fixture';environment.portalChainId=8453;environment.adventuresAddress='${owner}';const query=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});window.__refreshAdventure=()=>query.invalidateQueries({queryKey:['evolution','card']});window.__refresh=()=>query.invalidateQueries({queryKey:['evolution','overview']});function Detail(){const[props,setProps]=React.useState({card:${JSON.stringify(cards[0])},owned:true,open:true,busy:false});window.__detail=setProps;return <div className="mx-auto max-w-lg p-5"><AdventureCrewRequirements daily={useAdventureOverview()} {...props}/></div>;}function App(){const route=useLocation();return route.pathname.startsWith('/adventures/cards/')?<Routes><Route path='/adventures/cards/:tokenId' element={<AdventurePage/>}/></Routes>:route.pathname==='/__crew-detail'?<Detail/>:<DailyCrewBuilder daily={useAdventureOverview()} busy={false} onReview={(survivor,crew)=>window.__review={survivor,crew}}/>;}createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={[location.pathname+location.search]}><QueryClientProvider client={query}><App/></QueryClientProvider></MemoryRouter>);`
};
const cacheDir = await mkdtemp(join(tmpdir(), "crew-ui-"));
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
      name: "crew-fixtures",
      enforce: "pre",
      resolveId(id) {
        if (Object.hasOwn(modules, id)) return "\0" + id;
        if (id === "@rainbow-me/rainbowkit")
          return "\0virtual:adventure-actions.ts";
        if (id === "wagmi") return "\0virtual:crew-wallet.ts";
        if (id.endsWith("/BoosterCollection")) return "\0virtual:crew-art.tsx";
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
          if (
            !["/__crew", "/__crew-detail", "/adventures/cards/1"].includes(
              req.url.split("?")[0]
            )
          )
            return next();
          res.setHeader("Content-Type", "text/html");
          res.end(
            await vite.transformIndexHtml(
              req.url,
              '<!doctype html><html><meta name="viewport" content="width=device-width, initial-scale=1"><body><div id="root"></div><script type="module" src="/@id/__x00__virtual:crew-entry.tsx"></script></body></html>'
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
    headless: true,
    executablePath: values.chromium,
    args: ["--no-sandbox"]
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 1000 }
  });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let drawQuotes = 0;
  let crewFailure = false;
  let crewGate;
  let linkedCardOverride;
  let cardGate;
  let cardFailure = false;
  let paginatedWallet = false;
  let availabilityOverride;
  let availabilityGate;
  let availabilityFailure = 0;
  let availabilityReads = 0;
  let walletReads = 0;
  let checkedWalletPages;
  let walletFailure = false;
  let walletGate;
  const detailRequests = new Set();
  await page.route("**/fixture/v1/evolution/**", async (route) => {
    if (route.request().frame().url().includes("/adventures/cards/"))
      detailRequests.add(new URL(route.request().url()).pathname);
    if (route.request().url().endsWith("/overview")) {
      await crewGate;
      return route.fulfill(
        crewFailure
          ? { status: 503, body: "" }
          : {
              json: {
                crew: rules,
                adventurePaused: false,
                evolutionPaused: false,
                serumRemaining: 1000,
                fusionRemaining: 999
              }
            }
      );
    }
    if (route.request().url().includes("/crew/availability")) {
      availabilityReads++;
      await availabilityGate;
      return route.fulfill(
        availabilityFailure
          ? { status: availabilityFailure, body: "" }
          : {
              json: {
                day: rules.day,
                timestamp: rules.timestamp,
                canFormCrew: true,
                missingSlots: [],
                needsNewborn: false,
                needsDistinct: false,
                ...availabilityOverride
              }
            }
      );
    }
    if (route.request().url().includes("/owners/")) {
      assert.equal(
        new URL(route.request().url()).searchParams.get("view"),
        "picker"
      );
      walletReads++;
      await walletGate;
      if (walletFailure) return route.fulfill({ status: 503, body: "" });
      if (checkedWalletPages) {
        const after = new URL(route.request().url()).searchParams.get("after");
        const index = after ? Number(after) : 0;
        return route.fulfill({
          json: {
            cards: checkedWalletPages[index].map(pickerCard),
            nextAfter:
              index + 1 < checkedWalletPages.length ? String(index + 1) : null
          }
        });
      }
    }
    if (route.request().url().includes("/crew/quote")) {
      drawQuotes++;
      return route.fulfill({
        json: {
          chainId: 8453,
          adventures: owner,
          day,
          value: "125",
          expiresAt: Math.min(
            Math.floor(Date.now() / 1000) + 300,
            (day + 1) * 86400 - 1
          )
        }
      });
    }
    if (route.request().url().includes("/sponsorship"))
      return route.fulfill({ json: { limit: 1000, used: 0, remaining: 1000 } });
    const linkedId = new URL(route.request().url()).pathname.match(
      /\/cards\/(\d+)(?:\/view)?$/
    )?.[1];
    if (linkedId) {
      assert.ok(route.request().url().endsWith("/view"));
      await cardGate;
      if (cardFailure)
        return route.fulfill({
          status: 503,
          json: {
            error:
              "Evolution is waiting for confirmed chain and indexer data. Please retry."
          }
        });
      return route.fulfill({
        json: {
          card:
            linkedCardOverride ??
            cards.find((card) => card.tokenId === linkedId),
          timestamp: rules.timestamp
        }
      });
    }
    assert.ok(route.request().url().includes("/owners/"));
    const pageData = paginatedWallet
      ? new URL(route.request().url()).searchParams.has("after")
        ? { cards: [cards[0]], nextAfter: null }
        : { cards: unavailableCards, nextAfter: "more" }
      : { cards: [...cards, ...unavailableCards], nextAfter: null };
    return route.fulfill({
      json: { ...pageData, cards: pageData.cards.map(pickerCard) }
    });
  });
  await page.goto(
    `http://127.0.0.1:${server.httpServer.address().port}/__crew`
  );
  await page
    .getByRole("button", { name: /Review crew and sacrifices/ })
    .waitFor();
  const choose = async (id) =>
    page
      .getByRole("button", { name: new RegExp(`Yunipal #${id}(?:\\s|$)`) })
      .click();
  // Only available cards matching the current slot can be selected.
  await page
    .getByRole("button", { name: "Choose Yunipal #1", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Choose Yunipal #2", exact: true })
      .count(),
    0
  );
  for (const value of unavailableCards) {
    assert.equal(
      await page
        .getByRole("button", {
          name: `Choose Yunipal #${value.tokenId}`,
          exact: true
        })
        .count(),
      0
    );
  }
  await choose(1);
  await page
    .getByRole("button", { name: "Diamond-horn monster", exact: true })
    .click();
  // Card 1 also has a diamond horn, but is already occupying the color slot.
  assert.equal(
    await page
      .getByRole("button", { name: "Choose Yunipal #1", exact: true })
      .count(),
    0
  );
  await choose(2);
  await page
    .locator("#daily-crew > div.grid > div")
    .nth(2)
    .getByRole("button")
    .click();
  await page
    .getByText("Showing companions born today (UTC) to complete your crew.")
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Choose Yunipal #4", exact: true })
      .count(),
    0
  );
  assert.equal(
    await page
      .getByRole("button", { name: /Review crew and sacrifices/ })
      .isDisabled(),
    true
  );
  await choose(3);
  await page.getByRole("radio").nth(1).check();
  const survivorRadio = page.getByRole("radio").nth(1);
  assert.deepEqual(
    await survivorRadio.evaluate((input) => ({
      input: getComputedStyle(input).cursor,
      label: getComputedStyle(input.closest("label")).cursor
    })),
    { input: "pointer", label: "pointer" }
  );
  await survivorRadio.press("ArrowRight");
  assert.equal(await page.getByRole("radio").nth(2).isChecked(), true);
  assert.equal(await survivorRadio.isChecked(), false);
  await page.getByRole("radio").nth(2).press("ArrowLeft");
  assert.equal(await survivorRadio.isChecked(), true);
  assert.equal(
    await survivorRadio.evaluate(
      (input) => getComputedStyle(input).outlineStyle
    ),
    "solid"
  );
  await page
    .getByRole("button", { name: /Review crew and sacrifices/ })
    .click();
  assert.deepEqual(await page.evaluate(() => window.__review), {
    survivor: "2",
    crew: { tokenIds: ["1", "2", "3"], day }
  });
  assert.match(
    await page.locator("#daily-crew").innerText(),
    /guaranteed serum/
  );
  assert.match(
    await page.locator("#daily-crew").innerText(),
    /permanently sacrificed/
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    ),
    true
  );
  await page.screenshot({
    path: "/tmp/yunipals-daily-crew-desktop.png",
    fullPage: true
  });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    ),
    true
  );
  await page.screenshot({
    path: "/tmp/yunipals-daily-crew-mobile.png",
    fullPage: true
  });
  // A UTC rollover clears the accepted selection and prevents stale departure.
  rules = { ...rules, day: day + 1, timestamp: (day + 1) * 86400 + 1 };
  await page.evaluate(() => window.__refresh());
  await page
    .getByText("Select this slot, then choose a companion below.")
    .first()
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: /Review crew and sacrifices/ })
      .isDisabled(),
    true
  );
  // No fee polling while browsing; an explicit review requests an API quote.
  rules = { ...rules, day, requestId: "0", ready: false };
  await page.evaluate(() => window.__refresh());
  const reviewDraw = page.getByRole("button", {
    name: "Review daily draw",
    exact: true
  });
  await reviewDraw.waitFor();
  assert.equal(drawQuotes, 0);
  assert.equal(await page.evaluate(() => window.__rpcReads ?? 0), 0);
  await reviewDraw.click();
  const revealDraw = page.getByRole("button", {
    name: /Reveal today's requirements.*ETH/
  });
  await revealDraw.waitFor();
  assert.equal(drawQuotes, 1);
  assert.equal(await page.evaluate(() => window.__drawSubmissions ?? 0), 0);
  await revealDraw.click();
  await page.waitForFunction(() => window.__drawSubmissions === 1);
  assert.deepEqual(await page.evaluate(() => window.__draw), {
    day: String(day),
    value: "125"
  });
  assert.equal(await page.evaluate(() => window.__rpcReads ?? 0), 0);
  rules = { ...rules, day, ready: true, requestId: "10" };
  let releaseCrew;
  crewGate = new Promise((resolve) => {
    releaseCrew = resolve;
  });
  await page.goto(
    `http://127.0.0.1:${server.httpServer.address().port}/__crew-detail`
  );
  const detailLink = page.getByRole("link", {
    name: "Build today's crew",
    exact: true
  });
  const disabledAction = page.getByRole("button", {
    name: "Build today's crew",
    exact: true
  });
  await disabledAction.waitFor();
  assert.equal(await disabledAction.isDisabled(), true);
  releaseCrew();
  await detailLink.waitFor();
  assert.equal(
    await detailLink.getAttribute("href"),
    "/adventures?crewCard=1#daily-crew"
  );
  assert.equal(await page.getByRole("listitem").count(), 3);
  // Every daily trait must decode and be included in the curated deployment.
  const assetManifest = await readFile(
    join(root, "scripts/boosters/build-collection-live.mjs"),
    "utf8"
  );
  const renderedTraits = new Set();
  const savedRules = rules;
  for (let species = 1; species <= 11; species += 1) {
    rules = {
      ...savedRules,
      color: ((species - 1) % 6) + 1,
      monsterType: species
    };
    const previousImages = await page
      .getByRole("listitem")
      .getByRole("img")
      .evaluateAll((images) => images.map((image) => image.src).join());
    await page.evaluate(() => window.__refresh());
    if (species > 1)
      await page.waitForFunction(
        (previous) =>
          Array.from(document.querySelectorAll("li img"))
            .map((image) => image.src)
            .join() !== previous,
        previousImages
      );
    for (const image of await page
      .getByRole("listitem")
      .getByRole("img")
      .all()) {
      await image.scrollIntoViewIfNeeded();
      await image.evaluate((element) => element.decode());
      const src = await image.getAttribute("src");
      assert(src.startsWith("/images/adventure-traits/"));
      assert(
        assetManifest.includes(`"${src.slice(1)}"`),
        `Missing deployed trait: ${src}`
      );
      renderedTraits.add(src);
    }
  }
  assert.equal(
    renderedTraits.size,
    18,
    "All six colors, eleven species and the diamond horn must load"
  );
  rules = savedRules;
  await page.evaluate(() => window.__refresh());
  await page
    .getByRole("img", { name: "Yuniair trait illustration", exact: true })
    .waitFor();
  const showCard = async (value, props = {}) =>
    page.evaluate(
      ({ value, props }) =>
        window.__detail({
          card: value,
          owned: true,
          open: true,
          busy: false,
          ...props
        }),
      { value, props }
    );
  for (const [slot, value] of cards.slice(0, 3).entries()) {
    await showCard(value);
    await page
      .getByRole("listitem")
      .nth(slot)
      .getByText("Matches this Yunipal", { exact: true })
      .waitFor();
    await detailLink.waitFor();
  }
  await page
    .getByText(/This Yunipal meets the born-today requirement/)
    .waitFor();
  // Fusions match any source, as in the crew builder; a newborn is a crew-wide requirement.
  await showCard({
    ...cards[0],
    level: 1,
    sources: [card(8, 2, 1, 2).sources[0], cards[0].sources[0]]
  });
  await page
    .getByRole("listitem")
    .first()
    .getByText("Matches this Yunipal", { exact: true })
    .waitFor();
  await detailLink.waitFor();
  for (const [value, props, reason] of [
    [card(7, 2, 1, 2), {}, /does not match any/],
    [{ ...cards[0], graded: true }, {}, /Graded monsters/],
    [{ ...cards[0], nextAdventureAt: rules.timestamp + 3600 }, {}, /cooldown/],
    ...[
      "pendingAdventure",
      "pendingEvolution",
      "pendingGrade",
      "reservedBy"
    ].map((key) => [
      { ...cards[0], [key]: key === "reservedBy" ? owner : "99" },
      {},
      /pending action or is locked/
    ]),
    [{ ...cards[0], transferLocked: true }, {}, /pending action or is locked/],
    [cards[0], { owned: false }, /owning wallet/],
    [cards[0], { open: false }, /currently paused/],
    [cards[0], { busy: true }, /Finish the current action/]
  ]) {
    await showCard(value, props);
    await page.getByRole("status").filter({ hasText: reason }).waitFor();
    assert.equal(await disabledAction.isDisabled(), true);
    assert.equal(await detailLink.count(), 0);
  }
  await showCard(cards[0]);
  await detailLink.waitFor();
  for (const state of [
    { ready: false },
    { enabled: false },
    { day: day - 1 }
  ]) {
    const saved = rules;
    rules = { ...rules, ...state };
    await page.evaluate(() => window.__refresh());
    await disabledAction.waitFor();
    assert.equal(await disabledAction.isDisabled(), true);
    assert.equal(await page.getByRole("listitem").count(), 0);
    rules = saved;
    await page.evaluate(() => window.__refresh());
    await detailLink.waitFor();
  }
  crewFailure = true;
  await page.evaluate(() => window.__refresh());
  await page.getByRole("alert").waitFor();
  assert.equal(await disabledAction.isDisabled(), true);
  crewFailure = false;
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await detailLink.waitFor();
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.screenshot({
    path: "/tmp/yunipals-crew-detail-desktop.png",
    fullPage: true
  });
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  await page.screenshot({
    path: "/tmp/yunipals-crew-detail-mobile.png",
    fullPage: true
  });
  assert.equal(await page.evaluate(() => window.__rpcReads ?? 0), 0);
  console.log(
    "PASS detail requirements: each slot, fused sources, newborn guidance, nonmatches, cooldown/locks/grades, ownership, paused/busy states, unavailable/unrevealed/stale rules, retry, desktop/mobile"
  );
  // Exercise the actual detail CTA through the router into the real builder.
  let releaseCard;
  cardGate = new Promise((resolve) => {
    releaseCard = resolve;
  });
  await detailLink.click();
  await page
    .getByRole("status")
    .filter({ hasText: "Adding your Yunipal to today’s crew" })
    .waitFor();
  assert.equal(await page.getByRole("radio").count(), 0);
  assert.equal(
    await page
      .getByText("Choose three different monsters.", { exact: true })
      .count(),
    0
  );
  assert.equal(
    await page.getByRole("button", { name: /Choose Yunipal/ }).count(),
    0
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await page
      .locator(".yunipals-loader-orbit")
      .evaluate((el) => getComputedStyle(el).animationName),
    "none"
  );
  await page.screenshot({
    path: "/tmp/yunipals-crew-placing.png",
    fullPage: true
  });
  releaseCard();
  const slots = page.locator("#daily-crew > div.grid > div");
  await slots.nth(0).getByRole("radio").waitFor();
  assert.equal(await slots.nth(0).getByRole("radio").isChecked(), true);
  assert.equal(
    await slots.nth(1).getByRole("button").getAttribute("aria-pressed"),
    "true"
  );
  // A refresh of daily data must not replace a deliberate survivor choice.
  await choose(2);
  await slots.nth(1).getByRole("radio").check();
  await page.evaluate(() => window.__refresh());
  assert.equal(await slots.nth(1).getByRole("radio").isChecked(), true);
  // Removal preserves another survivor, frees the slot and never reapplies the linked card.
  const removeFirst = page.getByRole("button", {
    name: "Remove Yunipal #1 from crew",
    exact: true
  });
  const removeSize = await removeFirst.boundingBox();
  assert.ok(removeSize.width >= 44 && removeSize.height >= 44);
  await removeFirst.click();
  assert.equal(await slots.nth(1).getByRole("radio").isChecked(), true);
  assert.equal(
    await slots
      .nth(0)
      .getByRole("button")
      .evaluate((el) => el === document.activeElement),
    true
  );
  await page.evaluate(() => window.__refresh());
  assert.equal(await page.getByRole("radio").count(), 1);
  assert.equal(await removeFirst.count(), 0);
  await choose(1);
  await page
    .getByRole("button", { name: "Remove Yunipal #2 from crew", exact: true })
    .click();
  assert.equal(await page.getByRole("radio", { checked: true }).count(), 0);
  assert.equal(
    await page
      .getByRole("button", { name: "Review crew and sacrifices", exact: true })
      .isDisabled(),
    true
  );
  await removeFirst.click();
  assert.equal(await page.getByRole("radio").count(), 0);
  assert.equal(
    await page
      .getByText("Choose three different monsters.", { exact: true })
      .count(),
    0
  );
  // A direct link (or reload) works for every slot, independently of wallet pagination.
  for (const [index, value] of cards.slice(0, 3).entries()) {
    await page.goto(
      `http://127.0.0.1:${server.httpServer.address().port}/__crew?crewCard=${value.tokenId}`
    );
    await slots.nth(index).getByRole("radio").waitFor();
    assert.equal(await page.getByRole("radio").count(), 1);
    assert.equal(await slots.nth(index).getByRole("radio").isChecked(), true);
  }
  // The selected blue card is fetched directly even when absent from the wallet page.
  rules = { ...rules, color: 3 };
  linkedCardOverride = card(504, 3, 2, 3);
  linkedCardOverride.sources[0].sequence = 0;
  linkedCardOverride.effectiveSequence = 0;
  await page.goto(
    `http://127.0.0.1:${server.httpServer.address().port}/__crew?crewCard=504`
  );
  await slots.nth(0).getByRole("radio").waitFor();
  await slots.nth(0).getByText("#504 · Sequence 0", { exact: true }).waitFor();
  assert.equal(await slots.nth(0).getByRole("radio").isChecked(), true);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.screenshot({
    path: "/tmp/yunipals-crew-prefilled-desktop.png",
    fullPage: true
  });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  await page.screenshot({
    path: "/tmp/yunipals-crew-prefilled-mobile.png",
    fullPage: true
  });
  rules = { ...rules, color: 1 };
  // A card matching several traits occupies only the first matching slot.
  linkedCardOverride = card(1, 1, 2, 1);
  await page.goto(
    `http://127.0.0.1:${server.httpServer.address().port}/__crew?crewCard=1`
  );
  await slots.nth(0).getByRole("radio").waitFor();
  assert.equal(await page.getByRole("radio").count(), 1);
  for (const [value, reason] of [
    [
      { ...cards[0], owner: "0x2222222222222222222222222222222222222222" },
      /owning wallet/
    ],
    [{ ...cards[0], graded: true }, /Graded monsters/],
    [{ ...cards[0], pendingAdventure: "99" }, /pending action/],
    [{ ...cards[0], nextAdventureAt: rules.timestamp + 3600 }, /cooldown/],
    [card(1, 2, 1, 2), /does not match an empty slot/]
  ]) {
    linkedCardOverride = value;
    await page.goto(
      `http://127.0.0.1:${server.httpServer.address().port}/__crew?crewCard=1`
    );
    await page.getByRole("alert").filter({ hasText: reason }).waitFor();
    assert.equal(await page.getByRole("radio").count(), 0);
    assert.equal(
      await page
        .getByRole("button", { name: "Review crew and sacrifices" })
        .isDisabled(),
      true
    );
  }
  console.log(
    "PASS detail-to-builder navigation, delayed card loading, every matching slot, reload, single assignment, survivor preservation and fresh eligibility/ownership checks"
  );
  // An empty filtered page must still allow finding eligible cards on later pages.
  rules = { ...rules, timestamp: day * 86400 + 100 };
  paginatedWallet = true;
  await page.goto(
    `http://127.0.0.1:${server.httpServer.address().port}/__crew`
  );
  await page.getByText(/No eligible companions for this slot/).waitFor();
  assert.equal(
    await page.getByRole("button", { name: /^Choose Yunipal/ }).count(),
    0
  );
  await page
    .getByRole("button", { name: "Load more cards", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Choose Yunipal #1", exact: true })
    .waitFor();
  assert.equal(
    await page.getByRole("link", { name: "Open packs", exact: true }).count(),
    0
  );
  await choose(1);
  await slots.nth(0).getByRole("radio").waitFor();
  await slots.nth(1).getByRole("button").click();
  await page.getByText(/No eligible companions for this slot/).waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Load more cards", exact: true })
      .count(),
    0
  );
  console.log(
    "PASS crew picker filters grades, cooldowns, locks, pending actions, ownership, wrong traits and duplicate slots; empty filtered pages retain pagination"
  );
  // Any last slot must supply the newborn; replacing the only newborn must preserve it.
  paginatedWallet = false;
  await page.goto(
    `http://127.0.0.1:${server.httpServer.address().port}/__crew`
  );
  await choose(1);
  await slots.nth(2).getByRole("button").click();
  await choose(4);
  await slots.nth(1).getByRole("button").click();
  await page.getByText(/No matching companions born today/).waitFor();
  assert.equal(
    await page.getByRole("button", { name: /^Choose Yunipal/ }).count(),
    0
  );
  const openPacks = page.getByRole("link", { name: "Open packs", exact: true });
  assert.equal(await openPacks.getAttribute("href"), "/boosters");
  await slots
    .nth(2)
    .getByRole("button", { name: "Yuniair", exact: true })
    .click();
  await choose(3);
  await slots.nth(1).getByRole("button").click();
  await choose(2);
  assert.equal(await openPacks.count(), 0);
  await slots
    .nth(2)
    .getByRole("button", { name: "Yuniair", exact: true })
    .click();
  assert.equal(
    await page
      .getByRole("button", { name: "Choose Yunipal #4", exact: true })
      .count(),
    0
  );
  await page
    .getByRole("button", { name: "Remove Yunipal #3 from crew", exact: true })
    .click();
  assert.equal(
    await page
      .getByRole("button", { name: "Choose Yunipal #4", exact: true })
      .count(),
    0
  );
  await page
    .getByRole("button", { name: "Remove Yunipal #2 from crew", exact: true })
    .click();
  await slots.nth(2).getByRole("button").click();
  await page
    .getByRole("button", { name: "Choose Yunipal #4", exact: true })
    .waitFor();
  console.log(
    "PASS newborn filtering for the final slot and replacements, eligibility recalculated after removal, and pack-opening CTA for empty matches"
  );
  // The prominent indicator also covers delayed rules when card data arrives first.
  let releaseAvailability;
  availabilityGate = new Promise((resolve) => {
    releaseAvailability = resolve;
  });
  const readsBeforeCheck = walletReads;
  await page.goto(
    `http://127.0.0.1:${server.httpServer.address().port}/__crew`
  );
  await page
    .getByRole("status")
    .filter({ hasText: "Checking which companions" })
    .waitFor();
  assert.equal(walletReads, readsBeforeCheck);
  availabilityOverride = {
    canFormCrew: false,
    missingSlots: [1],
    needsNewborn: true,
    needsDistinct: true
  };
  releaseAvailability();
  availabilityGate = undefined;
  await page
    .getByText("A new companion for today’s adventure", { exact: true })
    .waitFor();
  assert.equal(walletReads, readsBeforeCheck);
  assert.equal(
    await page.getByRole("button", { name: /^Choose Yunipal/ }).count(),
    0
  );
  await page
    .getByText("A matching companion born today (UTC)", { exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("link", { name: "Open packs", exact: true })
      .getAttribute("href"),
    "/boosters"
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Load more cards", exact: true })
      .count(),
    0
  );
  await page
    .getByRole("img", {
      name: "Yunipals booster pack featuring a blue Yunidragon"
    })
    .scrollIntoViewIfNeeded();
  await page.waitForFunction(() => {
    const image = document.querySelector(
      'img[src="/images/boosters/yunipals-pack-v1.webp"]'
    );
    return image?.complete && image.naturalWidth > 0;
  });
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.screenshot({
    path: "/tmp/yunipals-crew-open-packs-desktop.png",
    fullPage: true
  });
  // The settled result stays put beyond the old polling interval and on focus/reconnect.
  const settledReads = availabilityReads;
  await page.evaluate(() => {
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("online"));
  });
  await page.waitForTimeout(16000);
  assert.equal(availabilityReads, settledReads);
  const refreshCrew = page.getByRole("button", {
    name: "Refresh crew availability",
    exact: true
  });
  assert.equal(await refreshCrew.textContent(), "");
  assert.equal(
    await refreshCrew
      .locator("..")
      .getByRole("link", { name: "Open packs", exact: true })
      .count(),
    1
  );
  availabilityGate = new Promise((resolve) => {
    releaseAvailability = resolve;
  });
  await refreshCrew.click();
  await page.waitForFunction(
    () =>
      document.querySelector('button[aria-label="Refresh crew availability"]')
        ?.disabled
  );
  assert.equal(await refreshCrew.getAttribute("aria-busy"), "true");
  assert.equal(availabilityReads, settledReads + 1);
  releaseAvailability();
  availabilityGate = undefined;
  await page.waitForFunction(
    () =>
      !document.querySelector('button[aria-label="Refresh crew availability"]')
        ?.disabled
  );
  // The fast endpoint can fail without falling back to manual pagination.
  availabilityFailure = 503;
  await page
    .getByRole("button", { name: "Refresh crew availability", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Choose Yunipal #1", exact: true })
    .waitFor();
  assert.ok(walletReads > readsBeforeCheck);
  availabilityFailure = 404;
  linkedCardOverride = cards[0];
  const oldCards = cards.map((value) => ({
    ...value,
    sources: value.sources.map((source) => ({
      ...source,
      mintedAt: (day - 1) * 86400
    }))
  }));
  checkedWalletPages = [oldCards.slice(0, 2), oldCards.slice(2)];
  let releaseWallet;
  walletGate = new Promise((resolve) => {
    releaseWallet = resolve;
  });
  const beforeFallback = walletReads;
  await page.goto(
    `http://127.0.0.1:${server.httpServer.address().port}/__crew`
  );
  await page
    .getByRole("status")
    .filter({ hasText: "Checking which companions" })
    .waitFor();
  assert.equal(
    await page.getByRole("link", { name: "Open packs", exact: true }).count(),
    0
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Load more cards", exact: true })
      .count(),
    0
  );
  releaseWallet();
  walletGate = undefined;
  await page
    .getByText("A new companion for today’s adventure", { exact: true })
    .waitFor();
  assert.equal(walletReads - beforeFallback, 2);
  assert.equal(
    await page.getByRole("button", { name: /^Choose Yunipal/ }).count(),
    0
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Load more cards", exact: true })
      .count(),
    0
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "/tmp/yunipals-crew-open-packs-mobile.png",
    fullPage: true
  });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  // A newborn on a later page must be found before declaring the crew missing.
  checkedWalletPages = [
    oldCards.filter((value) => value.tokenId !== cards[2].tokenId),
    [cards[2]]
  ];
  await page
    .getByRole("button", { name: "Refresh crew availability", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Choose Yunipal #1", exact: true })
    .waitFor();
  // Neither endpoint responding is an error, never evidence of no newborns.
  walletFailure = true;
  await page.goto(
    `http://127.0.0.1:${server.httpServer.address().port}/__crew`
  );
  await page
    .getByRole("button", { name: "Retry crew check", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByText("A new companion for today’s adventure", { exact: true })
      .count(),
    0
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Load more cards", exact: true })
      .count(),
    0
  );
  walletFailure = false;
  checkedWalletPages = undefined;
  availabilityFailure = 0;
  availabilityOverride = undefined;
  await page
    .getByRole("button", { name: "Retry crew check", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Choose Yunipal #1", exact: true })
    .waitFor();
  console.log(
    "PASS automatic complete crew check, missing-newborn pack artwork without pagination, later-page newborns, endpoint fallback, errors/retry and mobile layout"
  );
  let releaseRules;
  crewGate = new Promise((resolve) => {
    releaseRules = resolve;
  });
  linkedCardOverride = cards[0];
  await page.goto(
    `http://127.0.0.1:${server.httpServer.address().port}/__crew?crewCard=1`
  );
  await page
    .getByRole("status")
    .filter({ hasText: "Adding your Yunipal to today’s crew" })
    .waitFor();
  assert.equal(await page.getByRole("radio").count(), 0);
  releaseRules();
  await page
    .getByRole("button", { name: "Remove Yunipal #1 from crew", exact: true })
    .waitFor();
  // Crew placement can finish before the collection availability request.
  await page.locator(".yunipals-loader-mark").waitFor({ state: "detached" });
  console.log(
    "PASS automatic crew placement loader with slow card/rules, reduced motion, removable members, survivor clearing/preservation and keyboard focus"
  );
  // Render the full detail page through a slow response, an outage and recovery.
  let releaseDetailCard;
  cardGate = new Promise((resolve) => {
    releaseDetailCard = resolve;
  });
  cardFailure = true;
  await page.goto(
    `http://127.0.0.1:${server.httpServer.address().port}/adventures/cards/1`
  );
  const finding = page
    .getByRole("status")
    .filter({ hasText: "Finding your companion" });
  await finding.waitFor();
  assert.equal(await finding.locator(".yunipals-loader-mark").count(), 1);
  releaseDetailCard();
  const retryCard = page.getByRole("button", {
    name: "Retry loading this Yunipal"
  });
  await retryCard.waitFor();
  assert.equal(
    await page.getByText("Evolution is waiting", { exact: false }).count(),
    0
  );
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  await page.screenshot({ path: "/tmp/adventure-recovery-mobile.png" });
  // Automatic polling recovers without navigation or a wallet action.
  cardFailure = false;
  await page
    .getByRole("heading", { name: "Yunipal #1", exact: true })
    .waitFor();
  assert.equal(await retryCard.count(), 0);
  assert.deepEqual([...detailRequests].sort(), [
    "/fixture/v1/evolution/cards/1/view",
    "/fixture/v1/evolution/overview"
  ]);
  assert.equal(await page.evaluate(() => window.__rpcReads ?? 0), 0);
  // A later failure retains the successfully loaded companion and allows retry.
  cardFailure = true;
  await page.evaluate(() => window.__refreshAdventure());
  await page
    .getByText("Couldn’t refresh this Yunipal", { exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("heading", { name: "Yunipal #1", exact: true })
      .count(),
    1
  );
  cardGate = new Promise((resolve) => {
    releaseDetailCard = resolve;
  });
  cardFailure = false;
  await retryCard.click();
  // React Query notifies React asynchronously; a click returning does not
  // guarantee the disabled state has rendered yet. Keep the response gated
  // until the UI confirms that the retry is in progress.
  await retryCard.and(page.locator(":disabled")).waitFor();
  releaseDetailCard();
  await retryCard.waitFor({ state: "detached" });
  console.log(
    "PASS full adventure page branded loader, 503 recovery, retained card details, retry controls and mobile layout"
  );
  // Restoring a saved transaction cannot turn an ordinary view into an RPC poll.
  await page.evaluate(
    ({ owner, hash }) =>
      localStorage.setItem(
        `yunipals:evolution:8453::${owner}`,
        JSON.stringify({ hash, kind: "serum", tokenId: "1" })
      ),
    { owner, hash }
  );
  await page.reload();
  const resume = page.getByRole("button", {
    name: "Check pending transaction"
  });
  await resume.waitFor();
  assert.equal(await page.evaluate(() => window.__rpcReads ?? 0), 0);
  await resume.click();
  await page.waitForFunction(() => window.__rpcReads === 1);
  assert.deepEqual(errors, []);
  console.log(
    "PASS real crew selection: wrong traits, newborn requirement, selected survivor, midnight rollover, desktop/mobile, API draw review, no browser contract reads or page errors"
  );
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
