import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { verifiedEnsJoin } from "./leaderboard.js";

const db = new PGlite();
const wallet = `0x${"a".repeat(40)}`;
const anotherWallet = `0x${"b".repeat(40)}`;

beforeAll(async () => {
  await db.exec(`CREATE SCHEMA metadata;
    CREATE TABLE metadata.ens_identity (
      chain_id int, address text, name text, verified boolean,
      PRIMARY KEY (chain_id,address)
    )`);
});
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec("TRUNCATE metadata.ens_identity");
  await db.query(
    "INSERT INTO metadata.ens_identity VALUES (1,$1,'ethereum.eth',true),(8453,$1,null,false),(1,$2,'another.eth',true)",
    [wallet, anotherWallet]
  );
});

async function nameFor(scope: string, owner = wallet) {
  const result = await db.query<{ name: string | null }>(
    `SELECT selected_ens.name FROM (SELECT $1::text AS owner) holder
      ${verifiedEnsJoin("holder.owner", "$2::text")}`,
    [owner, scope]
  );
  return result.rows[0].name;
}

describe("leaderboard ENS display", () => {
  it("falls back to a verified Ethereum name for the same Base wallet", async () => {
    expect(await nameFor("base")).toBe("ethereum.eth");
    expect(await nameFor("base", anotherWallet)).toBe("another.eth");
    expect(await nameFor("base", `0x${"c".repeat(40)}`)).toBeNull();
  });

  it("prefers a verified Base name while OG keeps its Ethereum name", async () => {
    await db.query(
      "UPDATE metadata.ens_identity SET name='native.base.eth',verified=true WHERE chain_id=8453 AND address=$1",
      [wallet]
    );
    expect(await nameFor("base")).toBe("native.base.eth");
    expect(await nameFor("ethereum+polygon+bnb")).toBe("ethereum.eth");
    expect(await nameFor("all")).toBe("ethereum.eth");
  });

  it("never displays unverified names or changes other chain-specific scopes", async () => {
    await db.query(
      "UPDATE metadata.ens_identity SET verified=false WHERE address=$1",
      [wallet]
    );
    expect(await nameFor("base")).toBeNull();
    expect(await nameFor("polygon", anotherWallet)).toBeNull();
    expect(await nameFor("bnb", anotherWallet)).toBeNull();
  });
});
