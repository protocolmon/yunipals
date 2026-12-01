import pg from "pg";
import { connectPortalChain } from "../lib/portals/chain.js";
import { portalDatabaseOptions } from "../lib/portals/database.js";
import { GiftLedger, giftLedgerSchema } from "../lib/portals/gift-ledger.js";
const db = new pg.Pool(portalDatabaseOptions(process.env));
try {
  if (process.argv.includes("--migrate")) await db.query(giftLedgerSchema);
  else {
    const start = BigInt(process.env.GIFTS_START_BLOCK ?? "0");
    const ledger = new GiftLedger(
      db,
      await connectPortalChain(process.env),
      start,
      BigInt(process.env.PORTALS_CONFIRMATIONS ?? "12")
    );
    let stopped = false;
    process.on("SIGTERM", () => {
      stopped = true;
    });
    process.on("SIGINT", () => {
      stopped = true;
    });
    do {
      await ledger.tick();
      if (process.argv.includes("--once")) break;
      await new Promise((resolve) => setTimeout(resolve, 3000));
    } while (!stopped);
  }
} finally {
  await db.end();
}
