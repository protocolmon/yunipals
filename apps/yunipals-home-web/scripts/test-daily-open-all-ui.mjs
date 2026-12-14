// Real daily-card controls and reveal components; only wallet/RPC/API boundaries
// are fixtures. No signatures, transactions or external requests are made.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { createServer, transformWithEsbuild } from "vite";

const { values } = parseArgs({
  options: {
    playwright: {
      type: "string"
    },
    chromium: {
      type: "string"
    }
  }
});
const root = fileURLToPath(new URL("..", import.meta.url));
const modules = {
  "virtual:daily-fixture.ts": `
import {BaseError,ContractFunctionRevertedError,encodeErrorResult,decodeFunctionData,encodeEventTopics,encodeAbiParameters,encodeFunctionData,parseAbiParameters} from 'viem';
import {boosterPacksAbi,yunipalMonstersAbi} from '@protopals/yunipals-market-core/boosterAbi';
import {dailyClaimManyAbi} from '/src/lib/boosterDailyClaims';
export const owner='0x1111111111111111111111111111111111111111';
const engine='0x2222222222222222222222222222222222222222';
const monsters='0x3333333333333333333333333333333333333333';
const registry='0x4444444444444444444444444444444444444444';
export const hash='0x'+'a'.repeat(64);
const blockHash='0x'+'b'.repeat(64),zero='0x'+'0'.repeat(64);
export const boosterQueryKey=['daily-reveal-fixture'];
export const boosterAssetUrl=uri=>new URL(uri,window.location.origin).href;
export const boosterAddresses=()=>({engine,monsters,registry});
export const readBoosterTransactions=()=>[];
export const saveBoosterTransaction=()=>{};
export const readBoosterTransactionReceipt=read=>read();
export const original=()=>({id:'8453:'+monsters+':7',tokenId:'7',collection:monsters,engine,owner,
 revealedAt:String(1792740601-2*86400),dailyCommitted:window.__spent?'2':'0',minted:'1',remaining:'263',
 pendingRequest:window.__pending?'8453:'+engine+':9':null,burned:false,
 pack:{packTypeId:'2',intervalSeconds:'86400',mintsPerInterval:1,totalVariants:264,maxBatch:7}});
export const fetchBoosterOwner=async(_,__,cursor)=>({items:cursor?Array.from({length:window.__count?window.__count-1:window.__many?20:1},(_,i)=>({...original(),id:'second'+i,tokenId:String(8+i)})):[original()],nextCursor:cursor?null:'page2'});
const receipt=(txHash, ids)=>({status:'success',transactionHash:txHash,blockHash,blockNumber:1n,logs:ids.map((id,index)=>({
 address:engine,transactionHash:txHash,blockHash,blockNumber:1n,logIndex:index,removed:false,
 topics:encodeEventTopics({abi:boosterPacksAbi,eventName:'RequestCreated',args:{requestId:BigInt(id)+2n,originalId:BigInt(id),packTypeId:2n}}),
 data:encodeAbiParameters(parseAbiParameters('address,uint32,bool,uint256,bytes32,uint32'),[owner,2,false,0n,zero,900000])
}))});
const vrfPrice=gasPrice=>100n*gasPrice;
const settle=(ids,gasPrice,bundled=false)=>{
 if(window.__balance!==undefined){
  const spent=BigInt(ids.length)*vrfPrice(gasPrice)+21000n*gasPrice*BigInt(bundled?1:ids.length);
  window.__balance=String(BigInt(window.__balance)-spent);
 }
};
const idFrom=data=>decodeFunctionData({abi:boosterPacksAbi,data}).args[0].toString();
export const wallet={
 async getChainId(){return 8453;},async getAddresses(){return [owner];},
 async getCapabilities({chainId,account}){
  if(account!==owner)throw Error('Missing account');
  window.__lookups=[...(window.__lookups||[]),chainId??'all'];
  if(chainId===undefined)return window.__allChains??{};
  if(window.__lookupError)throw Error('Chain filter unavailable');
  if(window.__noStatus)return {};
  if(window.__holdStatus)return new Promise(()=>{});
  return {atomic:{status:window.__capability||'supported'}};
 },
 async sendCalls({calls,forceAtomic}){
  window.__batchCalls=calls;window.__atomic=forceAtomic;
  const attempt=window.__batchAttempts=(window.__batchAttempts||0)+1;
  window.__bundleGroups=[...(window.__bundleGroups||[]),calls.map(call=>idFrom(call.data))];
  if(calls.length>10||window.__bundleTooLarge)throw new BaseError('Wallet request failed',{cause:Object.assign(Error('Batch size cannot exceed 10. got: '+calls.length),{code:5740})});
  if(window.__rejectBatch||attempt===window.__rejectBatchAt)throw Error('User rejected');
  const id=attempt===1?'daily-batch':'daily-batch-'+attempt,txHash='0x'+(BigInt(hash)+BigInt(attempt-1)).toString(16);
  const ids=calls.map(call=>idFrom(call.data));
  localStorage.setItem('fixture:batch:'+id,JSON.stringify({hash:txHash,ids,failed:calls.some(call=>BigInt(call.value)<vrfPrice(BigInt(window.__walletGasPrice||9)))}));
  localStorage.setItem('fixture:receipt:'+txHash,JSON.stringify(ids));
  return {id};
 },
 async waitForCallsStatus({id,pollingInterval}){
  if(pollingInterval!==1000)throw Error('Slow bundle polling');
  if(window.__timeout||id==='daily-batch-'+window.__timeoutBatchAt)throw Error('Timed out');
  if(window.__holdBundle)await new Promise(resolve=>{window.__releaseBundle=()=>{window.__holdBundle=false;resolve();};});
  const saved=JSON.parse(localStorage.getItem('fixture:batch:'+id));
  if(saved?.failed)return {status:'failure',receipts:[{transactionHash:saved.hash}]};
  if(!saved.settled){settle(saved.ids,BigInt(window.__walletGasPrice||9));saved.settled=true;localStorage.setItem('fixture:batch:'+id,JSON.stringify(saved));}
  window.__claimed=[...(window.__claimed||[]),...(saved?.ids||[])];
  return {status:'success',receipts:[{transactionHash:saved?.hash||hash}]};
 },
 async sendTransaction({data,gas,maxFeePerGas,maxPriorityFeePerGas}){if(gas!==undefined)throw Error("Wallet must estimate final gas");if(maxFeePerGas!==1n||maxPriorityFeePerGas!==1n)throw Error("Reviewed fee caps changed");window.__sends=(window.__sends||0)+1;if(window.__sends===window.__rejectAt)throw Error('User rejected');const decoded=decodeFunctionData({abi:[...boosterPacksAbi,...dailyClaimManyAbi],data});window.__receiptIds=decoded.functionName==='claimMany'?decoded.args[0].map(String):[String(decoded.args[0])];window.__sentGroups=[...(window.__sentGroups||[]),window.__receiptIds];window.__lastData=data;
  const txHash='0x'+(BigInt(hash)+BigInt(window.__sends-1)).toString(16);
  localStorage.setItem('fixture:receipt:'+txHash,JSON.stringify(window.__receiptIds));
  return txHash;}

};
export const fetchBoosterClaimPolicy=async()=>false;
export const fetchBoosterOriginal=async()=>({item:original()});
export const fetchBoosterMonster=async(_,id)=>({item:{metadataUri:'fixture:'+id}});
export const fetchMonsterArtwork=async uri=>({name:'Yunipal #'+uri.split(':')[1],image:'/card.svg',attributes:{type:'Yunidragon',glitter:'No'},status:'ready',holo:null});
export const fetchBoosterRequestMonsters=async()=>({items:window.__indexed?['17','41'].map(tokenId=>({
 id:'8453:'+monsters+':'+tokenId,tokenId,collection:monsters,originalKey:'8453:'+monsters+':7',
 mintedTo:owner,owner,mintBlock:"1",burned:false,requestKey:'8453:'+engine+':9',typeKey:'8453:'+registry+':2',isOriginal:false,metadataUri:'fixture:'+tokenId
})):[]});
export const fetchBoosterTransaction=async()=>null;
export const fetchIndexedBoosterRequest=async(_engine,id)=>({chainId:8453,engine,collection:monsters,enabled:true,indexedBlock:'1',item:{
 id:'8453:'+engine+':'+id,engine,requestId:id,originalKey:'8453:'+monsters+':'+String(BigInt(id)-2n),payer:owner,paid:'0',ruleHash:zero,quantity:2,opening:false,status:window.__revealed?'completed':'pending',transactionHash:hash
}});
export const client={
 async multicall({contracts}){
  return contracts.map(({address,abi,functionName,args})=>{
   if(address!==monsters||functionName!=='assertClaimAvailable'||args[1]!==owner)throw Error('Incorrect reservation check');
   const id=String(args[0]);
   if(window.__unknown===id)return {status:'failure',error:Error('Unknown revert')};
   if(!window.__reserved?.includes(id))return {status:'success'};
   const data=encodeErrorResult({abi:yunipalMonstersAbi,errorName:'OriginalReserved'});
   return {status:'failure',error:new BaseError('Reverted',{cause:new ContractFunctionRevertedError({abi,functionName,data})})};
  });
 },
 async estimateFeesPerGas(){return {maxFeePerGas:1n,maxPriorityFeePerGas:1n};},
 async getFeeHistory(){
  if(window.__historyUnavailable)throw Error('Fee history unavailable');
  return {baseFeePerGas:[1n,1n,1n,1n],reward:[[7n],[8n],[10000n]]};
 },
 async estimateGas(){return 21000n;},async getBalance(){window.__balanceReads=(window.__balanceReads||0)+1;return BigInt(window.__balance??10n**18n);},
 async call({data,value,maxFeePerGas,maxPriorityFeePerGas}){
  const decoded=decodeFunctionData({abi:[...boosterPacksAbi,...dailyClaimManyAbi],data});
  if(decoded.functionName==='claim'){
   if(window.__reserved?.includes(String(decoded.args[0]))||window.__unknown===String(decoded.args[0]))throw Error('Execution reverted for an unknown reason.');
   if(value!==decoded.args[2])throw Error('Reviewed budget differs from sent ETH');
   if(value<vrfPrice(maxPriorityFeePerGas))throw Error('VRF price exceeds budget');
  }
  window.__simulatedGasPrice=String(maxPriorityFeePerGas);return {};
 },
 async waitForTransactionReceipt({hash:txHash,pollingInterval}){
  if(pollingInterval!==1000)throw Error('Slow receipt polling');
  if(window.__holdReceipt)await new Promise(resolve=>{window.__releaseReceipt=()=>{window.__holdReceipt=false;resolve();};});
  const ids=JSON.parse(localStorage.getItem('fixture:receipt:'+txHash))||window.__receiptIds||['7'];
  settle(ids,1n,Boolean(window.__native));
  window.__claimed=[...(window.__claimed||[]),...ids];
  return receipt(txHash,ids);
 },
 async getBlock(){return {timestamp:1792740601n};},
 async readContract({functionName,args}){
  if(functionName==='MAX_CLAIM_ORIGINALS'){if(window.__native)return 20;throw Error('Unsupported');}
  if(functionName==='getPack'){
   window.__packReads=(window.__packReads||0)+1;
   return {active:true,rules:{engine,maxBatch:7}};
  }
  if(functionName==='claimable'){
   if(window.__holdAt===Number(args[0]))await new Promise(resolve=>{window.__releaseRead=resolve;});
   return window.__claimed?.includes(String(args[0]))?0:window.__singleCredit?1:2;
  }
  if(functionName==='quote'){
   window.__quoteReads=(window.__quoteReads||0)+1;
   return [vrfPrice(args[2])];
  }
  throw Error('Unexpected RPC '+functionName);
 },
 async getTransaction(){return {hash,to:window.__native?engine:owner,input:window.__lastData||encodeFunctionData({abi:boosterPacksAbi,functionName:'claim',args:[7n,2,0n,9999999999n]})};},
 async getTransactionReceipt({hash:txHash}){window.__receiptReads=(window.__receiptReads||0)+1;return receipt(txHash,JSON.parse(localStorage.getItem('fixture:receipt:'+txHash))||window.__receiptIds||['7','8']);}

};`,
  "virtual:daily-wagmi.ts": `
import {useSyncExternalStore} from 'react';
import {owner,client,wallet} from 'virtual:daily-fixture.ts';
let address=owner;const listeners=new Set();
window.__wallet=value=>{address=value;listeners.forEach(fn=>fn());};
export function useAccount(){return {address:useSyncExternalStore(fn=>{listeners.add(fn);return()=>listeners.delete(fn);},()=>address),chainId:8453,isConnected:!!address};}
export const usePublicClient=()=>client;
export const useWalletClient=()=>({data:wallet});
export const useSwitchChain=()=>({switchChain:()=>{}});`,
  "virtual:daily-action.tsx": `
import {hash} from 'virtual:daily-fixture.ts';
export const boosterButtonClass="fixture-button";
export function BoosterActionButton({children,ariaLabel,onSubmitted}){
 return <button aria-label={ariaLabel} onClick={()=>{window.__submitted=onSubmitted;onSubmitted(hash);}}>{children}</button>;
}`,
  "virtual:daily-fee.ts": `export const estimateL1Fee=async()=>1n;`,
  "virtual:daily-wallet.ts": `export const useConnectModal=()=>({openConnectModal:()=>{}});`,
  "virtual:daily-entry.tsx": `
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {QueryClient,QueryClientProvider,useQuery} from '@tanstack/react-query';
import {BoosterOpeningProvider} from '/src/providers/BoosterOpeningProvider';
import {CollectionDailyPulls} from '/src/components/CollectionDailyPulls';
import {boosterQueryKey} from 'virtual:daily-fixture.ts';
import '/src/globals.css';
const queries=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
window.__refresh=()=>queries.invalidateQueries();
window.__refreshOriginals=()=>queries.invalidateQueries({queryKey:[...boosterQueryKey,'originals']});
function Collection(){
 const cards=useQuery({queryKey:[...boosterQueryKey,'normal-collection','all'],queryFn:async()=>{
  if(window.__holdCollectionRefresh&&window.__sends){
   window.__blockedRefreshes=(window.__blockedRefreshes||0)+1;
   await new Promise(resolve=>{window.__releaseRefresh=resolve;});
  }
  return window.__indexed?'17,41':'none';
 },staleTime:Infinity});
 return <output aria-label="Collection cards">{cards.data}</output>;
}
function App(){
 const [shown,setShown]=useState(true);
 window.__hide=()=>setShown(false);
 return <><Collection/>{shown&&<CollectionDailyPulls/>}</>;
}
createRoot(document.getElementById('root')).render(<React.StrictMode><MemoryRouter><QueryClientProvider client={queries}><BoosterOpeningProvider><App/></BoosterOpeningProvider></QueryClientProvider></MemoryRouter></React.StrictMode>);
`
};
const cacheDir = await mkdtemp(join(tmpdir(), "daily-reveal-vite-"));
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
      name: "daily-reveal-regression",
      enforce: "pre",
      resolveId(id) {
        if (Object.hasOwn(modules, id)) return "\0" + id;
        if (id === "viem/op-stack") return "\0virtual:daily-fee.ts";
        if (id === "wagmi") return "\0virtual:daily-wagmi.ts";
        if (id === "@rainbow-me/rainbowkit") return "\0virtual:daily-wallet.ts";
        if (id === "@/lib/boosters" || id === `${root}/src/lib/boosters`)
          return "\0virtual:daily-fixture.ts";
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
          if (req.url === "/card.svg") {
            res.setHeader("Content-Type", "image/svg+xml");
            return res.end(
              '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><rect width="400" height="600" fill="#c4b5fd"/></svg>'
            );
          }
          if (req.url !== "/__daily-reveal") return next();
          res.setHeader("Content-Type", "text/html");
          res.end(
            await vite.transformIndexHtml(
              req.url,
              '<html><body><div id="root"></div><script type="module" src="/@id/__x00__virtual:daily-entry.tsx"></script></body></html>'
            )
          );
        });
      }
    }
  ]
});
let browser;
let page;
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
    viewport: { width: 1100, height: 900 },
    reducedMotion: "reduce"
  });
  const external = [],
    errors = [];
  await context.route("**/*", (route) => {
    if (
      route
        .request()
        .url()
        .startsWith(origin + "/")
    )
      return route.continue();
    external.push(route.request().url());
    return route.abort();
  });
  page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.error(error.message);
  });
  const visit = async (config = {}) => {
    await page.goto(origin + "/__daily-reveal");
    await page.evaluate((config) => {
      localStorage.clear();
      Object.assign(window, config);
    }, config);
    await page.reload();
    await page.evaluate((config) => Object.assign(window, config), config);
    await page
      .getByRole("button", { name: "2+ daily credits. Open daily cards." })
      .click();
    await page
      .getByRole("button", { name: "Open next round", exact: true })
      .click();
  };
  await visit();
  await page.getByText("4 available cards", { exact: true }).waitFor();
  await page.getByText("One bundled transaction", { exact: true }).waitFor();
  const contributors = page.getByRole("list", {
    name: "Yunipals contributing available cards"
  });
  assert.equal(await contributors.getByRole("listitem").count(), 2);
  assert.equal(
    await contributors.getByText("2 available cards", { exact: true }).count(),
    2
  );
  const firstPreview = contributors.getByRole("button", {
    name: "View Yunipal #7 larger"
  });
  await firstPreview.click();
  await page.getByRole("dialog", { name: "Yunipal #7", exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await page
    .getByRole("dialog", { name: "Open your next round", exact: true })
    .waitFor();
  assert.equal(
    await firstPreview.evaluate(
      (element) => element === document.activeElement
    ),
    true
  );
  assert.equal(await page.evaluate(() => window.__sends || 0), 0);
  assert.equal(await page.evaluate(() => window.__batchCalls?.length || 0), 0);
  console.log(
    "PASS: every contributor has its saved count and enlarges without submitting; Escape restores review and focus"
  );
  await page.screenshot({
    path: join(tmpdir(), "yunipals-daily-open-all-desktop.png")
  });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth
    ),
    false
  );
  await page.screenshot({
    path: join(tmpdir(), "yunipals-daily-open-all-mobile.png")
  });
  await page.setViewportSize({ width: 1100, height: 900 });
  await page
    .getByRole("button", { name: "Open 4 cards in one bundle" })
    .click();
  await page.getByRole("button", { name: "View daily opening 1" }).waitFor();
  assert.equal(await page.evaluate(() => window.__batchCalls.length), 2);
  assert.equal(await page.evaluate(() => window.__atomic), true);
  assert.equal(await page.evaluate(() => window.__simulatedGasPrice), "18");
  assert.deepEqual(
    await page.evaluate(() =>
      window.__batchCalls.map((call) => String(call.value))
    ),
    ["1981", "1981"]
  );
  assert.equal(await page.evaluate(() => window.__sends || 0), 0);
  await page.getByRole("button", { name: "View daily opening 1" }).click();
  await page.getByRole("dialog", { name: "Your pack", exact: true }).waitFor();
  console.log(
    "PASS: paginated originals combine in one atomic wallet call and resume their reveal"
  );

  await visit({ __count: 112, __singleCredit: true, __reserved: ["9", "11"] });
  await page.getByText("110 available cards", { exact: true }).waitFor();
  await page.getByText(/Originals #9, #11 are reserved/).waitFor();
  await page.getByText("11 wallet confirmations", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Open 110 cards", exact: true })
    .click();
  await page
    .getByText("Your daily cards are on their way. Open a reveal below.")
    .waitFor();
  assert.deepEqual(
    await page.evaluate(() => window.__bundleGroups.flat()),
    Array.from({ length: 112 }, (_, i) => String(i + 7)).filter(
      (id) => id !== "9" && id !== "11"
    )
  );
  console.log(
    "PASS reserved originals stay out of the review and all eleven wallet bundles"
  );

  await visit({ __reserved: ["7", "8"] });
  await page.getByText(/Originals #7, #8 are reserved/).waitFor();
  assert.equal(
    await page.evaluate(() => window.__batchAttempts || window.__sends || 0),
    0
  );
  await page.evaluate(() => {
    window.__reserved = ["7"];
  });
  await page.getByRole("button", { name: "Refresh remaining cards" }).click();
  await page.getByText(/Original #7 is reserved/).waitFor();
  assert.equal(await contributors.getByRole("listitem").count(), 1);
  await page
    .getByRole("button", { name: "Open 2 cards in one bundle" })
    .click();
  await page.getByRole("button", { name: "View daily opening 1" }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.__sentGroups), [["8"]]);
  console.log(
    "PASS all reserved explains the lock and refresh rechecks before sending a single opening"
  );

  await visit({ __unknown: "8" });
  await page.getByText(/Execution reverted for an unknown reason/).waitFor();
  assert.equal(await contributors.count(), 0);
  assert.equal(
    await page.evaluate(() => window.__batchAttempts || window.__sends || 0),
    0
  );
  console.log(
    "PASS unrecognized simulation failures still block the entire review"
  );

  await visit({
    __count: 112,
    __claimed: ["118"],
    __singleCredit: true,
    __holdAt: 11,
    __lookupError: true,
    __allChains: { 8453: { atomic: { status: "supported" } } }
  });
  await page.getByText(/4 of 112 checked/).waitFor();
  await page.waitForFunction(() => Boolean(window.__releaseRead));
  assert.equal(await page.evaluate(() => window.__batchAttempts || 0), 0);
  await page.evaluate(() => window.__releaseRead());
  await page.getByText("111 available cards", { exact: true }).waitFor();
  await page.getByText("12 wallet confirmations", { exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.__lookups), [8453, "all"]);
  assert.deepEqual(
    await page.evaluate(() => [window.__packReads, window.__quoteReads]),
    [1, 1]
  );
  await page
    .getByRole("button", { name: "Open 111 cards", exact: true })
    .click();
  await page
    .getByText("Your daily cards are on their way. Open a reveal below.")
    .waitFor();
  const recovered = await page.evaluate(() => window.__bundleGroups);
  assert.deepEqual(
    recovered.map((group) => group.length),
    [...Array(11).fill(10), 1]
  );
  assert.deepEqual(
    recovered.flat(),
    Array.from({ length: 111 }, (_, i) => String(i + 7))
  );
  console.log(
    "PASS: missing filtered wallet support recovers 111 eligible originals in order, shares pack and price reads, and shows preparation progress"
  );

  await visit({
    __noStatus: true,
    __allChains: { 1: { atomic: { status: "supported" } } }
  });
  await page.getByText(/couldn’t verify bundle support/).waitFor();
  await page.getByText("2 wallet confirmations", { exact: true }).waitFor();
  await page.evaluate(() => {
    window.__noStatus = false;
  });
  await page
    .getByRole("button", { name: "Check bundle support again" })
    .click();
  await page
    .getByRole("button", { name: "Open 4 cards in one bundle" })
    .waitFor();
  assert.equal(
    await page.evaluate(() => window.__batchAttempts || window.__sends || 0),
    0
  );
  assert.deepEqual(
    await page.evaluate(() => [window.__packReads, window.__quoteReads]),
    [2, 2]
  );
  console.log(
    "PASS: another chain cannot enable Base bundles and rechecking prepares a fresh review without spending"
  );

  await visit({
    __holdStatus: true,
    __allChains: { 8453: { atomic: { status: "ready" } } }
  });
  await page.getByText(/may first ask you to enable/).waitFor();
  assert.deepEqual(await page.evaluate(() => window.__lookups), [8453, "all"]);
  console.log("PASS: a stalled wallet lookup can recover Base setup support");

  await visit({ __capability: "ready" });
  await page.getByText(/may first ask you to enable/).waitFor();
  console.log("PASS: account setup is explained before submission");

  await visit({
    __capability: "unsupported",
    __allChains: { 8453: { atomic: { status: "supported" } } },
    __historyUnavailable: true,
    __rejectAt: 2
  });
  await page.getByText(/wallet reports that it can’t bundle/).waitFor();
  assert.deepEqual(await page.evaluate(() => window.__lookups), [8453]);
  await page.getByText("2 wallet confirmations", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Open 4 cards", exact: true }).click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Cancelled in your wallet" })
    .waitFor();
  assert.equal(await page.evaluate(() => window.__sends), 2);
  assert.equal(await page.evaluate(() => window.__batchCalls?.length || 0), 0);
  await page.getByRole("button", { name: "View daily opening 1" }).waitFor();
  console.log(
    "PASS: unsupported wallet uses explicit sequential confirmations and preserves partial success"
  );

  await visit({ __rejectBatch: true });
  await page
    .getByRole("button", { name: "Open 4 cards in one bundle" })
    .click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Cancelled in your wallet" })
    .waitFor();
  assert.equal(await page.evaluate(() => window.__sends || 0), 0);
  console.log("PASS: rejected bundle never falls back to more wallet popups");

  await visit({ __timeout: true });
  await page
    .getByRole("button", { name: "Open 4 cards in one bundle" })
    .click();
  await page
    .getByRole("button", { name: "Check opening status", exact: true })
    .last()
    .waitFor();
  const saved = await page.evaluate(() =>
    Object.values(localStorage).some((value) =>
      value.includes('"id":"daily-batch"')
    )
  );
  assert.equal(saved, true);
  await page.reload();
  await page
    .getByRole("button", { name: "2+ daily credits. Open daily cards." })
    .click();
  await page
    .getByRole("button", { name: "Check opening status", exact: true })
    .click();
  await page.getByRole("button", { name: "View daily opening 1" }).waitFor();
  assert.equal(await page.evaluate(() => window.__batchCalls?.length || 0), 0);
  console.log(
    "PASS: reload after timeout resumes the saved batch without resubmission"
  );
  await visit();
  await page
    .getByRole("button", { name: "Open 4 cards in one bundle" })
    .waitFor();
  await page.evaluate(() =>
    window.__wallet("0x5555555555555555555555555555555555555555")
  );
  await page.locator("dialog[open]").waitFor({ state: "hidden" });
  assert.equal(await page.evaluate(() => window.__batchCalls?.length || 0), 0);
  console.log(
    "PASS: switching wallets dismisses the old review without submission"
  );

  await visit({ __native: true, __historyUnavailable: true });
  await page.getByText(/No smart-account setup needed/).waitFor();
  await page
    .getByRole("button", { name: "Open 4 cards in one bundle" })
    .click();
  await page.getByRole("button", { name: "View daily opening 1" }).waitFor();
  assert.equal(await page.evaluate(() => window.__sends), 1);
  assert.deepEqual(await page.evaluate(() => window.__sentGroups), [
    ["7", "8"]
  ]);
  assert.equal(await page.evaluate(() => window.__batchCalls?.length || 0), 0);
  await page.getByRole("button", { name: "View daily opening 1" }).click();
  await page.getByRole("dialog", { name: "Your pack", exact: true }).waitFor();
  console.log(
    "PASS: native batching needs one ordinary transaction and replays its exact claims"
  );

  await visit({ __native: true, __many: true, __capability: "unsupported" });
  await page.getByText("42 available cards", { exact: true }).waitFor();
  assert.equal(await contributors.getByRole("listitem").count(), 21);
  await page.setViewportSize({ width: 390, height: 844 });
  await contributors
    .getByRole("button", { name: "View Yunipal #27 larger" })
    .click();
  await page
    .getByRole("dialog", { name: "Yunipal #27", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Close large card view" }).click();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth
    ),
    false
  );
  await page.setViewportSize({ width: 1100, height: 900 });
  console.log(
    "PASS: all 21 contributors remain accessible on mobile, including enlargement of the last card"
  );
  await page.getByText("2 wallet confirmations", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Open 42 cards", exact: true })
    .click();
  await page
    .getByText("Your daily cards are on their way. Open a reveal below.")
    .waitFor();
  assert.deepEqual(
    await page.evaluate(() => window.__sentGroups.map((group) => group.length)),
    [20, 1]
  );
  console.log(
    "PASS: collections larger than twenty originals split into the minimum number of native transactions"
  );

  await visit({ __count: 99, __holdBundle: true });
  await page.getByText("198 available cards", { exact: true }).waitFor();
  await page.getByText("10 wallet confirmations", { exact: true }).waitFor();
  await page.getByText(/up to 10 Yunipals per bundle/).waitFor();
  await page
    .getByText(/This network estimate covers the individual openings/)
    .waitFor();
  await page
    .getByRole("button", { name: "Open 198 cards", exact: true })
    .click();
  await page.waitForFunction(() => Boolean(window.__releaseBundle));
  assert.equal(await page.evaluate(() => window.__batchAttempts), 1);
  await page.evaluate(() => window.__releaseBundle());
  await page
    .getByText("Your daily cards are on their way. Open a reveal below.")
    .waitFor();
  const groups = await page.evaluate(() => window.__bundleGroups);
  assert.deepEqual(
    groups.map((group) => group.length),
    [...Array(9).fill(10), 9]
  );
  assert.deepEqual(
    groups.flat(),
    Array.from({ length: 99 }, (_, index) => String(index + 7))
  );
  assert.equal(
    await page.getByRole("button", { name: /View daily opening/ }).count(),
    10
  );
  assert.equal(await page.evaluate(() => window.__sends || 0), 0);
  console.log(
    "PASS: 99 originals use ten bounded bundles, wait for confirmation, and retain every receipt"
  );

  await visit({ __count: 21, __rejectBatchAt: 2 });
  await page
    .getByRole("button", { name: "Open 42 cards", exact: true })
    .click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Cancelled in your wallet" })
    .waitFor();
  assert.equal(await page.evaluate(() => window.__batchAttempts), 2);
  assert.equal(await page.evaluate(() => window.__sends || 0), 0);
  await page.getByRole("button", { name: "View daily opening 1" }).waitFor();
  await page.getByRole("button", { name: "Refresh remaining cards" }).click();
  await page.getByText("22 available cards", { exact: true }).waitFor();
  assert.equal(await contributors.getByRole("listitem").count(), 11);
  console.log(
    "PASS: cancelling a later bundle preserves earlier receipts and rechecks only unclaimed originals"
  );

  await visit({ __count: 21, __timeoutBatchAt: 2 });
  await page
    .getByRole("button", { name: "Open 42 cards", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Check opening status", exact: true })
    .last()
    .waitFor();
  assert.equal(await page.evaluate(() => window.__batchAttempts), 2);
  assert.equal(
    await page.getByRole("button", { name: "Review one at a time" }).count(),
    0
  );
  await page.reload();
  await page
    .getByRole("button", { name: "2+ daily credits. Open daily cards." })
    .click();
  await page
    .getByRole("button", { name: "Check opening status", exact: true })
    .click();
  await page.getByRole("button", { name: "View daily opening 2" }).waitFor();
  assert.equal(await page.evaluate(() => window.__batchAttempts || 0), 0);
  console.log(
    "PASS: a later bundle timeout resumes after reload without another submission"
  );

  await visit({ __bundleTooLarge: true });
  await page
    .getByRole("button", { name: "Open 4 cards in one bundle" })
    .click();
  await page
    .getByRole("alert")
    .filter({ hasText: /too large \(5740\)/ })
    .waitFor();
  assert.equal(await page.evaluate(() => window.__sends || 0), 0);
  await page.getByRole("button", { name: "Review one at a time" }).click();
  await page.getByText("2 wallet confirmations", { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.__sends || 0), 0);
  await page.getByRole("button", { name: "Open 4 cards", exact: true }).click();
  await page
    .getByText("Your daily cards are on their way. Open a reveal below.")
    .waitFor();
  assert.equal(await page.evaluate(() => window.__batchAttempts), 1);
  assert.equal(await page.evaluate(() => window.__sends), 2);
  console.log(
    "PASS: a smaller-bundle size rejection explains recovery and requires explicit review and confirmation for individual transactions"
  );

  await visit();
  await page.getByRole("button", { name: "Review one at a time" }).click();
  await page.getByText("2 wallet confirmations", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Open 4 cards", exact: true }).click();
  await page
    .getByText("Your daily cards are on their way. Open a reveal below.")
    .waitFor();
  assert.equal(await page.evaluate(() => window.__batchAttempts || 0), 0);
  assert.equal(await page.evaluate(() => window.__sends), 2);
  console.log(
    "PASS: wallets that advertise atomic support can still choose individual confirmations before sending"
  );
  await visit({ __historyUnavailable: true });
  await page
    .getByRole("alert")
    .filter({ hasText: /Could not check wallet bundle fees/ })
    .waitFor();
  assert.equal(await page.evaluate(() => window.__batchAttempts || 0), 0);
  await page.getByRole("button", { name: "Review one at a time" }).click();
  await page.getByText("2 wallet confirmations", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Open 4 cards", exact: true }).click();
  await page
    .getByText("Your daily cards are on their way. Open a reveal below.")
    .waitFor();
  assert.equal(await page.evaluate(() => window.__sends), 2);
  console.log(
    "PASS: unavailable fee history blocks an unpriced bundle and permits a separately reviewed individual flow"
  );

  await visit({ __walletGasPrice: 100 });
  await page
    .getByRole("button", { name: "Open 4 cards in one bundle" })
    .click();
  await page
    .getByRole("alert")
    .filter({ hasText: /wallet bundle failed/ })
    .waitFor();
  assert.equal(await page.evaluate(() => window.__sends || 0), 0);
  assert.equal(await page.evaluate(() => window.__claimed?.length || 0), 0);
  await page.getByRole("button", { name: "Review one at a time" }).click();
  await page.getByRole("button", { name: "Open 4 cards", exact: true }).click();
  await page
    .getByText("Your daily cards are on their way. Open a reveal below.")
    .waitFor();
  assert.equal(await page.evaluate(() => window.__batchAttempts), 1);
  assert.equal(await page.evaluate(() => window.__sends), 2);
  console.log(
    "PASS: wallet fees above the reserve fail visibly with no automatic resubmission; explicit individual recovery succeeds"
  );

  await visit({ __balance: "100000" });
  await page
    .getByRole("alert")
    .filter({ hasText: /next transaction needs an estimated/ })
    .waitFor();
  assert.equal(await page.evaluate(() => window.__batchAttempts || 0), 0);
  console.log("PASS: balance checks include the reviewed wallet fee reserve");
  await visit({ __count: 111, __balance: "30000000" });
  await page.getByText("222 available cards", { exact: true }).waitFor();
  await page.getByText("12 wallet confirmations", { exact: true }).waitFor();
  await page
    .getByText("Estimated ETH needed to start", { exact: true })
    .waitFor();
  await page
    .getByText(/You only need to fund the next transaction upfront/)
    .waitFor();
  await page
    .getByRole("button", { name: "Open 222 cards", exact: true })
    .click();
  await page
    .getByText("Your daily cards are on their way. Open a reveal below.")
    .waitFor();
  assert.deepEqual(
    await page.evaluate(() =>
      window.__bundleGroups.map((group) => group.length)
    ),
    [...Array(11).fill(10), 1]
  );
  assert.equal(await page.evaluate(() => window.__claimed.length), 111);
  assert.equal(await page.evaluate(() => window.__balance), "8921100");
  assert.equal(await page.evaluate(() => window.__balanceReads), 13);
  console.log(
    "PASS: 111 originals finish with enough ETH for actual costs and the next reserve, below the sum of all reserves"
  );

  await visit({ __count: 21, __balance: "6000000" });
  await page
    .getByRole("button", { name: "Open 42 cards", exact: true })
    .click();
  await page
    .getByRole("alert")
    .filter({ hasText: /next transaction needs an estimated/ })
    .waitFor();
  assert.equal(await page.evaluate(() => window.__batchAttempts), 1);
  assert.equal(await page.evaluate(() => window.__claimed.length), 10);
  await page.getByRole("button", { name: "View daily opening 1" }).waitFor();
  await page.evaluate(() => {
    window.__balance = "30000000";
  });
  await page.getByRole("button", { name: "Refresh remaining cards" }).click();
  await page.getByText("22 available cards", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Open 22 cards", exact: true })
    .click();
  await page
    .getByText("Your daily cards are on their way. Open a reveal below.")
    .waitFor();
  assert.equal(await page.evaluate(() => new Set(window.__claimed).size), 21);
  assert.equal(await page.evaluate(() => window.__claimed.length), 21);
  console.log(
    "PASS: a later unaffordable bundle stops before signing, preserves success, and resumes only unclaimed originals after top-up"
  );

  await visit({ __balance: "3000000" });
  await page
    .getByRole("button", { name: "Open 4 cards in one bundle" })
    .waitFor();
  await page.evaluate(() => {
    window.__balance = "0";
  });
  await page
    .getByRole("button", { name: "Open 4 cards in one bundle" })
    .click();
  await page
    .getByRole("alert")
    .filter({ hasText: /Your balance is 0 ETH/ })
    .waitFor();
  assert.equal(await page.evaluate(() => window.__batchAttempts || 0), 0);
  console.log(
    "PASS: spending ETH after review blocks submission with the current balance"
  );

  await visit({ __native: true, __many: true, __balance: "50000" });
  await page
    .getByRole("button", { name: "Open 42 cards", exact: true })
    .click();
  await page
    .getByText("Your daily cards are on their way. Open a reveal below.")
    .waitFor();
  assert.deepEqual(
    await page.evaluate(() => window.__sentGroups.map((group) => group.length)),
    [20, 1]
  );
  assert.equal(await page.evaluate(() => window.__balance), "5900");
  console.log(
    "PASS: native batches also reuse refunded reserves between transactions"
  );

  await visit({ __capability: "unsupported", __balance: "40000" });
  await page.getByRole("button", { name: "Open 4 cards", exact: true }).click();
  await page
    .getByRole("alert")
    .filter({ hasText: /next transaction needs an estimated/ })
    .waitFor();
  assert.equal(await page.evaluate(() => window.__sends), 1);
  await page.getByRole("button", { name: "View daily opening 1" }).waitFor();
  console.log(
    "PASS: individual openings can start below the all-opening maximum and stop safely when funds run low"
  );

  await visit({
    __capability: "unsupported",
    __holdCollectionRefresh: true,
    __holdReceipt: true
  });
  await page.getByRole("button", { name: "Open 4 cards", exact: true }).click();
  await page.waitForFunction(() => Boolean(window.__releaseReceipt));
  assert.equal(await page.evaluate(() => window.__sends), 1);
  await page.evaluate(() => window.__releaseReceipt());
  await page
    .getByText("Your daily cards are on their way. Open a reveal below.")
    .waitFor();
  assert.equal(await page.evaluate(() => window.__sends), 2);
  assert((await page.evaluate(() => window.__blockedRefreshes)) > 0);
  assert.equal(await page.evaluate(() => window.__receiptReads || 0), 0);
  await page.evaluate(() => {
    window.__holdCollectionRefresh = false;
    window.__releaseRefresh();
  });
  console.log(
    "PASS: individual openings wait for chain confirmation, then advance without waiting for a stalled collection refresh or rereading the receipt"
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
} catch (error) {
  console.error(await page?.locator("body").innerText());
  throw error;
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
