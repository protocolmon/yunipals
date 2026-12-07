import { ponder } from "ponder:registry";
import schema from "ponder:schema";
import {
  recordCanonicalEvent,
  sourceManifest
} from "../lib/unified/handlers.js";

if (
  process.env.PONDER_ISLANDS_ONLY !== "true" &&
  process.env.PONDER_BOOSTERS_ONLY !== "true"
) {
  ponder.on("ArenaComics:Transfer", async ({ event, context }) => {
    const collection = event.log.address.toLowerCase() as `0x${string}`;
    const source = sourceManifest.sources.find(
      (s) => s.contractName === "ArenaComics" && s.address === collection
    );
    if (!source) throw new Error("Unregistered comic collection.");
    const lastEventId = await recordCanonicalEvent(
      source.id,
      "Transfer",
      event,
      context
    );
    const row = {
      id: `${collection}:${event.args.tokenId}`,
      collection,
      tokenId: String(event.args.tokenId),
      owner: event.args.to.toLowerCase() as `0x${string}`,
      lastEventId,
      blockNumber: event.block.number,
      blockHash: event.block.hash
    };
    await context.db
      .insert(schema.arenaComic)
      .values(row)
      .onConflictDoUpdate(row);
  });

  for (const name of ["Approval", "ApprovalForAll"] as const) {
    ponder.on(`ArenaComics:${name}`, async ({ event, context }) => {
      const source = sourceManifest.sources.find(
        (s) =>
          s.contractName === "ArenaComics" &&
          s.address === event.log.address.toLowerCase()
      );
      if (!source) throw new Error("Unregistered comic collection.");
      await recordCanonicalEvent(source.id, name, event, context);
    });
  }
}
