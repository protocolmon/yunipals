import { Hono } from "hono";
import { expect, test, vi } from "vitest";

import {
  assertReplicaCapacity,
  collectionReadsOnly,
  collectionReplicaEnabled
} from "../lib/api/collection-replica";

test("replicas only serve the exact collection and readiness paths", async () => {
  const app = new Hono();
  app.use("*", collectionReadsOnly);
  app.all("*", (c) => c.text("reached"));
  for (const path of [
    "/health",
    "/ready",
    "/v1/tokens?chain=solana",
    "/v1/tokens?chain=base"
  ]) {
    for (const method of ["GET", "HEAD"]) {
      const r = await app.request(path, { method });
      expect(r.status).toBe(200);
      expect(r.headers.get("X-Collection-Replica")).toBe("1");
    }
  }
  for (const path of [
    "/v1/tokens/",
    "/v1/tokens/base/1/visibility",
    "/v1/discord/collector",
    "/v1/tokens%2fother"
  ]) {
    expect((await app.request(path)).status).toBe(404);
  }
  for (const method of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]) {
    expect((await app.request("/v1/tokens", { method })).status).toBe(404);
  }
});
test("invalid replica mode or insufficient database isolation prevents startup", async () => {
  expect(collectionReplicaEnabled(undefined)).toBe(false);
  expect(collectionReplicaEnabled("true")).toBe(true);
  expect(() => collectionReplicaEnabled("TRUE")).toThrow();
  const query = vi
    .fn()
    .mockResolvedValueOnce({ rows: [{ safe: false }] })
    .mockResolvedValueOnce({ rows: [{ safe: true }] });
  await expect(assertReplicaCapacity({ query }, 12)).rejects.toThrow();
  await expect(assertReplicaCapacity({ query }, 4)).rejects.toThrow();
  await assertReplicaCapacity({ query }, 4);
});
