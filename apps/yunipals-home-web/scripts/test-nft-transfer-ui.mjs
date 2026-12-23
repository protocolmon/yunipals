// Real detail page, transfer UI, and hooks; wallet/RPC and unrelated page sections
// are fixtures. Every external request is blocked and no transaction is broadcast.
import assert from "node:assert/strict";
import { mkdtemp, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { createServer, transformWithEsbuild } from "vite";

const { values } = parseArgs({
  options: {
    playwright: { type: "string" },
    chromium: { type: "string" },
    screenshots: { type: "string" }
  }
});
const root = fileURLToPath(new URL("..", import.meta.url));
const modules = {
  "virtual:transfer-fixture.ts": `
import {encodeEventTopics,erc721Abi} from 'viem';
export const sender='0x1111111111111111111111111111111111111111';
export const recipient='0x2222222222222222222222222222222222222222';
export const collection='0x3333333333333333333333333333333333333333';
export const hash='0x'+'a'.repeat(64),replacement='0x'+'b'.repeat(64);
export const boosterQueryKey=['transfer-fixture'];
export const boosterAssetUrl=uri=>new URL(uri,window.location.origin).href;
export const boosterAddresses=()=>({monsters:collection});
export const fetchBoosterOwner=async()=>({items:[],nextCursor:null});
export const fetchBoosterMonster=async()=>({item:{tokenId:'503',collection,owner:sender,isOriginal:!window.__offspring,burned:!!window.__burned,metadataUri:'/card.json',monsterType:6,color:5,horn:1,glitter:1,variantId:137,originalKey:'8453:'+collection+':1'}});
export const fetchBoosterOriginal=async()=>({item:{owner:sender}});
export const client={
 chain:{id:8453},
 async readContract(){if(window.__rpcError)throw Error('RPC unavailable');return window.__owner||sender;},
 async simulateContract(request){
  window.__simulations=(window.__simulations||0)+1;
  if(window.__unsafe)throw Error('Recipient contract cannot receive ERC-721 NFTs');
  if(window.__changeDuringSimulation){window.__address=recipient;window.__render();}
  return {request};
 },
 async waitForTransactionReceipt({onReplaced}){
  if(window.__timeout)throw Error('Confirmation timed out');
  if(window.__hold)await new Promise(resolve=>window.__release=resolve);
  const transactionHash=window.__replace?replacement:hash;
  const logs=window.__cancel?[]:[{address:collection,data:'0x',topics:encodeEventTopics({abi:erc721Abi,eventName:'Transfer',args:{from:sender,to:window.__sent.args[1],tokenId:503n}})}];
  const receipt={status:window.__revert?'reverted':'success',transactionHash,logs};
  if(window.__replace)onReplaced({transactionReceipt:receipt});
  if(!window.__revert&&!window.__cancel)window.__owner=window.__sent.args[1];
  return receipt;
 }
};
export const wallet={
 async getChainId(){return window.__chain||8453;},
 async getAddresses(){return [window.__address===undefined?sender:window.__address];},
 async writeContract(request){
  window.__writes=(window.__writes||0)+1;
  if(window.__reject)throw Error('User rejected the request');
  window.__sent=request;return hash;
 }
};
`,
  "virtual:transfer-wagmi.ts": `
import {sender,client,wallet} from 'virtual:transfer-fixture.ts';
export const useAccount=()=>({address:window.__address===undefined?sender:window.__address,chainId:window.__chain||8453});
export const usePublicClient=()=>client;
export const useWalletClient=()=>({data:wallet});
export const useSwitchChain=()=>({isPending:false,switchChainAsync:async()=>{if(window.__switchReject)throw Error('Rejected');window.__chain=8453;window.__render();}});
`,
  "virtual:transfer-art.ts": `
export const useBoosterArtwork=()=>({data:{name:'Yunikles',image:'/images/proposals/yunikles-placeholder.webp',attributes:{type:'Yunikles',color:'Purple',horn:'Spiral',glitter:'Yes'}},portalCard:false});
`,
  "virtual:transfer-sections.tsx": `
import {useAccount} from 'wagmi';
export const BoosterPackSection=()=>null;
export const BoosterRecentOpenings=()=>null;
export const BoosterFAQ=()=>null;
export const MonsterActionCards=()=>null;
// The detail page passes the current owner link through the birth facts.
export const BoosterBirthDetails=({facts})=><>{facts.map(fact=><div key={fact.label}>{fact.value}</div>)}</>;
export const BoosterOriginalControls=({original})=>{
 const {address}=useAccount();return original.owner===address?<button>Open daily cards</button>:null;
};
`,
  "virtual:transfer-entry.tsx": `
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider,useQuery} from '@tanstack/react-query';
import {MemoryRouter,Routes,Route} from 'react-router-dom';
import {BoosterMonsterPage} from '/src/pages/boosters/page';
import {collection,boosterQueryKey} from 'virtual:transfer-fixture.ts';
import '/src/globals.css';
const queries=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
window.__refresh=()=>queries.invalidateQueries();
function App(){
 const [,render]=useState(0);window.__render=()=>render(x=>x+1);
 useQuery({queryKey:[...boosterQueryKey,'normal-collection'],queryFn:async()=>{window.__collectionReads=(window.__collectionReads||0)+1;return [];},staleTime:Infinity});
 return <BoosterMonsterPage/>;
}
createRoot(document.getElementById('root')).render(<React.StrictMode><QueryClientProvider client={queries}><MemoryRouter initialEntries={['/monsters/'+collection+'/503']}><Routes><Route path='/monsters/:collection/:tokenId' element={<App/>}/></Routes></MemoryRouter></QueryClientProvider></React.StrictMode>);
`
};
const cacheDir = await mkdtemp(join(tmpdir(), "nft-transfer-vite-"));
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
      name: "nft-transfer-regression",
      enforce: "pre",
      resolveId(id) {
        if (Object.hasOwn(modules, id)) return "\0" + id;
        if (id === "wagmi") return "\0virtual:transfer-wagmi.ts";
        if (id === "@/lib/boosters" || id === `${root}/src/lib/boosters`)
          return "\0virtual:transfer-fixture.ts";
        if (
          id === "@/hooks/useBoosterArtwork" ||
          id === `${root}/src/hooks/useBoosterArtwork`
        )
          return "\0virtual:transfer-art.ts";
        if (
          /\.\/(BoosterPackSection|BoosterRecentOpenings|BoosterFAQ|BoosterBirthDetails|BoosterOriginalControls|MonsterActionCards)$/.test(
            id
          )
        )
          return "\0virtual:transfer-sections.tsx";
      },
      load(id) {
        if (id.startsWith("\0") && Object.hasOwn(modules, id.slice(1)))
          return transformWithEsbuild(modules[id.slice(1)], id.slice(1), {
            loader: "tsx",
            jsx: "automatic"
          });
      },
      configureServer(vite) {
        vite.middlewares.use(async (req, res, next) => {
          if (req.url === "/images/proposals/yunikles-placeholder.webp") {
            // Approved proposal artwork served locally by Vite.
            req.url =
              "/src/pages/proposals/catalog/yunipal-page/art/yop-unichick.webp";
            return next();
          }
          if (req.url !== "/__transfer") return next();
          res.setHeader("Content-Type", "text/html");
          res.end(
            await vite.transformIndexHtml(
              req.url,
              '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"/></head><body><div id="root"></div><script type="module" src="/@id/__x00__virtual:transfer-entry.tsx"></script></body></html>'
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
  const context = await browser.newContext({
    viewport: { width: 1280, height: 1000 },
    reducedMotion: "reduce"
  });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort()
  );
  let page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.error(error.message);
  });
  page.on("console", (message) => {
    if (message.type() === "error") console.error(message.text());
  });
  const recipient = "0x2222222222222222222222222222222222222222";
  async function visit(config = {}) {
    await page.close();
    page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on("pageerror", (error) => {
      errors.push(error.message);
      console.error(error.message);
    });
    page.on("console", (message) => {
      if (message.type() === "error") console.error(message.text());
    });
    await page.addInitScript((config) => Object.assign(window, config), config);
    await page.goto(origin + "/__transfer");
    await page
      .getByRole("heading", { name: "Yunipal #503", exact: true })
      .waitFor()
      .catch(async (error) => {
        console.error(await page.locator("body").innerText());
        throw error;
      });
  }
  async function review() {
    await page
      .getByRole("button", { name: "Transfer NFT", exact: true })
      .click();
    await page.getByLabel("Recipient wallet address").fill(recipient);
    await page
      .getByRole("button", { name: "Review transfer", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Confirm transfer", exact: true })
      .waitFor();
  }
  await visit();
  await page.getByRole("button", { name: "Transfer NFT", exact: true }).click();
  assert.equal(
    await page.evaluate(
      () => document.activeElement?.closest("dialog") !== null
    ),
    true
  );
  for (const input of [
    "alice.eth",
    "0x0000000000000000000000000000000000000000",
    "0x1111111111111111111111111111111111111111"
  ]) {
    await page.getByLabel("Recipient wallet address").fill(input);
    await page
      .getByRole("button", { name: "Review transfer", exact: true })
      .click();
    await page.getByRole("alert").waitFor();
    assert.equal(await page.evaluate(() => window.__writes || 0), 0);
  }
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("dialog").count(), 0);
  assert.equal(
    await page
      .getByRole("button", { name: "Transfer NFT", exact: true })
      .evaluate((el) => el === document.activeElement),
    true
  );
  await review();
  await page
    .getByText("This original’s unused daily mints", { exact: false })
    .waitFor();
  if (values.screenshots) {
    await mkdir(values.screenshots, { recursive: true });
    await page.screenshot({
      path: join(values.screenshots, "transfer-review.png")
    });
  }
  await page
    .getByRole("button", { name: "Confirm transfer", exact: true })
    .click();
  await page.getByText("Transfer confirmed", { exact: true }).waitFor();
  assert.deepEqual(
    await page.evaluate(() => ({
      fn: window.__sent.functionName,
      args: window.__sent.args.map(String),
      chain: window.__sent.chain.id
    })),
    {
      fn: "safeTransferFrom",
      args: ["0x1111111111111111111111111111111111111111", recipient, "503"],
      chain: 8453
    }
  );
  await page
    .getByRole("button", { name: "Open daily cards", exact: true })
    .waitFor({ state: "detached" });
  assert((await page.evaluate(() => window.__collectionReads)) >= 2);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  const newOwner = page.locator(`a[title="${recipient}"]`);
  await newOwner.waitFor();
  assert.equal(
    await newOwner.getAttribute("href"),
    `/collector/${recipient}?edition=tcg`
  );
  if (values.screenshots)
    await page.screenshot({
      path: join(values.screenshots, "detail-desktop.png"),
      fullPage: true
    });

  // Explicit defaults make each wallet/RPC scenario independent.
  const defaults = {
    __address: undefined,
    __chain: 8453,
    __owner: undefined,
    __timeout: false,
    __reject: false,
    __unsafe: false,
    __replace: false,
    __cancel: false,
    __revert: false,
    __hold: false,
    __changeDuringSimulation: false,
    __rpcError: false,
    __burned: false,
    __offspring: false,
    __switchReject: false
  };
  async function fresh(config = {}) {
    await visit({ ...defaults, ...config });
  }
  await fresh({ __chain: 1 });
  await page.getByRole("button", { name: "Transfer NFT", exact: true }).click();
  await page
    .getByRole("button", { name: "Switch to Base", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Review transfer", exact: true })
    .waitFor();
  await page.keyboard.press("Escape");

  await fresh({ __reject: true });
  await review();
  await page
    .getByRole("button", { name: "Confirm transfer", exact: true })
    .click();
  await page.getByRole("alert").filter({ hasText: "User rejected" }).waitFor();
  assert.equal(
    await page.getByText("Transfer confirmed", { exact: true }).count(),
    0
  );
  assert.equal(
    await page
      .getByRole("link", { name: "View transaction", exact: false })
      .count(),
    0
  );

  await fresh({ __unsafe: true });
  await page.getByRole("button", { name: "Transfer NFT", exact: true }).click();
  await page.getByLabel("Recipient wallet address").fill(recipient);
  await page
    .getByRole("button", { name: "Review transfer", exact: true })
    .click();
  await page.getByRole("alert").filter({ hasText: "cannot receive" }).waitFor();
  assert.equal(await page.evaluate(() => window.__writes || 0), 0);

  await fresh();
  await review();
  await page.evaluate((recipient) => {
    window.__address = recipient;
    window.__render();
  }, recipient);
  await page.getByRole("alert").filter({ hasText: "wallet changed" }).waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Confirm transfer", exact: true })
      .isDisabled(),
    true
  );

  await fresh();
  await review();
  await page.evaluate(() => {
    window.__changeDuringSimulation = true;
  });
  await page
    .getByRole("button", { name: "Confirm transfer", exact: true })
    .click();
  await page.getByRole("alert").first().waitFor();
  assert.equal(await page.evaluate(() => window.__writes || 0), 0);

  await fresh();
  await review();
  await page.evaluate((recipient) => {
    window.__owner = recipient;
  }, recipient);
  await page
    .getByRole("button", { name: "Confirm transfer", exact: true })
    .click();
  await page.getByRole("alert").filter({ hasText: "no longer owns" }).waitFor();
  assert.equal(await page.evaluate(() => window.__writes || 0), 0);

  await fresh({ __timeout: true });
  await review();
  await page
    .getByRole("button", { name: "Confirm transfer", exact: true })
    .click();
  await page.getByRole("alert").filter({ hasText: "timed out" }).waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Confirm transfer", exact: true })
      .count(),
    0
  );
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page
    .getByRole("button", { name: "Transfer status", exact: true })
    .click();
  await page.evaluate(() => {
    window.__timeout = false;
    window.__replace = true;
  });
  await page
    .getByRole("button", { name: "Check transaction status", exact: true })
    .click();
  await page.getByText("Transfer confirmed", { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.__writes), 1);
  assert(
    (
      await page
        .getByRole("link", { name: "View transaction", exact: false })
        .getAttribute("href")
    ).endsWith("b".repeat(64))
  );

  for (const config of [
    { __revert: true },
    { __replace: true, __cancel: true }
  ]) {
    await fresh(config);
    await review();
    await page
      .getByRole("button", { name: "Confirm transfer", exact: true })
      .click();
    await page.getByRole("alert").waitFor();
    assert.equal(
      await page.getByText("Transfer confirmed", { exact: true }).count(),
      0
    );
    await page
      .getByRole("button", { name: "Review transfer", exact: true })
      .waitFor();
  }
  await fresh({ __hold: true });
  await review();
  await page
    .getByRole("button", { name: "Confirm transfer", exact: true })
    .click();
  await page
    .getByText("Waiting for confirmation on Base…", { exact: true })
    .waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("dialog").count(), 1);
  await page.evaluate(() => window.__release());
  await page.getByText("Transfer confirmed", { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.__writes), 1);

  await fresh({ __address: null });
  assert.equal(
    await page
      .getByRole("button", { name: "Transfer NFT", exact: true })
      .count(),
    0
  );
  await fresh({ __address: recipient });
  assert.equal(
    await page
      .getByRole("button", { name: "Transfer NFT", exact: true })
      .count(),
    0
  );
  await fresh({ __burned: true });
  assert.equal(
    await page
      .getByRole("button", { name: "Transfer NFT", exact: true })
      .count(),
    0
  );
  await fresh({ __rpcError: true });
  await page
    .getByText("Live ownership is unavailable.", { exact: false })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Transfer NFT", exact: true })
      .count(),
    0
  );

  await fresh({ __offspring: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Transfer NFT", exact: true })
    .waitFor();
  if (values.screenshots)
    await page.screenshot({
      path: join(values.screenshots, "detail-mobile.png"),
      fullPage: true
    });
  await review();
  assert.equal(
    await page
      .getByText("This original’s unused daily mints", { exact: false })
      .count(),
    0
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    ),
    true
  );
  assert.equal(
    await page
      .getByRole("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
    true
  );
  if (values.screenshots)
    await page.screenshot({
      path: join(values.screenshots, "transfer-mobile.png"),
      fullPage: true
    });
  assert.deepEqual(errors, []);
  console.log(
    "NFT transfer UI passed: validation, exact call, ownership refresh, network switch, rejection, wallet races, unsafe recipient, timeout recovery, replacement, cancellation, revert, pending lock, owner gating, focus, mobile."
  );
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
