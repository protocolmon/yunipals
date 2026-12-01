import assert from "node:assert/strict";
import { test } from "node:test";
import { ensureRandomPortal, type PortalAssignment } from "./portalRandomSpell";

const empty: PortalAssignment = [0n, 0n, 0n, false, false];
const pending: PortalAssignment = [1n, 0n, 1000n, false, false];
const ready: PortalAssignment = [1n, 160n, 1000n, true, true];
function fixture(assignments: PortalAssignment[]) {
  let requests = 0,
    waits = 0;
  const options = {
    read: async () =>
      assignments.length > 1 ? assignments.shift()! : assignments[0],
    now: async () => 100n,
    request: async () => {
      requests++;
    },
    wait: async () => {
      waits++;
    },
    guard: () => {},
    onWaiting: () => {}
  };
  return { options, requests: () => requests, waits: () => waits };
}

test("first review requests once and waits for VRF before continuing", async () => {
  const f = fixture([empty, pending, ready]);
  await ensureRandomPortal(f.options);
  assert.equal(f.requests(), 1);
  assert.equal(f.waits(), 2);
});
test("retry resumes a pending draw without paying again", async () => {
  const f = fixture([pending, pending, ready]);
  await ensureRandomPortal(f.options);
  assert.equal(f.requests(), 0);
});
test("cancelled review or reload reuses a usable assignment immediately", async () => {
  const f = fixture([ready]);
  await ensureRandomPortal(f.options);
  assert.equal(f.requests(), 0);
  assert.equal(f.waits(), 0);
});
test("expired or unusable fulfilled assignment can be replaced", async () => {
  for (const assignment of [
    [1n, 0n, 99n, false, false],
    [1n, 160n, 1000n, true, false]
  ] as PortalAssignment[]) {
    const f = fixture([assignment, ready]);
    await ensureRandomPortal(f.options);
    assert.equal(f.requests(), 1);
  }
});
test("delayed VRF times out with a resumable message and no second request", async () => {
  const f = fixture([pending]);
  await assert.rejects(ensureRandomPortal(f.options), /same draw/);
  assert.equal(f.requests(), 0);
  assert.equal(f.waits(), 30);
});
test("wallet/context changes stop before sending or continuing", async () => {
  const f = fixture([empty]);
  f.options.guard = () => {
    throw Error("Wallet changed");
  };
  await assert.rejects(ensureRandomPortal(f.options), /Wallet changed/);
  assert.equal(f.requests(), 0);
});
test("wallet rejection stops the flow before waiting for a result", async () => {
  const f = fixture([empty]);
  f.options.request = async () => {
    throw Error("Wallet rejected");
  };
  await assert.rejects(ensureRandomPortal(f.options), /Wallet rejected/);
  assert.equal(f.waits(), 0);
});
