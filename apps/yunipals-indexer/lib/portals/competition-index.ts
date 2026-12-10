import { createHash } from "node:crypto";
import { z } from "zod";
import { portalCompetitionAbi } from "@protopals/yunipals-market-core/portalAbi";
import { portalJson } from "./chain.js";
import { readCompetition } from "./competition.js";
import { competitionArtwork } from "./publication.js";
import { PortalUserError } from "./errors.js";
import type { PortalRuntime } from "./runtime.js";
import type { PortalLedgerCursor } from "./ledger-store.js";

// Application-side projection: adding this table does not change the shared
// Ponder source identity or require replaying its historical chain data.
export const competitionIndexSchema = `CREATE TABLE IF NOT EXISTS portal_v7_competition_read (
 deployment text PRIMARY KEY, source_key text NOT NULL, publication_key text NOT NULL,
 snapshot jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
)`;
const uint = z.string().regex(/^\d+$/);
const hash = z.string().regex(/^0x[0-9a-fA-F]{64}$/);
const theme = z
  .object({ title: z.string(), brief: z.string(), hash })
  .passthrough();
const competition = z
  .object({
    address: z.string(),
    fee: uint,
    batchSize: uint,
    batchCount: uint,
    entryCount: uint,
    nextBatch: uint,
    accepting: z.boolean(),
    phase: z.enum(["open", "grading", "theme"]),
    theme
  })
  .passthrough();
const batch = z
  .object({
    id: uint,
    rubric: hash,
    funded: z.number(),
    completed: z.number(),
    settled: z.boolean(),
    ready: z.boolean(),
    pool: uint,
    theme,
    entries: z
      .array(
        z.object({
          entryId: uint,
          requestId: uint,
          submitter: z.string(),
          score: z.number().nullable(),
          rank: z.number().nullable(),
          artwork: z.unknown().optional()
        })
      )
      .optional(),
    leaders: z.array(
      z
        .object({
          entryId: uint,
          requestId: uint,
          submitter: z.string(),
          score: z.number(),
          rank: z.number(),
          amount: uint,
          paid: z.boolean(),
          artwork: z.unknown().optional()
        })
        .passthrough()
        .nullable()
    )
  })
  .passthrough();
const snapshotSchema = z.object({
  cursor: z.object({
    block: uint,
    hash,
    generation: z.string(),
    competition: z.string().nullable().optional(),
    witness: z.object({ block: uint, hash }).optional()
  }),
  competition: competition.nullable(),
  batches: z.array(batch),
  batchKeys: z.record(z.string())
});
type Snapshot = z.infer<typeof snapshotSchema>;
const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

async function cursorFor(runtime: PortalRuntime) {
  const cursor = await runtime.ledger.cursor();
  if (!cursor || (await runtime.ledger.requiresReplay()))
    throw new PortalUserError(
      "Competition data is being indexed. Please try again shortly.",
      503
    );
  return cursor;
}

/** A bounded event witness identifies the indexed history, including reorgs.
 * Include grading events because result/match provenance can change artwork.
 * The generation isolates legacy replay and shared release replacements. */
async function sourceKey(runtime: PortalRuntime, cursor: PortalLedgerCursor) {
  const { rows } = await runtime.ledger.db.query(
    `SELECT block_number::text,block_hash,transaction_hash,log_index
     FROM portal_v2_ledger_event WHERE deployment=$1 AND block_number<=$2
       AND source=ANY($3::text[])
     ORDER BY block_number DESC,transaction_index DESC,log_index DESC LIMIT 1`,
    [
      runtime.ledger.deployment,
      cursor.block,
      [
        runtime.chain.deployment.grading.toLowerCase(),
        cursor.competition?.toLowerCase()
      ].filter(Boolean)
    ]
  );
  return digest([cursor.generation, cursor.competition?.toLowerCase(), rows]);
}
async function stored(runtime: PortalRuntime) {
  const { rows } = await runtime.store.db.query<{
    source_key: string;
    publication_key: string;
    snapshot: unknown;
    age: number;
  }>(
    "SELECT source_key,publication_key,snapshot,extract(epoch FROM now()-updated_at)::float8 AS age FROM portal_v7_competition_read WHERE deployment=$1",
    [runtime.store.deployment]
  );
  if (!rows[0]) return null;
  return { ...rows[0], snapshot: snapshotSchema.parse(rows[0].snapshot) };
}

/** HTTP reads only PostgreSQL. SharedPortalLedger's request snapshot checks
 * source readiness and canonical coverage before and after the handler. */
export async function indexedCompetitions(runtime: PortalRuntime) {
  const current = await cursorFor(runtime);
  const value = await stored(runtime);
  if (
    !value ||
    !(await runtime.ledger.canonicalBoundary(value.snapshot.cursor)) ||
    value.snapshot.cursor.generation !== current.generation ||
    BigInt(value.snapshot.cursor.block) > BigInt(current.block) ||
    value.snapshot.cursor.competition?.toLowerCase() !==
      current.competition?.toLowerCase() ||
    (await sourceKey(runtime, value.snapshot.cursor)) !== value.source_key ||
    (value.age > 30 && (await sourceKey(runtime, current)) !== value.source_key)
  )
    throw new PortalUserError(
      "Competition data is being indexed. Please try again shortly.",
      503
    );
  // New indexed events may arrive between background passes. Serve the last
  // coherent canonical snapshot with its exact as-of block, never mix versions.
  const { competition, batches, cursor } = value.snapshot;
  return {
    competition,
    batches,
    asOfBlock: cursor.block,
    asOfBlockHash: cursor.hash
  };
}

/** Hydrate missing contract-only metadata in the background. Entries, results,
 * pools and payouts are reconciled against indexed projections before publish.
 * No AI, signing credentials or chain transactions are used by this consumer. */
export async function indexCompetitions(
  runtime: PortalRuntime,
  refreshMetadata = false
) {
  return runtime.ledger.snapshot(async () => {
    const cursor = await cursorFor(runtime);
    const source = await sourceKey(runtime, cursor);
    const publications = await runtime.store.db.query(
      `SELECT request_id::text,md5(result::text) AS revision FROM portal_v1_publication
       WHERE deployment=$1 ORDER BY request_id`,
      [runtime.store.deployment]
    );
    const publicationKey = digest(publications.rows);
    const previous = await stored(runtime);
    if (
      !refreshMetadata &&
      previous?.source_key === source &&
      previous.publication_key === publicationKey &&
      previous.snapshot.batches.every((batch) => batch.entries !== undefined) &&
      (await runtime.ledger.canonicalBoundary(previous.snapshot.cursor))
    ) {
      await runtime.store.db.query(
        "UPDATE portal_v7_competition_read SET updated_at=now() WHERE deployment=$1 AND source_key=$2",
        [runtime.store.deployment, source]
      );
      return { changed: false };
    }
    const block = await runtime.chain.client.getBlock({
      blockNumber: BigInt(cursor.block)
    });
    if (block.hash !== cursor.hash)
      throw new Error("Competition index boundary changed.");
    const header = await readCompetition(
      runtime.chain.client,
      runtime.chain.deployment.grading,
      BigInt(cursor.block)
    );
    if (
      header &&
      header.address.toLowerCase() !== cursor.competition?.toLowerCase()
    )
      throw new Error("Indexed competition source mismatch.");
    const projection = await runtime.ledger.db.query<{
      id: string;
      funded: number;
      completed: number;
      pool: string;
      ready: boolean;
      winners: string[] | null;
      entries: {
        entry: string;
        request: string;
        submitter: string;
        score: number | null;
      }[];
      prizes: { rank: number; winner: string; amount: string }[];
    }>(
      `SELECT b.batch_id::text AS id,b.funded,b.completed,b.pool::text,b.ready,b.winners,
       coalesce((SELECT jsonb_agg(jsonb_build_object('entry',e.entry_id::text,'request',e.request_id::text,'submitter',e.submitter,'score',e.score) ORDER BY e.entry_id)
         FROM portal_v3_competition_entry e WHERE e.deployment=b.deployment AND e.batch_id=b.batch_id),'[]') AS entries,
       coalesce((SELECT jsonb_agg(jsonb_build_object('rank',p.rank,'winner',p.winner,'amount',p.amount::text) ORDER BY p.rank)
         FROM portal_v3_competition_prize p WHERE p.deployment=b.deployment AND p.batch_id=b.batch_id),'[]') AS prizes
       FROM portal_v3_competition_batch b WHERE b.deployment=$1 ORDER BY b.batch_id DESC`,
      [runtime.ledger.deployment]
    );
    if (
      BigInt(projection.rows.length) !== (header?.batchCount ?? 0n) ||
      projection.rows.reduce((n, row) => n + BigInt(row.funded), 0n) !==
        (header?.entryCount ?? 0n)
    )
      throw new Error("Competition index counts do not reconcile.");
    const themes = await runtime.ledger.db.query<{
      entity_id: string;
      value: { themeHash: string };
    }>(
      "SELECT entity_id,value FROM portal_v5_state WHERE deployment=$1 AND source=$2 AND component='theme'",
      [
        runtime.ledger.deployment,
        header?.address.toLowerCase() ?? cursor.competition
      ]
    );
    const batches: Snapshot["batches"] = [];
    const batchKeys: Record<string, string> = {};
    for (const row of projection.rows) {
      // Themes are immutable for a published hash. Reuse hydrated text, while
      // deriving counts, rankings and payout state from the indexed rows.
      const themeHash = themes.rows.find((t) => t.entity_id === row.id)?.value
        .themeHash;
      const key = digest([cursor.generation, cursor.competition, themeHash]);
      batchKeys[row.id] = key;
      const old =
        previous?.snapshot.batchKeys[row.id] === key
          ? previous.snapshot.batches.find((b) => b.id === row.id)
          : undefined;
      const rubric =
        old?.rubric ??
        (
          await runtime.chain.client.readContract({
            address: header!.address,
            abi: portalCompetitionAbi,
            functionName: "getBatch",
            args: [BigInt(row.id)],
            blockNumber: BigInt(cursor.block)
          })
        ).rubric;
      const batchTheme =
        old?.theme ??
        theme.parse(
          portalJson(
            BigInt(row.id) === header!.nextBatch
              ? header!.theme
              : await runtime.chain.client.readContract({
                  address: header!.address,
                  abi: portalCompetitionAbi,
                  functionName: "getTheme",
                  args: [BigInt(row.id)],
                  blockNumber: BigInt(cursor.block)
                })
          )
        );
      if (
        themeHash &&
        batchTheme.hash.toLowerCase() !== themeHash.toLowerCase()
      )
        throw new Error(
          "Competition theme does not match indexed publication."
        );
      if (
        row.entries.length !== row.funded ||
        row.entries.filter((entry) => entry.score !== null).length !==
          row.completed
      )
        throw new Error("Competition entry counts do not reconcile.");
      const graded = row.entries
        .filter((e) => e.score !== null)
        .sort(
          (a, b) =>
            b.score! - a.score! || (BigInt(a.entry) < BigInt(b.entry) ? -1 : 1)
        );
      const ranked = graded.slice(0, 3);
      const entries = [
        ...graded.map((entry, index) => ({
          entryId: entry.entry,
          requestId: entry.request,
          submitter: entry.submitter,
          score: entry.score,
          rank: index + 1
        })),
        ...row.entries
          .filter((entry) => entry.score === null)
          .map((entry) => ({
            entryId: entry.entry,
            requestId: entry.request,
            submitter: entry.submitter,
            score: null,
            rank: null
          }))
      ];
      if (
        row.winners &&
        JSON.stringify(row.winners) !==
          JSON.stringify(ranked.map((e) => e.entry))
      )
        throw new Error("Competition winners do not reconcile.");
      const pool = header!.batchSize * header!.fee;
      const prizes = [50n, 30n, 20n].map((share) => (pool * share) / 100n);
      const leaders = Array.from({ length: 3 }, (_, rank) => {
        const entry = ranked[rank];
        if (!entry) return null;
        const paid = row.prizes.find((p) => p.rank === rank);
        if (
          paid &&
          (paid.winner.toLowerCase() !== entry.submitter.toLowerCase() ||
            paid.amount !== prizes[rank]!.toString())
        )
          throw new Error("Competition payout does not reconcile.");
        return {
          entryId: entry.entry,
          requestId: entry.request,
          submitter: entry.submitter,
          score: entry.score!,
          completed: true,
          rank: rank + 1,
          amount: prizes[rank]!.toString(),
          paid: Boolean(paid)
        };
      });
      batches.push({
        id: row.id,
        rubric,
        funded: row.funded,
        completed: row.completed,
        pool: row.pool,
        ready: row.ready,
        settled: row.winners !== null,
        theme: batchTheme,
        entries,
        leaders
      });
    }
    const requests = batches.flatMap((b) =>
      b
        .entries!.filter((entry) => entry.score !== null)
        .map((entry) => entry.requestId)
    );
    const artwork = await competitionArtwork(runtime, requests, cursor);
    for (const value of batches) {
      for (const entry of value.entries!)
        entry.artwork = artwork.get(entry.requestId) ?? null;
      for (const leader of value.leaders)
        if (leader) leader.artwork = artwork.get(leader.requestId) ?? null;
    }
    const current = await cursorFor(runtime);
    if (
      current.generation !== cursor.generation ||
      (await sourceKey(runtime, cursor)) !== source ||
      (
        await runtime.chain.client.getBlock({
          blockNumber: BigInt(cursor.block)
        })
      ).hash !== cursor.hash
    )
      throw new Error("Competition index changed during publication.");
    const snapshot = snapshotSchema.parse(
      portalJson({ cursor, competition: header, batches, batchKeys })
    );
    await runtime.store.db.query(
      `INSERT INTO portal_v7_competition_read(deployment,source_key,publication_key,snapshot)
       VALUES($1,$2,$3,$4) ON CONFLICT(deployment) DO UPDATE SET
       source_key=excluded.source_key,publication_key=excluded.publication_key,snapshot=excluded.snapshot,updated_at=now()`,
      [
        runtime.store.deployment,
        source,
        publicationKey,
        JSON.stringify(snapshot)
      ]
    );
    return { changed: true, batches: batches.length, asOfBlock: cursor.block };
  });
}
