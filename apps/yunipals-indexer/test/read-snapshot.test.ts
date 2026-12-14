import { EventEmitter } from "node:events";
import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";

import {
  apiReadTransaction,
  finishRequestReads,
  requestSnapshotPool,
  withDatabaseReadSnapshot
} from "../lib/offchain/read-snapshot.js";

function fixture() {
  const events = new EventEmitter();
  const client = Object.assign(new EventEmitter(), {
    query: vi.fn(async (_sql: string) => ({ rows: [] })),
    release: vi.fn((discard: boolean) => {
      events.emit("release", discard, client);
    })
  });
  const raw = Object.assign(events, {
    connect: async () => {
      events.emit("acquire", client);
      return client;
    }
  }) as unknown as Pool;
  return { client, pool: requestSnapshotPool(raw) };
}

describe("API read snapshots", () => {
  it("drains queued reads once and rejects further queries after early release", async () => {
    const { client, pool } = fixture();
    await withDatabaseReadSnapshot(pool, async () => {
      const page = pool.query("page");
      const enrich = pool.query("enrich");
      await Promise.all([finishRequestReads(pool), finishRequestReads(pool)]);
      await Promise.all([page, enrich]);
      expect(client.release).toHaveBeenCalledWith(false);
      await expect(pool.query("late")).rejects.toThrow("Read snapshot closed");
    });
    expect(client.query.mock.calls.map(([sql]) => sql)).toEqual([
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
      "page",
      "enrich",
      "COMMIT"
    ]);
    expect(client.release).toHaveBeenCalledTimes(1);
    expect(client.listenerCount("error")).toBe(0);
  });

  it("cleans up listeners and rolls back each cancelled request", async () => {
    const { client, pool } = fixture();
    for (let i = 0; i < 12; i++) {
      await expect(
        withDatabaseReadSnapshot(pool, async () => {
          await pool.query("page");
          expect(client.listenerCount("error")).toBe(1);
          throw new Error("cancelled");
        })
      ).rejects.toThrow("cancelled");
      expect(client.query).toHaveBeenLastCalledWith("ROLLBACK");
      expect(client.listenerCount("error")).toBe(0);
    }
    expect(client.release).toHaveBeenCalledTimes(12);
  });

  it.each(["COMMIT", "ROLLBACK"])(
    "discards once on failed %s",
    async (command) => {
      const { client, pool } = fixture();
      client.query.mockImplementation(async (sql) => {
        if (sql === command) throw new Error("lost connection");
        return { rows: [] };
      });
      await expect(
        withDatabaseReadSnapshot(pool, async () => {
          await pool.query("page");
          if (command === "ROLLBACK") throw new Error("cancelled");
          await finishRequestReads(pool);
        })
      ).rejects.toThrow("lost connection");
      expect(client.release).toHaveBeenCalledTimes(1);
      expect(client.release).toHaveBeenCalledWith(true);
      expect(client.listenerCount("error")).toBe(0);
    }
  );

  it("guards standalone reads between queries until the broken client is discarded", async () => {
    const { client, pool } = fixture();
    await expect(
      apiReadTransaction(pool, async () => {
        client.emit("error", new Error("disconnected"));
        client.emit("error", new Error("follow-up error"));
      })
    ).rejects.toMatchObject({ code: "08006" });
    expect(client.query).toHaveBeenCalledTimes(1);
    expect(client.release).toHaveBeenCalledTimes(1);
    expect(client.release).toHaveBeenCalledWith(true);
    expect(client.listenerCount("error")).toBe(0);
  });
});
