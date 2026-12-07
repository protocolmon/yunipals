import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";

test("Arena and Comics application state has no browser RPC read path", async () => {
  const source = new URL("../", import.meta.url);
  async function files(directory: URL): Promise<URL[]> {
    const entries = await readdir(directory, { withFileTypes: true });
    return (
      await Promise.all(
        entries.map((entry) => {
          const path = new URL(
            entry.name + (entry.isDirectory() ? "/" : ""),
            directory
          );
          return entry.isDirectory() ? files(path) : [path];
        })
      )
    ).flat();
  }
  const arena = await files(new URL("pages/arena/", source));
  const modules = [
    "arenaDeployment.tsx",
    "arenaLive.ts",
    "arenaMedia.ts",
    "arenaPayment.ts",
    "arenaTransactions.ts",
    "arenaCalls.ts"
  ].map((name) => new URL(`lib/${name}`, source));
  modules.push(new URL("components/ComicReader.tsx", source));
  for (const file of [...arena, ...modules]) {
    if (!/\.tsx?$/.test(file.pathname) || file.pathname.includes(".test."))
      continue;
    const code = await readFile(file, "utf8");
    assert.doesNotMatch(
      code,
      /\b(?:usePublicClient|useReadContract|useReadContracts|useBalance|useWaitForTransactionReceipt|createPublicClient|readContract|multicall|getBalance|getBlock|getLogs|getTransactionReceipt|waitForTransactionReceipt|waitForCallsStatus|estimateFeesPerGas)\s*\(/,
      file.pathname
    );
    assert.doesNotMatch(
      code,
      /\b(?:eth_call|eth_getBalance|eth_getTransactionReceipt|eth_blockNumber)\b/,
      file.pathname
    );
  }
});

test("retired arena routes are absent", async () => {
  const app = await readFile(new URL("../App.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(
    app,
    /path=["'](?:\/arena\/(?:anime|video|history|setup)|\/anime-arena)/
  );
});
