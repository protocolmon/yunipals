import { type Address, type LocalAccount, type PublicClient } from "viem";
import { ANIME_BASE_COLLECTION } from "@protopals/yunipals-market-core/anime";
import { type AnimeFighters } from "./animeFighters";
import { withArenaSourceLease } from "./sourceSelection";
import {
  ARENA_ENTRY_TYPES,
  arenaDomain,
  supportedArenaNft
} from "@protopals/yunipals-market-core/arena";
import { ArenaIntake, ArenaRequestError } from "./intake";
import { transaction } from "@/db/pool";

export type AdmissionRequest = {
  nftChainId: number;
  collection: Address;
  tokenId: string;
  incarnation?: string;
};
export function createAdmission(
  service: ArenaIntake,
  signer: LocalAccount,
  clients: ReadonlyMap<number, PublicClient>,
  ensureIdentity: (
    id: string,
    nft: AdmissionRequest,
    wallet: Address
  ) => Promise<unknown>,
  anime?: AnimeFighters
) {
  return async (id: string, wallet: Address, nft: AdmissionRequest) =>
    withArenaSourceLease(service, async () => {
      await service.ready();
      if (
        !supportedArenaNft(nft.nftChainId, nft.collection) ||
        !/^(0|[1-9][0-9]{0,77})$/.test(nft.tokenId) ||
        BigInt(nft.tokenId) >= 2n ** 256n
      )
        throw new ArenaRequestError(
          400,
          "Choose a Yunipal from a supported collection."
        );
      if (
        anime &&
        (nft.nftChainId !== 8453 ||
          nft.collection.toLowerCase() !== ANIME_BASE_COLLECTION)
      )
        throw new ArenaRequestError(
          400,
          "The anime arena accepts Base OG Yunipals only."
        );
      const before = await service.tournamentContext(id),
        state = before.state;
      if (
        service.nativeSource &&
        nft.incarnation !== undefined &&
        nft.incarnation !== before.incarnation
      )
        throw new ArenaRequestError(
          409,
          "The tournament opening changed. Refresh before trying again."
        );
      if (
        state.phase !== "open" ||
        state.seats.length >= 4 ||
        (state.deadline !== 0 && state.deadline * 1000 <= Date.now() + 60_000)
      )
        throw new ArenaRequestError(
          409,
          "This lobby is no longer accepting entries."
        );
      if (!service.nativeSource?.ownership)
        throw new ArenaRequestError(
          503,
          "Fighter ownership indexer is unavailable."
        );
      const ownership = await service.nativeSource.ownership(
        nft.nftChainId,
        nft.collection,
        nft.tokenId
      );
      if (
        !ownership.token ||
        ownership.token.burned ||
        ownership.token.owner.toLowerCase() !== wallet.toLowerCase()
      )
        throw new ArenaRequestError(
          403,
          "This wallet does not own that NFT in the confirmed indexer snapshot."
        );
      const ownershipBlock = {
        number: BigInt(ownership.anchor.number),
        hash: ownership.anchor.hash
      };
      // Identity preparation is durable; no permit authorizes payment before it is usable.
      await ensureIdentity(id, nft, wallet);
      const expiry = BigInt(Math.floor(Date.now() / 1000)) + 480n;
      const entry = {
        player: wallet,
        nftChainId: BigInt(nft.nftChainId),
        collection: nft.collection,
        tokenId: BigInt(nft.tokenId)
      };
      const observed = await service.tournamentContext(
        id,
        service.pool,
        false,
        before.incarnation
      );
      if (observed.state.phase !== "open" || observed.state.seats.length >= 4)
        throw new ArenaRequestError(
          409,
          "This lobby is no longer accepting entries."
        );
      const currentOwnership = await service.nativeSource.ownership(
        nft.nftChainId,
        nft.collection,
        nft.tokenId
      );
      if (
        currentOwnership.token?.owner.toLowerCase() !== wallet.toLowerCase() ||
        currentOwnership.token.burned
      )
        throw new ArenaRequestError(
          409,
          "Fighter ownership changed. Refresh before entering."
        );
      const signature = await signer.signTypedData({
        domain: arenaDomain(service.contract),
        types: ARENA_ENTRY_TYPES,
        primaryType: "EntryPermit",
        message: { tournamentId: BigInt(id), ...entry, expiry }
      });
      await transaction(service.pool, async (db) => {
        await service.ready(db);
        const context = await service.tournamentContext(
          id,
          db,
          true,
          before.incarnation
        );
        if (context.state.phase !== "open" || context.state.seats.length >= 4)
          throw new ArenaRequestError(
            409,
            "This lobby is no longer accepting entries."
          );
        await db.query(
          `INSERT INTO yunipals_arena.admission(deployment,tournament_id,wallet,nft_chain_id,collection,token_id,ownership_block,ownership_hash,expiry,signature,incarnation)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING`,
          [
            service.deployment,
            id,
            wallet.toLowerCase(),
            nft.nftChainId,
            nft.collection.toLowerCase(),
            nft.tokenId,
            ownershipBlock.number.toString(),
            ownershipBlock.hash,
            expiry.toString(),
            signature,
            context.incarnation
          ]
        );
      });
      return {
        entry: { ...entry, nftChainId: nft.nftChainId, tokenId: nft.tokenId },
        expiry: expiry.toString(),
        signature,
        ownershipBlock: ownershipBlock.number.toString(),
        ...(service.nativeSource ? { incarnation: before.incarnation } : {})
      };
    });
}
