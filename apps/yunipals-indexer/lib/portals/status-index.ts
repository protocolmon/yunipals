import { createHash } from "node:crypto";
import { portalJson, type PortalChain } from "./chain.js";
import { portalReadiness } from "./readiness.js";
import { PortalUserError } from "./errors.js";
import type { PortalRuntime } from "./runtime.js";
import type { PortalLedgerCursor } from "./ledger-store.js";

// Private application projection; does not change shared source identity/history.
export const portalStatusIndexSchema = `CREATE TABLE IF NOT EXISTS portal_v8_status_read (
 deployment text PRIMARY KEY, source_key text NOT NULL, snapshot jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
)`;
type Json<T> = T extends bigint
  ? string
  : T extends object
    ? { [K in keyof T]: Json<T[K]> }
    : T;
type Status = Json<Awaited<ReturnType<PortalChain["active"]>>>;
type DisplayPortal = NonNullable<Status["portal"]>;
type Snapshot = {
  version: 1;
  cursor: PortalLedgerCursor;
  status: Status;
  portals: Record<string, DisplayPortal>;
  rotationIndexed: boolean;
};
const unavailable = () =>
  new PortalUserError(
    "Portal data is being indexed. Please try again shortly.",
    503
  );
async function cursorFor(runtime: PortalRuntime) {
  const cursor = await runtime.ledger.cursor();
  if (!cursor || (await runtime.ledger.requiresReplay())) throw unavailable();
  return cursor;
}
async function sourceKey(runtime: PortalRuntime, cursor: PortalLedgerCursor) {
  // Include all indexed portal sources, so rotation, retirement, fee, pause,
  // rubric and competition changes invalidate the display together.
  const { rows } = await runtime.ledger.db.query(
    `SELECT block_number::text,block_hash,transaction_hash,log_index FROM portal_v2_ledger_event
   WHERE deployment=$1 AND block_number<=$2
   ORDER BY block_number DESC,transaction_index DESC,log_index DESC LIMIT 1`,
    [runtime.ledger.deployment, cursor.block]
  );
  return createHash("sha256")
    .update(JSON.stringify([cursor.generation, cursor.competition, rows]))
    .digest("hex");
}
async function stored(runtime: PortalRuntime) {
  const { rows } = await runtime.store.db.query<{
    source_key: string;
    snapshot: Snapshot;
    age: number;
  }>(
    "SELECT source_key,snapshot,extract(epoch FROM now()-updated_at)::float8 AS age FROM portal_v8_status_read WHERE deployment=$1",
    [runtime.store.deployment]
  );
  return rows[0] ?? null;
}

/** Display only: advance revealed windows by time, without an RPC round trip.
 * Quotes/submission still use chain.active and live readiness checks. */
export function portalStatusAt(
  snapshot: Snapshot,
  roundId?: bigint,
  now = Math.floor(Date.now() / 1000),
  stale = false,
  historicalRound?: Status["round"]
) {
  const status = structuredClone(snapshot.status);
  now = Math.max(now, status.now);
  const windows = [status.round, ...(status.rotation.upcoming ?? [])];
  if (
    status.rotation.scheduled &&
    !windows.some((r) => r.id === status.rotation.scheduled?.id)
  )
    windows.push(status.rotation.scheduled);
  const active =
    windows.filter((r) => Number(r.startsAt) <= now).at(-1) ?? status.round;
  const selected =
    roundId === undefined
      ? active
      : (windows.find((r) => r.id === roundId.toString()) ?? historicalRound);
  if (!selected)
    throw new PortalUserError(
      "This portal window is no longer available.",
      409
    );
  if (
    roundId !== undefined &&
    selected.id !== active.id &&
    !status.revealedAdmissions
  )
    throw new PortalUserError(
      "Early portal submissions are not available yet."
    );
  const { portal: _preview, ...round } = selected as typeof selected & {
    portal?: unknown;
  };
  const portal = snapshot.portals[round.portalId]
    ? structuredClone(snapshot.portals[round.portalId])
    : null;
  const expired = Number(round.endsAt) <= now;
  const configured =
    status.economicsVersion === "2" && status.statusReason !== "unconfigured";
  status.round = round;
  status.now = now;
  status.portal = portal;
  status.open =
    !stale &&
    configured &&
    status.supply.live !== "0" &&
    !status.paused &&
    !!portal &&
    !portal.retired &&
    round.id !== "0" &&
    !expired &&
    (roundId !== undefined || Number(round.startsAt) <= now);
  status.statusReason = !configured
    ? "unconfigured"
    : status.supply.live === "0"
      ? "empty"
      : round.id === "0"
        ? "not_started"
        : portal?.retired
          ? "retired"
          : expired
            ? "expired"
            : status.paused
              ? "paused"
              : "open";
  if (portal) {
    portal.active =
      active.portalId === portal.id &&
      Number(active.endsAt) > now &&
      !portal.retired;
    portal.slotEndsAt = active.portalId === portal.id ? active.endsAt : "0";
  }
  status.rotation.upcoming = (status.rotation.upcoming ?? []).filter(
    (r) => Number(r.startsAt) > now
  );
  status.rotation.scheduled =
    windows.find((r) => Number(r.startsAt) > now) ?? null;
  if (status.rotation.refillCount !== null) {
    status.rotation.refillCount =
      (status.dailySchedule ? 2 : 12) -
      windows.filter((r) => r.id !== "0" && Number(r.endsAt) > now).length;
    status.rotation.canRequest =
      status.rotation.requestId === "0" &&
      status.supply.live !== "0" &&
      status.rotation.refillCount > 0;
  }
  if (status.rotation.refillCount === null)
    status.rotation.canRequest =
      status.rotation.requestId === "0" &&
      status.supply.live !== "0" &&
      status.rotation.scheduled === null;
  status.rotation.canActivate =
    status.rotation.requestId !== "0" &&
    status.rotation.ready &&
    (status.rotation.automatic || Number(active.endsAt) <= now);
  if (stale) {
    status.rotation.canActivate = false;
    status.rotation.canRequest = false;
  }
  return {
    ...status,
    indexing: stale,
    rotationIndexed: snapshot.rotationIndexed,
    indexedThroughBlock: snapshot.cursor.block
  };
}

/** HTTP path: PostgreSQL only, including canonical/source checks. Never hydrate
 * on a miss. Keep stale display visible but disable payable actions. */
export async function indexedPortalStatus(
  runtime: PortalRuntime,
  roundId?: bigint
) {
  return runtime.ledger.snapshot(async () => {
    const cursor = await cursorFor(runtime);
    const value = await stored(runtime);
    if (
      !value ||
      value.snapshot.version !== 1 ||
      !(await runtime.ledger.canonicalBoundary(value.snapshot.cursor)) ||
      value.snapshot.cursor.competition?.toLowerCase() !==
        cursor.competition?.toLowerCase() ||
      (await sourceKey(runtime, value.snapshot.cursor)) !== value.source_key
    )
      throw unavailable();
    const stale =
      value.age > 120 ||
      (await sourceKey(runtime, cursor)) !== value.source_key;
    let historicalRound: Status["round"] | undefined;
    if (
      roundId !== undefined &&
      ![
        value.snapshot.status.round,
        ...(value.snapshot.status.rotation.upcoming ?? [])
      ].some((r) => r.id === roundId.toString())
    ) {
      const { rows } = await runtime.ledger.db.query<{
        value: Status["round"];
      }>(
        "SELECT value FROM portal_v5_state WHERE deployment=$1 AND source=$2 AND component='round' AND entity_id=$3 AND block_number<=$4",
        [
          runtime.ledger.deployment,
          value.snapshot.status.deployment.registry.toLowerCase(),
          roundId.toString(),
          cursor.block
        ]
      );
      const round = rows[0]?.value;
      // Historic links remain displayable as closed, never become payable from
      // a state row that has not been hydrated into the current snapshot.
      if (
        round &&
        Number(round.endsAt) <=
          Math.max(value.snapshot.status.now, Math.floor(Date.now() / 1000))
      )
        historicalRound = { ...round, id: roundId.toString() };
    }
    return portalStatusAt(
      value.snapshot,
      roundId,
      undefined,
      stale,
      historicalRound
    );
  });
}

/** Background metadata hydration pinned to the indexed canonical boundary.
 * Reuse on unchanged events; refresh contract-only metadata at least each minute.
 * No AI, signing credentials or transactions are needed. */
export async function indexPortalStatus(runtime: PortalRuntime, force = false) {
  return runtime.ledger.snapshot(async () => {
    const cursor = await cursorFor(runtime),
      source = await sourceKey(runtime, cursor);
    const previous = await stored(runtime);
    if (
      !force &&
      previous?.source_key === source &&
      previous.age < 60 &&
      (await runtime.ledger.canonicalBoundary(previous.snapshot.cursor))
    )
      return { changed: false };
    const status = await runtime.chain.active(
      undefined,
      undefined,
      BigInt(cursor.block)
    );
    if (
      status.asOfBlock.toString() !== cursor.block ||
      status.asOfBlockHash !== cursor.hash
    )
      throw new Error("Portal display boundary changed.");
    const readiness = await portalReadiness(runtime, status);
    if (readiness.indexing)
      throw new Error("Portal display does not reconcile with indexed state.");
    const portals: Record<string, NonNullable<typeof status.portal>> = {};
    if (status.portal) portals[status.portal.id.toString()] = status.portal;
    for (const id of new Set([
      ...(status.rotation.upcoming ?? []).map((r) => r.portalId),
      ...(status.rotation.scheduled ? [status.rotation.scheduled.portalId] : [])
    ])) {
      if (!portals[id.toString()])
        portals[id.toString()] = await runtime.chain.displayPortal(
          id,
          status.rubricId,
          BigInt(cursor.block)
        );
    }
    const current = await cursorFor(runtime);
    if (
      current.generation !== cursor.generation ||
      (await sourceKey(runtime, current)) !== source ||
      !(await runtime.ledger.canonicalBoundary(cursor)) ||
      (
        await runtime.chain.client.getBlock({
          blockNumber: BigInt(cursor.block)
        })
      ).hash !== cursor.hash
    )
      throw new Error("Portal index changed during display publication.");
    const snapshot = portalJson({
      version: 1,
      cursor,
      status,
      portals,
      rotationIndexed: readiness.rotationIndexed
    });
    await runtime.store.db.query(
      `INSERT INTO portal_v8_status_read(deployment,source_key,snapshot) VALUES($1,$2,$3)
    ON CONFLICT(deployment) DO UPDATE SET source_key=excluded.source_key,snapshot=excluded.snapshot,updated_at=now()`,
      [runtime.store.deployment, source, JSON.stringify(snapshot)]
    );
    return { changed: true, asOfBlock: cursor.block };
  });
}
