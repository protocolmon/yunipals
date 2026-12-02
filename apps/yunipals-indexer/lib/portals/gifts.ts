import { confirmedGiftHistory } from "./gift-ledger.js";
import type { Hono } from "hono";
import type { Pool } from "pg";
import { z } from "zod";
import { renderAsync } from "@resvg/resvg-js";
import {
  BaseError,
  ContractFunctionRevertedError,
  ExecutionRevertedError,
  createWalletClient,
  defineChain,
  custom,
  encodeFunctionData,
  parseAbi,
  zeroAddress,
  zeroHash,
  toHex,
  keccak256,
  type Address,
  type Hex
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  gradingGiftsAbi,
  giftLinkEscrowAbi,
  cardPromoRegistryAbi
} from "@protopals/yunipals-market-core/portalAbi";
import { renderPromoArtwork } from "@protopals/yunipals-market-core/portalSlab";
import {
  PortalTransactionSender,
  PgPortalTransactionJournal
} from "./transactions.js";
import { PortalUserError } from "./errors.js";
import { portalJson, type PortalChain } from "./chain.js";
import { publicPortalCard } from "./publication.js";
import type { PortalRuntime } from "./runtime.js";

const cardAbi = parseAbi(["function promoRegistry() view returns (address)"]);
const uint = z
  .string()
  .regex(/^[0-9]{1,78}$/)
  .refine((v) => BigInt(v) < 2n ** 256n);
const signature = z
  .string()
  .regex(/^0x[0-9a-fA-F]+$/)
  .max(8194);
const relayInput = z
  .object({
    giftId: uint,
    recipient: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
    deadline: uint,
    signature,
    action: z.enum(["claim", "claim-open", "open"]),
    version: uint.optional()
  })
  .strict();
const json = (v: unknown, status = 200) =>
  new Response(JSON.stringify(portalJson(v)), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });

export async function giftContracts(chain: PortalChain) {
  const { client, deployment } = chain;
  const promo = await client.readContract({
    address: deployment.cards,
    abi: cardAbi,
    functionName: "promoRegistry"
  });
  if (promo === zeroAddress)
    throw new PortalUserError("Grading gifts are being prepared.", 503);
  const gifts = await client.readContract({
    address: promo,
    abi: cardPromoRegistryAbi,
    functionName: "issuer"
  });
  if (gifts === zeroAddress)
    throw new PortalUserError("Grading gifts are being prepared.", 503);
  const [cards, usdc, grading, boundPromo, escrow, paused] = await Promise.all([
    client.readContract({
      address: gifts,
      abi: gradingGiftsAbi,
      functionName: "cards"
    }),
    client.readContract({
      address: gifts,
      abi: gradingGiftsAbi,
      functionName: "usdc"
    }),
    client.readContract({
      address: gifts,
      abi: gradingGiftsAbi,
      functionName: "grading"
    }),
    client.readContract({
      address: gifts,
      abi: gradingGiftsAbi,
      functionName: "promo"
    }),
    client.readContract({
      address: gifts,
      abi: gradingGiftsAbi,
      functionName: "linkEscrow"
    }),
    client.readContract({
      address: gifts,
      abi: gradingGiftsAbi,
      functionName: "creationPaused"
    })
  ]);
  if (
    [cards, usdc, grading, boundPromo].map((v) => v.toLowerCase()).join() !==
      [deployment.cards, deployment.usdc, deployment.grading, promo]
        .map((v) => v.toLowerCase())
        .join() ||
    escrow === zeroAddress ||
    (
      await client.readContract({
        address: escrow,
        abi: giftLinkEscrowAbi,
        functionName: "gifts"
      })
    ).toLowerCase() !== gifts.toLowerCase()
  )
    throw new Error("Gift contract bindings do not match.");
  return { ...deployment, gifts, promo, escrow, paused };
}

export function configuredGiftRelay(
  env: NodeJS.ProcessEnv,
  chain: PortalChain,
  db: Pool
) {
  if (!env.GIFTS_RELAY_PRIVATE_KEY) return undefined;
  if (!/^0x[0-9a-fA-F]{64}$/.test(env.GIFTS_RELAY_PRIVATE_KEY))
    throw new Error("Invalid gift relay key.");
  const account = privateKeyToAccount(env.GIFTS_RELAY_PRIVATE_KEY as Hex);
  if (account.address.toLowerCase() !== env.GIFTS_RELAY_ADDRESS?.toLowerCase())
    throw new Error("Gift relay address mismatch.");
  const ceiling = BigInt(env.GIFTS_RELAY_MAX_EXECUTION_FEE_WEI ?? "0");
  const dailyLimit = Number(env.GIFTS_RELAY_DAILY_LIMIT ?? "0");
  if (!Number.isSafeInteger(dailyLimit) || dailyLimit <= 0 || ceiling <= 0n)
    throw new Error("Explicit gift relay budgets required.");
  const network = defineChain({
    id: chain.deployment.chainId,
    name: "Gift network",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [] } }
  });
  const wallet = createWalletClient({
    account,
    chain: network,
    transport: custom({ request: (request) => chain.client.request(request) })
  });
  const journal = new PgPortalTransactionJournal(db);
  const sender = new PortalTransactionSender(
    {
      withSigner: (chainId, signer, action) =>
        journal.withSigner(chainId, signer, async (session) => {
          const spent = await db.query<{ count: string }>(
            "SELECT count(*)::text AS count FROM portal_v5_transaction WHERE chain_id=$1 AND signer=$2 AND created_at>=date_trunc('day',now())",
            [chainId, signer.toLowerCase()]
          );
          if (Number(spent.rows[0].count) >= dailyLimit)
            throw new PortalUserError(
              "Today's sponsorship budget is used. Your gift remains available.",
              429
            );
          return action(session);
        })
    },
    chain.client,
    wallet,
    BigInt(env.PORTALS_CONFIRMATIONS ?? "12"),
    ceiling
  );
  // Sender serializes this dedicated wallet across API processes and persists signed transactions before broadcast.
  return { sender, dailyLimit, db };
}

export function registerGiftRoutes(
  router: Hono,
  get: () => Promise<PortalRuntime>
) {
  router.get("/v1/portals/gifts/config", async () => {
    const runtime = await get();
    return json({
      ...(await giftContracts(runtime.chain)),
      sponsored: !!runtime.giftRelay
    });
  });
  router.get("/v1/portals/random/:tokenId", async (c) => {
    const runtime = await get();
    const owner = z
      .string()
      .regex(/^0x[0-9a-fA-F]{40}$/)
      .parse(c.req.query("owner")) as Address;
    return json(
      await runtime.chain.randomAssignment(
        owner,
        BigInt(uint.parse(c.req.param("tokenId")))
      )
    );
  });
  router.get("/v1/portals/gifts/:giftId/history", async (c) => {
    const runtime = await get();
    return json(
      await confirmedGiftHistory(
        runtime.store.db,
        runtime.chain,
        uint.parse(c.req.param("giftId"))
      )
    );
  });
  router.get("/v1/portals/gifts/:giftId", async (c) => {
    const runtime = await get(),
      config = await giftContracts(runtime.chain);
    const id = BigInt(uint.parse(c.req.param("giftId").replace(/\.json$/, "")));
    const { client } = runtime.chain;
    const [item, link, nonce] = await Promise.all([
      client.readContract({
        address: config.gifts,
        abi: gradingGiftsAbi,
        functionName: "contents",
        args: [id]
      }),
      client.readContract({
        address: config.escrow,
        abi: giftLinkEscrowAbi,
        functionName: "links",
        args: [id]
      }),
      client.readContract({
        address: config.gifts,
        abi: gradingGiftsAbi,
        functionName: "openNonces",
        args: [id]
      })
    ]);
    if (!item[0]) throw new PortalUserError("This gift does not exist.", 404);
    const owner = item[4]
      ? zeroAddress
      : await client.readContract({
          address: config.gifts,
          abi: gradingGiftsAbi,
          functionName: "ownerOf",
          args: [id]
        });
    const card = await runtime.chain.card(item[0]);
    // Claiming must remain usable while the separate grading publication index catches up.
    const published = await publicPortalCard(runtime, card).catch(() => null);
    const artwork =
      published?.publication[0]?.result.slab ??
      (await runtime.chain.input(item[0]))[0];
    return json({
      name: `Yunipals Grading Gift #${id}`,
      description:
        "One Yunipals TCG card, USDC and ETH. Transfer unopened or open to receive the contents. Opening permanently labels the card PROMO.",
      image: artwork.uri,
      config,
      id,
      owner,
      tokenId: item[0],
      usdcAmount: item[1],
      ethAmount: item[2],
      creator: item[3],
      opened: item[4],
      nonce,
      previewPending: card.historyCount > 0n && !published?.publication[0],
      alreadyGraded: card.historyCount > 0n,
      link: {
        depositor: link[0],
        signer: link[1],
        expiresAt: link[2],
        version: link[3],
        available: link[4]
      },
      now: (await client.getBlock()).timestamp,
      sponsored: !!runtime.giftRelay
    });
  });
  router.post("/v1/portals/gifts/relay", async (c) => {
    const body = relayInput.parse(await c.req.json());
    let stage = "runtime";
    try {
      const runtime = await get(),
        relay = runtime.giftRelay;
      if (!relay)
        throw new PortalUserError(
          "Sponsorship is unavailable. You can submit with your wallet.",
          503
        );
      stage = "contracts";
      const config = await giftContracts(runtime.chain);
      stage = "permissions";
      const relayAddress = relay.sender.wallet.account.address;
      const privileged = await Promise.all(
        [
          zeroHash,
          ...[
            "GRADER_ROLE",
            "INTAKE_ROLE",
            "CONFIG_ROLE",
            "UPGRADER_ROLE",
            "PAUSER_ROLE"
          ].map((role) => keccak256(toHex(role)))
        ].map((role) =>
          runtime.chain.client.readContract({
            address: config.grading,
            abi: parseAbi([
              "function hasRole(bytes32,address) view returns (bool)"
            ]),
            functionName: "hasRole",
            args: [role, relayAddress]
          })
        )
      );
      const owner = await runtime.chain.client.readContract({
        address: config.gifts,
        abi: gradingGiftsAbi,
        functionName: "owner"
      });
      if (
        privileged.some(Boolean) ||
        owner.toLowerCase() === relayAddress.toLowerCase()
      )
        throw new Error("Gift relay must use a separate unprivileged wallet.");
      stage = "authorization";
      const now = (await runtime.chain.client.getBlock()).timestamp,
        deadline = BigInt(body.deadline);
      if (
        deadline <= now ||
        deadline > now + 600n ||
        body.recipient === zeroAddress
      )
        throw new PortalUserError("The gift authorization expired.");
      const to = body.action === "open" ? config.gifts : config.escrow;
      const data =
        body.action === "open"
          ? encodeFunctionData({
              abi: gradingGiftsAbi,
              functionName: "openFor",
              args: [
                BigInt(body.giftId),
                body.recipient as Address,
                deadline,
                body.signature as Hex
              ]
            })
          : encodeFunctionData({
              abi: giftLinkEscrowAbi,
              functionName: "claim",
              args: [
                BigInt(body.giftId),
                BigInt(uint.parse(body.version)),
                body.recipient as Address,
                body.action === "claim-open",
                deadline,
                body.signature as Hex
              ]
            });
      stage = "simulation";
      await runtime.chain.client.call({
        account: relay.sender.wallet.account.address,
        to,
        data
      });
      stage = "submission";
      const hash = await relay.sender.send({
        operation: `gift:${keccak256(data)}`,
        to,
        data
      });
      return json({ hash, state: "submitted" });
    } catch (error) {
      if (error instanceof PortalUserError || error instanceof z.ZodError)
        throw error;
      const reverted =
        error instanceof BaseError &&
        error.walk(
          (cause) =>
            cause instanceof ContractFunctionRevertedError ||
            cause instanceof ExecutionRevertedError
        );
      const contractRejected =
        reverted instanceof ContractFunctionRevertedError ||
        reverted instanceof ExecutionRevertedError;
      // Fixed diagnostic fields only: never log authorizations, calldata, keys,
      // provider URLs or raw error messages.
      console.error(
        JSON.stringify({
          event: "gift_relay_unavailable",
          stage,
          code: contractRejected
            ? "contract_rejected"
            : "dependency_unavailable"
        })
      );
      if (stage !== "submission" && contractRejected)
        throw new PortalUserError(
          "This gift could not be opened. Refresh its status and check that your link is still valid.",
          409
        );
      // Once the sender is entered, a durable transaction may already exist.
      // Only failures before that boundary explicitly permit an automatic retry.
      const preflight = stage !== "submission";
      const response = json(
        {
          error: preflight
            ? "Gift opening is temporarily unavailable. No transaction was submitted. Please try again shortly."
            : "We could not confirm submission. Check the gift status before trying again.",
          code: preflight
            ? "gift_preflight_unavailable"
            : "gift_submission_unknown"
        },
        503
      );
      if (preflight) {
        response.headers.set("Retry-After", "15");
        response.headers.set("Access-Control-Expose-Headers", "Retry-After");
      }
      return response;
    }
  });
  router.get("/v1/portals/gifts/promo/:filename", async (c) => {
    const match = /^([0-9]+)\.png$/.exec(c.req.param("filename"));
    if (!match) throw new PortalUserError("Invalid PROMO artwork path.", 400);
    const tokenId = BigInt(uint.parse(match[1]));
    const runtime = await get(),
      config = await giftContracts(runtime.chain);
    const provenance = await runtime.chain.client.readContract({
      address: config.promo,
      abi: cardPromoRegistryAbi,
      functionName: "provenance",
      args: [tokenId]
    });
    if (!provenance[0])
      throw new PortalUserError("This card is not PROMO.", 404);
    await runtime.chain.owner(tokenId);
    const card = await runtime.chain.card(tokenId),
      published = await publicPortalCard(runtime, card);
    const slab = published.publication[0]?.result.slab;
    if (card.historyCount && !slab)
      throw new PortalUserError("The grade is being published.", 503);
    const asset = slab ?? (await runtime.chain.input(tokenId))[0];
    const source = await runtime.assets.input(asset.uri, asset.hash as Hex);
    const png = await renderAsync(
      renderPromoArtwork(
        `data:image/png;base64,${Buffer.from(source).toString("base64")}`,
        !!slab
      ),
      {
        font: {
          loadSystemFonts: false,
          fontFiles: [
            new URL("./fonts/DejaVuSans-Bold.ttf", import.meta.url).pathname
          ]
        }
      }
    );
    return new Response(new Uint8Array(png.asPng()), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public,max-age=60"
      }
    });
  });
}
