import assert from "node:assert/strict";
import { test } from "node:test";
import { arenaArtifactPath } from "./arenaMedia";

test("comic artifacts select the exact published incarnation", () => {
  const origin = `0x${"a".repeat(64)}`;
  const publication = `0x${"b".repeat(64)}`;
  for (const name of [
    "comic.pdf",
    "comic.json",
    "prompts.json",
    "input.json",
    "SF1.png",
    "credits.txt"
  ])
    assert.equal(
      arenaArtifactPath("2", name, {
        state: "ready",
        payoutsReleased: true,
        incarnation: origin,
        publication
      }),
      `/tournaments/2/artifacts/${name}?incarnation=${origin}&publication=${publication}`
    );
});

test("incomplete publications cannot load comic artifacts", () => {
  assert.equal(arenaArtifactPath("2", "comic.pdf"), null);
  assert.equal(
    arenaArtifactPath("2", "comic.pdf", {
      state: "assembling",
      payoutsReleased: false
    }),
    null
  );
  for (const publication of [undefined, null, "invalid"])
    assert.equal(
      arenaArtifactPath("2", "comic.pdf", {
        state: "ready",
        payoutsReleased: false,
        incarnation: `0x${"a".repeat(64)}`,
        publication
      }),
      null
    );
});

test("unbound legacy artifact URLs are rejected", () => {
  assert.equal(
    arenaArtifactPath("1", "comic.pdf", {
      state: "ready",
      payoutsReleased: true
    }),
    null
  );
});
