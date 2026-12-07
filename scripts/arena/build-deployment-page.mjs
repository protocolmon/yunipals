import { readFile, writeFile, copyFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const root = new URL("../../", import.meta.url);
const require = createRequire(
  new URL("apps/yunipals-market-api/package.json", root)
);
const { build } = require("esbuild");
const directory = resolve(process.argv[2]);
const raw = await readFile(directory + "/deployment.json");
const hash = createHash("sha256").update(raw).digest("hex");
await build({
  entryPoints: [
    new URL("apps/yunipals-home-web/scripts/arena/deployment-page.ts", root)
      .pathname
  ],
  outfile: directory + "/launch.js",
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2022",
  define: { PACKAGE_SHA256: JSON.stringify(hash) }
});
await copyFile(process.argv[3], directory + "/cover.webp");
await writeFile(
  directory + "/index.html",
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Deploy Yunipals Comic Arena</title><style>
*{box-sizing:border-box}body{margin:0;background:#f7f4ff;color:#27203f;font:16px/1.6 system-ui,sans-serif}main{max-width:980px;margin:auto;padding:28px 20px 60px}header{display:grid;grid-template-columns:220px 1fr;gap:32px;align-items:center}img{width:100%;height:auto;border-radius:20px}h1{font-size:clamp(2rem,4vw,3rem);line-height:1.15}section{margin-top:24px;padding:24px;border:1px solid #e1d8f6;border-radius:20px;background:white}button,input,select{font:inherit;padding:12px 18px;border:1px solid #d5c9ef;border-radius:24px;max-width:100%}button{background:#713ac2;color:white;font-weight:650;cursor:pointer}button:disabled{opacity:.5;cursor:default}input{width:100%;margin:12px 0}select{background:white}button:focus-visible,input:focus-visible,select:focus-visible,a:focus-visible{outline:3px solid #ad79f6;outline-offset:3px}code,pre{overflow-wrap:anywhere;white-space:pre-wrap;word-break:break-word}p{overflow-wrap:anywhere}#error{color:#9e2544}a{color:#6630b1}.small{font-size:13px;color:#625b72}.actions{display:flex;flex-wrap:wrap;gap:12px}@media(max-width:600px){header{grid-template-columns:1fr}header img{max-width:180px;margin:auto}section{padding:18px}}
</style><main><header><div><img src="./cover.webp" width="512" height="768" alt="Example Yunipals comic cover"><p class="small">Artwork preview · not a minted NFT</p></div><div><p>YUNIPALS ARENA</p><h1>Give every battle its own comic</h1><p>Deploy the new arena and its separate comic NFT collection in <strong>one Base transaction</strong>.</p><p>Four entrants · 2 USDC each<br>Champion 6 USDC · Island 1 USDC · AI 1 USDC</p><p>Entries start paused. This step prepares the contracts for the new arena services.</p></div></header><section><h2>Deploy with your arena wallet</h2><p>Required admin: <code id="admin">Loading reviewed package…</code></p><div class="actions"><select id="wallet" aria-label="Wallet"></select><button id="connect" disabled>Connect wallet</button></div><p id="connected"></p><p id="status" role="status" aria-live="polite">Checking the prepared deployment and indexer…</p><p id="error" role="alert"></p><button id="send" disabled>Deploy arena + comic collection</button><p class="small">Your wallet requests the only deployment signature. The page reads server observations and confirms completion after canonical indexing.</p></section><section><details><summary>Recover a submitted deployment</summary><p>Already signed, reloaded, or interrupted? Paste the hash from your wallet. Checking never sends another transaction.</p><label for="hash">Deployment transaction hash</label><input id="hash" placeholder="0x…" autocomplete="off" spellcheck="false"><button id="recover">Check saved transaction</button></details></section><section><details><summary>Review the prepared package</summary><pre id="addresses"></pre><p>The constructor creates both contracts, preserves the existing arena service roles and installs the comic rules hash. The NFT is ungraded and awarded to the champion's entering wallet. Anyone can read its four pages.</p><p><a href="./deployment.json" download>Unsigned deployment</a> · <a href="./solc-standard-input.json" download>Exact Solidity source</a> · <a href="./rehearsal.json" download>Fork rehearsal</a></p><p class="small">Package SHA-256: <code>${hash}</code></p></details></section></main><script type="module" src="./launch.js"></script></html>`
);
console.log(JSON.stringify({ packageHash: hash, directory }));
