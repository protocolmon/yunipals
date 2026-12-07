import { PGlite } from "@electric-sql/pglite";
import { Hono } from "hono";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vitest";
import {
  indexPortalStatus,
  indexedPortalStatus,
  portalStatusIndexSchema
} from "../lib/portals/status-index.js";
import { PortalLedgerStore } from "../lib/portals/ledger-store.js";
import { registerPortalRoutes } from "../lib/portals/routes.js";
import type { PortalRuntime } from "../lib/portals/runtime.js";

const db = new PGlite();
const addr = (n: string) => `0x${n.repeat(40)}`;
const hash = (n: string) => `0x${n.repeat(64)}`;
const epoch = 1800000000;
const initialCursor = {
  block: "100",
  hash: hash("a"),
  generation: "first",
  competition: null
};
let cursor = { ...initialCursor };
const deployment = {
  chainId: 8453,
  registry: addr("1"),
  grading: addr("2"),
  collection: addr("3"),
  cards: addr("4"),
  usdc: addr("5")
};
const round = (id: bigint, token: bigint, start: number, end: number) => ({
  id,
  portalId: token,
  startsAt: BigInt(start),
  endsAt: BigInt(end)
});
const portal = (id: bigint) => ({
  id,
  kindId: 1n,
  owner: addr("6"),
  retired: false,
  claimable: 123n,
  active: id === 10n,
  slotEndsAt: id === 10n ? BigInt(epoch + 100) : 0n,
  asOfBlock: 100n,
  asOfBlockHash: hash("a"),
  name: "Rainbow",
  imageURI: "https://example.test/portal.webp",
  gates: { color: 2 },
  payment: {
    aiFee: 245000n,
    portalFee: 245000n,
    aiRecipient: addr("6"),
    portalRecipient: addr("6"),
    version: 1n
  },
  rubric: { modelPolicy: hash("b"), copyCap: 70, uri: "ipfs://rubric" },
  effect: null,
  gradingCase: null
});
function fixture() {
  return {
    deployment,
    now: epoch,
    asOfBlock: 100n,
    asOfBlockHash: hash("a"),
    round: round(1n, 10n, epoch - 100, epoch + 100),
    portal: portal(10n),
    paused: false,
    open: true,
    rubricId: hash("b"),
    economicsVersion: 2n,
    revealedAdmissions: true,
    dailySchedule: false,
    competition: null,
    portalFeeMode: "accumulate_and_burn",
    portalEscrow: addr("2"),
    statusReason: "open",
    supply: { live: 3n, minted: 4n, burned: 1n },
    escrow: { reserves: 1000n, liability: 123n },
    rotation: {
      requestId: 0n,
      automatic: true,
      scheduled: round(2n, 11n, epoch + 100, epoch + 200),
      queueCapacity: 11,
      refillCount: 9,
      upcoming: [
        { ...round(2n, 11n, epoch + 100, epoch + 200), portal: portal(11n) },
        { ...round(3n, 10n, epoch + 200, epoch + 300), portal: portal(10n) }
      ],
      ready: false,
      canActivate: false,
      canRequest: true
    }
  };
}
let live = fixture();
const active = vi.fn(async () => live);
const displayPortal = vi.fn(async (id: bigint) => portal(id));
const getBlock = vi.fn(async () => ({ hash: cursor.hash }));
const ledger = Object.assign(new PortalLedgerStore(db as never, "test"), {
  cursor: async () => cursor,
  requiresReplay: async () => false
});
const runtime = {
  ledger,
  store: { db, deployment: "test" },
  chain: { deployment, active, displayPortal, client: { getBlock } }
} as unknown as PortalRuntime;
beforeAll(async () => {
  await ledger.migrate();
  await db.exec(portalStatusIndexSchema);
});
afterAll(() => db.close());
beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(Date, "now").mockReturnValue(epoch * 1000);
  active.mockReset().mockImplementation(async () => live);
  displayPortal.mockReset().mockImplementation(async (id) => portal(id));
  getBlock.mockClear();
  cursor = { ...initialCursor };
  live = fixture();
  await db.exec(
    "TRUNCATE portal_v8_status_read,portal_v5_state,portal_v2_ledger_event"
  );
  await event(100);
  for (const [source, component, id, value] of [
    [
      deployment.registry,
      "round",
      "1",
      {
        portalId: "10",
        startsAt: String(epoch - 100),
        endsAt: String(epoch + 100)
      }
    ],
    [deployment.grading, "payment", "1", { version: "1" }],
    [deployment.collection, "kind", "1", { kindId: "1" }]
  ])
    await db.query(
      "INSERT INTO portal_v5_state(deployment,source,component,entity_id,value,block_number,log_index) VALUES('test',$1,$2,$3,$4,100,0)",
      [source, component, id, JSON.stringify(value)]
    );
});
async function event(block: number) {
  await db.query(
    "INSERT INTO portal_v2_ledger_event(deployment,transaction_hash,log_index,block_number,block_hash,transaction_index,source,event_type,token_id,args) VALUES('test',$1,0,$2,$3,0,$4,'AdmissionsPaused',0,'{}')",
    [hash(block === 100 ? "a" : "b"), block, cursor.hash, deployment.grading]
  );
}
function app() {
  const app = new Hono();
  registerPortalRoutes(app, {
    runtime: async () => runtime,
    enabled: () => true
  });
  return app;
}

describe("indexed portal display", () => {
  it("serves current and selected revealed portals with no request-time RPC", async () => {
    await indexPortalStatus(runtime);
    expect(active).toHaveBeenCalledWith(undefined, undefined, 100n);
    expect(displayPortal).toHaveBeenCalledTimes(1); // repeated token shares metadata
    active.mockClear().mockRejectedValue(new Error("RPC offline"));
    displayPortal.mockClear();
    getBlock.mockClear();
    const current = await app().request("/v1/portals");
    expect(current.status).toBe(200);
    const body = await current.json();
    expect(body.round.id).toBe("1");
    expect(body.indexing).toBe(false);
    expect(body.portal.payment.aiFee).toBe("245000");
    const next = await app().request("/v1/portals?roundId=2");
    expect(next.status).toBe(200);
    const selected = await next.json();
    expect(selected.open).toBe(true);
    expect(selected.portal.id).toBe("11");
    expect(selected.portal.active).toBe(false);
    expect(active).not.toHaveBeenCalled();
    expect(displayPortal).not.toHaveBeenCalled();
    expect(getBlock).not.toHaveBeenCalled();
  });
  it("daily preview rejects early entry and rolls over from indexed data at midnight", async () => {
    live.dailySchedule = true;
    live.revealedAdmissions = false;
    const midnight = (Math.floor(epoch / 86400) + 1) * 86400;
    vi.mocked(Date.now).mockReturnValue((midnight - 1) * 1000);
    live.now = midnight - 1;
    live.round = round(1n, 10n, midnight - 86400, midnight);
    live.rotation.upcoming = [
      { ...round(2n, 11n, midnight, midnight + 86400), portal: portal(11n) }
    ];
    live.rotation.scheduled = live.rotation.upcoming[0];
    live.rotation.queueCapacity = 1;
    live.rotation.refillCount = 0;
    await db.query(
      "UPDATE portal_v5_state SET value=$1 WHERE deployment='test' AND component='round' AND entity_id='1'",
      [
        {
          portalId: "10",
          startsAt: String(midnight - 86400),
          endsAt: String(midnight)
        }
      ]
    );
    await indexPortalStatus(runtime);
    active.mockClear();
    getBlock.mockClear();
    expect((await indexedPortalStatus(runtime)).rotation.refillCount).toBe(0);
    await expect(indexedPortalStatus(runtime, 2n)).rejects.toThrow(
      "Early portal"
    );
    vi.mocked(Date.now).mockReturnValue(midnight * 1000);
    const status = await indexedPortalStatus(runtime);
    expect(status.open).toBe(true);
    expect(status.round.id).toBe("2");
    expect(status.rotation.upcoming).toHaveLength(0);
    expect(status.rotation.refillCount).toBe(1);
    expect(active).not.toHaveBeenCalled();
    expect(getBlock).not.toHaveBeenCalled();
  });
  it("advances windows and countdowns by time, preserving round identity for repeated tokens", async () => {
    await indexPortalStatus(runtime);
    vi.mocked(Date.now).mockReturnValue((epoch + 101) * 1000);
    const status = await indexedPortalStatus(runtime);
    expect(status.round.id).toBe("2");
    expect(status.portal?.active).toBe(true);
    expect(status.rotation.upcoming?.map((r) => r.id)).toEqual(["3"]);
    expect(status.rotation.refillCount).toBe(10);
    expect((await indexedPortalStatus(runtime, 3n)).portal?.id).toBe("10");
    expect((await indexedPortalStatus(runtime, 1n)).statusReason).toBe(
      "expired"
    );
    vi.mocked(Date.now).mockReturnValue((epoch + 301) * 1000);
    expect((await indexedPortalStatus(runtime)).open).toBe(false);
    expect((await indexedPortalStatus(runtime)).statusReason).toBe("expired");
  });
  it("advances a scheduled round on registries without an upcoming queue", async () => {
    Object.assign(live.rotation, {
      upcoming: [],
      refillCount: null,
      queueCapacity: null
    });
    await indexPortalStatus(runtime);
    expect(displayPortal).toHaveBeenCalledWith(11n, live.rubricId, 100n);
    vi.mocked(Date.now).mockReturnValue((epoch + 101) * 1000);
    const status = await indexedPortalStatus(runtime);
    expect(status.round.id).toBe("2");
    expect(status.portal?.id).toBe("11");
    expect(status.open).toBe(true);
    expect(status.rotation.scheduled).toBeNull();
    expect(status.rotation.canRequest).toBe(true);
  });
  it("keeps historic links closed after the snapshot advances past their round", async () => {
    await db.query(
      "INSERT INTO portal_v5_state(deployment,source,component,entity_id,value,block_number,log_index) VALUES('test',$1,'round','9',$2,90,0)",
      [
        deployment.registry,
        JSON.stringify({
          roundId: "9",
          portalId: "99",
          startsAt: String(epoch - 300),
          endsAt: String(epoch - 200)
        })
      ]
    );
    await indexPortalStatus(runtime);
    vi.mocked(Date.now).mockReturnValue((epoch - 400) * 1000); // Chain time may be ahead of the host.
    active.mockClear();
    getBlock.mockClear();
    const response = await app().request("/v1/portals?roundId=9");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      round: { id: "9", portalId: "99" },
      open: false,
      statusReason: "expired"
    });
    expect(active).not.toHaveBeenCalled();
    expect(getBlock).not.toHaveBeenCalled();
  });
  it("keeps display but closes actions if hydration is stale or newer indexed events arrive", async () => {
    await indexPortalStatus(runtime);
    cursor = { ...cursor, block: "101" };
    await event(101);
    expect((await indexedPortalStatus(runtime)).indexing).toBe(true);
    expect((await indexedPortalStatus(runtime)).open).toBe(false);
    await db.exec(
      "DELETE FROM portal_v2_ledger_event WHERE block_number=101; UPDATE portal_v8_status_read SET updated_at=now()-interval '121 seconds'"
    );
    const stale = await indexedPortalStatus(runtime);
    expect(stale.portal?.name).toBe("Rainbow");
    expect(stale.open).toBe(false);
    expect(stale.rotation.canRequest).toBe(false);
  });
  it("never falls back to live calls on a missing snapshot or replaced canonical source", async () => {
    expect((await app().request("/v1/portals")).status).toBe(503);
    expect(active).not.toHaveBeenCalled();
    await indexPortalStatus(runtime);
    active.mockClear();
    getBlock.mockClear();
    cursor = { ...cursor, generation: "replacement" };
    expect((await app().request("/v1/portals")).status).toBe(503);
    expect(active).not.toHaveBeenCalled();
    expect(getBlock).not.toHaveBeenCalled();
  });
  it("rejects unknown rounds and respects pauses and retirement", async () => {
    live.paused = true;
    await indexPortalStatus(runtime);
    expect((await indexedPortalStatus(runtime, 2n)).open).toBe(false);
    expect((await app().request("/v1/portals?roundId=999")).status).toBe(409);
    live.paused = false;
    live.portal.retired = true;
    await indexPortalStatus(runtime, true);
    expect((await indexedPortalStatus(runtime)).statusReason).toBe("retired");
    expect((await indexedPortalStatus(runtime)).open).toBe(false);
  });
  it("refreshes metadata only when needed and retains the previous snapshot on RPC failure", async () => {
    await indexPortalStatus(runtime);
    active.mockClear();
    expect(await indexPortalStatus(runtime)).toEqual({ changed: false });
    expect(active).not.toHaveBeenCalled();
    await db.exec(
      "UPDATE portal_v8_status_read SET updated_at=now()-interval '61 seconds'"
    );
    active.mockRejectedValue(new Error("RPC offline"));
    await expect(indexPortalStatus(runtime)).rejects.toThrow("RPC offline");
    expect((await indexedPortalStatus(runtime)).portal?.id).toBe("10");
  });
  it("does not publish unindexed fees or a boundary that changes while hydrating", async () => {
    live.portal.payment.version = 2n;
    await expect(indexPortalStatus(runtime)).rejects.toThrow(
      "does not reconcile"
    );
    live = fixture();
    displayPortal.mockImplementation(async (id) => {
      cursor = { ...cursor, generation: "replacement" };
      return portal(id);
    });
    await expect(indexPortalStatus(runtime)).rejects.toThrow("changed");
    expect((await app().request("/v1/portals")).status).toBe(503);
  });
});
