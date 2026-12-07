import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { arenaConfig, readPrivateFile } from "./config";

test("comic deployment requires version 3 and a canonical indexer; legacy modes are rejected", () => {
  const directory = mkdtempSync(join(tmpdir(), "comic-config-"));
  const keyFile = join(directory, "fixture.key");
  try {
    writeFileSync(keyFile, "a".repeat(64), { mode: 0o600 });
    const env = {
      ARENA_CONTRACT: `0x${"1".repeat(40)}`,
      ARENA_DEPLOYMENT_BLOCK: "1",
      ARENA_ENCRYPTION_KEY_FILE: keyFile,
      ARENA_RULES_HASH: `0x${"2".repeat(64)}`,
      ARENA_DATABASE_URL: "postgres://localhost/arena_test",
      ARENA_INDEXER_MODE: "unified",
      ARENA_LAUNCH_MODE: "public"
    };
    const config = arenaConfig(env);
    assert.equal(config.mediaKind, "comic");
    assert.equal(config.contractVersion, 3);
    for (const kind of ["video", "anime"])
      assert.throws(() => arenaConfig({ ...env, ARENA_MEDIA_KIND: kind }));
    for (const version of ["1", "2"])
      assert.throws(() =>
        arenaConfig({ ...env, ARENA_CONTRACT_VERSION: version })
      );
    assert.throws(() => arenaConfig({ ...env, ARENA_INDEXER_MODE: "legacy" }));
    assert.throws(() =>
      arenaConfig({ ...env, ARENA_INDEXER_SOURCE_KIND: "legacy_rollback" })
    );
    assert.throws(() =>
      arenaConfig({ ...env, ARENA_ELIGIBILITY_REGISTRY: `0x${"3".repeat(40)}` })
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("ordinary secret files cannot gain systemd's group-read exception", () => {
  const directory = mkdtempSync(join(tmpdir(), "arena-credential-policy-"));
  const path = join(directory, "fixture.key");
  const previous = process.env.CREDENTIALS_DIRECTORY;
  try {
    writeFileSync(path, "test-only-value\n", { mode: 0o600 });
    assert.equal(readPrivateFile(path), "test-only-value");
    chmodSync(path, 0o400);
    assert.equal(readPrivateFile(path), "test-only-value");
    chmodSync(path, 0o440);
    delete process.env.CREDENTIALS_DIRECTORY;
    assert.throws(() => readPrivateFile(path), /owner-only/);
    process.env.CREDENTIALS_DIRECTORY = directory;
    assert.throws(() => readPrivateFile(path), /owner-only/);
    chmodSync(path, 0o644);
    assert.throws(() => readPrivateFile(path), /owner-only/);
  } finally {
    if (previous === undefined) delete process.env.CREDENTIALS_DIRECTORY;
    else process.env.CREDENTIALS_DIRECTORY = previous;
    rmSync(directory, { recursive: true, force: true });
  }
});
