import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { createPublicClient, createWalletClient, http } from "viem";
import { base } from "viem/chains";
import {
  assertPackage,
  sha256,
  type ComicDeployPackage
} from "../src/arena/deploy/package";
import { verifyDeployment } from "../src/arena/deploy/observer";
const directory = process.argv[2]!;
const config = JSON.parse(
  await readFile(process.env.COMIC_DEPLOY_CONFIG!, "utf8")
);
const raw = await readFile(directory + "/deployment.json"),
  plan = JSON.parse(raw.toString()) as ComicDeployPackage;
assertPackage(plan);
const port = 55444,
  probe = createServer();
await new Promise<void>((resolve, reject) =>
  probe.once("error", reject).listen(port, "127.0.0.1", resolve)
);
await new Promise<void>((resolve) => probe.close(() => resolve()));
const fork = spawn(
  "anvil",
  [
    "--host",
    "127.0.0.1",
    "--port",
    String(port),
    "--chain-id",
    "8453",
    "--fork-url",
    config.rpcUrl,
    "--silent"
  ],
  { stdio: "ignore" }
);
let exited = false;
fork.on("exit", () => {
  exited = true;
});
const transport = http(`http://127.0.0.1:${port}`, {
  timeout: 60000,
  retryCount: 0
});
const client = createPublicClient({ chain: base, transport, cacheTime: 0 });
try {
  for (let i = 0; ; i++) {
    try {
      assert.equal(await client.getChainId(), 8453);
      break;
    } catch (e) {
      if (i > 120 || exited) throw e;
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  assert.match(
    String(await client.request({ method: "web3_clientVersion" })),
    /anvil/i
  );
  assert.equal(
    await client.getTransactionCount({ address: plan.transaction.from }),
    plan.transaction.nonce
  );
  const forkBlock = await client.getBlockNumber();
  await client.request({
    method: "anvil_impersonateAccount" as never,
    params: [plan.transaction.from] as never
  });
  await client.request({
    method: "anvil_setBalance" as never,
    params: [plan.transaction.from, "0xde0b6b3a7640000"] as never
  });
  const wallet = createWalletClient({
    chain: base,
    transport,
    account: plan.transaction.from
  });
  const tx = await wallet.sendTransaction({
    data: plan.transaction.data,
    gas: BigInt(plan.transaction.gas),
    value: 0n,
    nonce: plan.transaction.nonce
  });
  await client.waitForTransactionReceipt({ hash: tx, pollingInterval: 100 });
  const receipt = await verifyDeployment(client, plan, tx);
  const report = {
    packageSha256: sha256(raw),
    chainId: 8453,
    forkBlock: String(forkBlock),
    mainnetTransactionsSent: 0,
    forkOnlyWalletFunding: true,
    success: true,
    gasUsed: String(receipt.gasUsed),
    arena: plan.addresses.arena,
    comics: plan.addresses.comics,
    checks: [
      "exact creation payload and nonce",
      "arena and collection runtime bytes",
      "constructor roles and dependency addresses",
      "6/1/1 USDC pool split",
      "7-day entry and 24-hour strategy/resolution windows",
      "entries paused",
      "collection minter is the new arena"
    ]
  };
  await writeFile(
    directory + "/rehearsal.json",
    JSON.stringify(report, null, 2) + "\n"
  );
  console.log(JSON.stringify(report));
} finally {
  if (!exited) {
    fork.kill("SIGTERM");
    await once(fork, "exit");
  }
}
