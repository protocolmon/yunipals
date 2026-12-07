import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:net";
import {
  createPublicClient,
  createWalletClient,
  http,
  keccak256,
  toHex
} from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { base } from "viem/chains";
import {
  comicArenaAbi,
  arenaComicsAbi
} from "@protopals/yunipals-market-core/comicArenaAbi";
import { createArenaPonderFixture } from "../../yunipals-indexer/scripts/fixtures/arena-ponder-postgres.mjs";
import { NativeArenaSource } from "../src/arena/live/nativeSource.ts";

// Test-only chain and Postgres schemas. This never connects to a public RPC or
// loads an operator signer. The fixture runs real Ponder handlers and readers.
const database = process.env.PONDER_UNIFIED_TEST_DATABASE_URL;
assert.ok(database, "PONDER_UNIFIED_TEST_DATABASE_URL is required");
const db = new URL(database);
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(db.hostname));
assert.equal(db.pathname, "/yunipals_ponder_dependency_test");
const port = 55443;
const probe = createServer();
await new Promise((resolve, reject) =>
  probe.once("error", reject).listen(port, "127.0.0.1", resolve)
);
await new Promise((resolve) => probe.close(resolve));
const chain = spawn(
  "anvil",
  [
    "--host",
    "127.0.0.1",
    "--port",
    String(port),
    "--chain-id",
    "8453",
    "--silent"
  ],
  { stdio: "ignore" }
);
let exited = false;
chain.once("exit", () => {
  exited = true;
});
const rpc = `http://127.0.0.1:${port}`;
const transport = http(rpc, { retryCount: 0 });
const client = createPublicClient({ chain: base, transport, cacheTime: 0 });
const accounts = Array.from({ length: 7 }, (_, addressIndex) =>
  mnemonicToAccount(
    "test test test test test test test test test test test junk",
    { addressIndex }
  )
);
const wallets = accounts.map((account) =>
  createWalletClient({ chain: base, transport, account })
);
const root = new URL("../../../", import.meta.url);
let fixture;
let count = 0;
const hash = (value) => keccak256(toHex(value));
async function mined(tx) {
  const receipt = await client.waitForTransactionReceipt({
    hash: tx,
    pollingInterval: 20
  });
  assert.equal(receipt.status, "success");
  count++;
  return receipt;
}
async function artifact(file, name) {
  return JSON.parse(
    await readFile(
      new URL(`contracts/arena/out/${file}/${name}.json`, root),
      "utf8"
    )
  );
}
async function deploy(file, name, args = []) {
  const value = await artifact(file, name);
  for (const [path, info] of Object.entries(value.metadata.sources)) {
    if (path.startsWith("foundry-pp/")) continue; // Ephemeral Foundry test instrumentation.
    assert.ok(!path.startsWith("/") && !path.split("/").includes(".."));
    assert.equal(
      keccak256(await readFile(new URL(`contracts/arena/${path}`, root))),
      info.keccak256,
      `Stale contract artifact: ${path}`
    );
  }
  const receipt = await mined(
    await wallets[0].deployContract({
      abi: value.abi,
      bytecode: value.bytecode.object,
      args
    })
  );
  return {
    address: receipt.contractAddress,
    abi: value.abi,
    block: receipt.blockNumber
  };
}
const read = (target, functionName, args = []) =>
  client.readContract({
    address: target.address,
    abi: target.abi,
    functionName,
    args
  });
const write = async (
  target,
  functionName,
  args = [],
  account = 0,
  value = 0n
) =>
  mined(
    await wallets[account].writeContract({
      address: target.address,
      abi: target.abi,
      functionName,
      args,
      value
    })
  );
try {
  for (let attempt = 0; ; attempt++) {
    try {
      assert.equal(await client.getChainId(), 8453);
      break;
    } catch (error) {
      if (attempt === 40 || exited) throw error;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  const wrapper = await deploy(
    "YunipalsComicArena.t.sol",
    "ComicQuotingWrapper"
  );
  const islands = await deploy("YunipalsArena.t.sol", "MockNft");
  const currency = await deploy("YunipalsArena.t.sol", "MockCurrency");
  const nft = await artifact("YunipalsArena.t.sol", "MockNft");
  const fighters = {
    address: "0x98433dF878e8C898CB907345C3a7756E5F72240f",
    abi: nft.abi
  };
  await client.request({
    method: "anvil_setCode",
    params: [fighters.address, nft.deployedBytecode.object]
  });
  const arena = await deploy("YunipalsComicArena.sol", "YunipalsComicArena", [
    {
      admin: accounts[0].address,
      lobbyOperator: accounts[0].address,
      admissionSigner: accounts[0].address,
      referee: accounts[0].address,
      treasury: accounts[5].address,
      islands: islands.address,
      vrfWrapper: wrapper.address,
      paymentToken: currency.address,
      rulesHash: hash("comic integration rules"),
      joinWindow: 604800,
      strategyWindow: 86400,
      resolutionWindow: 86400
    }
  ]);
  const comics = { address: await read(arena, "comics"), abi: arenaComicsAbi };
  assert.deepEqual(
    arena.abi,
    comicArenaAbi,
    "Generated application ABI must match the deployed contract"
  );
  fixture = await createArenaPonderFixture({
    connectionString: database,
    client,
    contract: arena.address,
    startBlock: arena.block,
    comics: comics.address
  });
  const source = new NativeArenaSource(
    fixture.readPool,
    fixture.release.id,
    arena.address,
    arena.block,
    "comic",
    3
  );
  await write(arena, "setEntriesPaused", [false]);
  await write(arena, "openTournament");
  for (let seat = 0; seat < 4; seat++) {
    const player = seat + 1;
    await write(currency, "mint", [accounts[player].address, 2000000n]);
    await write(currency, "approve", [arena.address, 2000000n], player);
    await write(fighters, "setOwner", [
      BigInt(seat + 100),
      accounts[player].address
    ]);
    const entry = {
      player: accounts[player].address,
      nftChainId: 8453n,
      collection: fighters.address,
      tokenId: BigInt(seat + 100)
    };
    const expiry = (await client.getBlock()).timestamp + 300n;
    const digest = await read(arena, "entryDigest", [1n, entry, expiry]);
    await write(
      arena,
      "join",
      [1n, entry, expiry, await accounts[0].sign({ hash: digest })],
      player,
      seat === 0 ? await read(wrapper, "price") : 0n
    );
  }
  await fixture.sync();
  assert.equal((await source.read("1")).tournament.state.seats.length, 4);
  const tournament = await read(arena, "tournament", [1n]);
  await write(wrapper, "fulfill", [tournament.requestId, 42n]);
  const ticket = await read(arena, "drawTicket", [1n, 42n]);
  const island = await read(arena, "islandForTicket", [BigInt(ticket)]);
  await write(islands, "setOwner", [BigInt(island), accounts[6].address]);
  await write(arena, "finalizeIsland", [1n]);
  const commitments = Array.from({ length: 4 }, (_, i) =>
    hash(`strategy-${i}`)
  );
  const signatures = await Promise.all(
    commitments.map(async (commitment, seat) =>
      accounts[seat + 1].sign({
        hash: await read(arena, "strategyDigest", [1n, seat, commitment])
      })
    )
  );
  await write(arena, "freezeInput", [
    1n,
    hash("input"),
    commitments,
    signatures
  ]);
  await write(arena, "settle", [1n, hash("outcome"), 0, 2, 0]);
  await fixture.sync();
  assert.equal((await source.credit(accounts[1].address)).amount, "0");
  assert.equal((await source.comics()).items.length, 0);
  const publication = await write(arena, "publishComic", [
    1n,
    hash("four-page manifest"),
    "https://example.test/comics/1/metadata.json"
  ]);
  await assert.rejects(
    source.read("1", { requiredThroughBlock: publication.blockNumber }),
    /source unavailable|coverage|index/i
  );
  await fixture.sync();
  const issued = (await source.comics()).items;
  assert.equal(issued.length, 1);
  assert.equal(issued[0].owner, accounts[1].address.toLowerCase());
  assert.equal(issued[0].manifestHash, hash("four-page manifest"));
  for (const [account, amount] of [
    [1, "6000000"],
    [5, "1000000"],
    [6, "1000000"]
  ])
    assert.equal(
      (await source.credit(accounts[account].address)).amount,
      amount
    );
  const beforeTransfer = await client.getBlock();
  const snapshot = await client.request({ method: "evm_snapshot" });
  const transfer = await write(
    comics,
    "transferFrom",
    [accounts[1].address, accounts[2].address, 1n],
    1
  );
  await assert.rejects(
    source.read("1", { requiredThroughBlock: transfer.blockNumber }),
    /source unavailable|coverage|index/i
  );
  await fixture.sync();
  assert.equal(
    (await source.comics(accounts[1].address.toLowerCase())).items.length,
    0
  );
  const owned = (await source.comics(accounts[2].address.toLowerCase())).items;
  assert.equal(owned[0].owner, accounts[2].address.toLowerCase());
  assert.equal(
    owned[0].champion.toLowerCase(),
    accounts[1].address.toLowerCase()
  );
  const claim = await write(arena, "claim", [accounts[1].address], 1);
  assert.equal(
    (await source.credit(accounts[1].address)).amount,
    "6000000",
    "Unindexed claims must not change the UI balance"
  );
  await fixture.sync();
  assert.equal((await source.credit(accounts[1].address)).amount, "0");
  assert.equal(
    (
      await source.transaction(claim.transactionHash, {
        blockNumber: claim.blockNumber,
        blockHash: claim.blockHash
      })
    ).inclusion,
    "canonical"
  );
  assert.equal(
    await read(currency, "balanceOf", [accounts[1].address]),
    6000000n
  );
  assert.equal(
    await client.request({ method: "evm_revert", params: [snapshot] }),
    true
  );
  await fixture.rewind(beforeTransfer.number, {
    expectedObservation: "waiting"
  });
  await assert.rejects(source.comics(), /source unavailable/i);
  await client.request({
    method: "evm_setNextBlockTimestamp",
    params: [Number(beforeTransfer.timestamp) + 10]
  });
  await client.request({ method: "anvil_mine", params: ["0x3", "0x1"] });
  await fixture.sync();
  assert.equal(
    (await source.comics()).items[0].owner,
    accounts[1].address.toLowerCase()
  );
  assert.equal((await source.credit(accounts[1].address)).amount, "6000000");
  await write(arena, "openTournament");
  await fixture.sync();
  assert.equal((await source.read("2")).tournament.state.phase, "open");
  console.log(
    `Comic Arena local-chain rehearsal passed: ${count} transactions; four entrants, VRF, strategies, settlement, atomic NFT/payouts, indexed ownership transfer, claim and sequential lobby.`
  );
} finally {
  await fixture?.close();
  if (!exited) {
    chain.kill("SIGTERM");
    await once(chain, "exit");
  }
}
