import { z } from "zod";
import {
  gradingGiftsAbi,
  giftLinkEscrowAbi,
  portalGradingAbi,
  cardPromoRegistryAbi
} from "@protopals/yunipals-market-core/portalAbi";
import { isAddress, parseAbi, type PublicClient, type Address } from "viem";
import { portalRequest } from "@/lib/portals";
const address = z.string().refine(isAddress);
const uint = z.string().regex(/^[0-9]+$/);
export const giftConfigSchema = z.object({
  chainId: z.number().int(),
  cards: address,
  usdc: address,
  grading: address,
  registry: address,
  collection: address,
  gifts: address,
  promo: address,
  escrow: address,
  paused: z.boolean(),
  sponsored: z.boolean().optional()
});
export const giftSchema = z.object({
  id: uint,
  tokenId: uint,
  owner: address,
  creator: address,
  config: giftConfigSchema,
  image: z.string(),
  usdcAmount: uint,
  ethAmount: uint,
  opened: z.boolean(),
  alreadyGraded: z.boolean(),
  previewPending: z.boolean().optional(),
  nonce: uint,
  link: z.object({
    depositor: address,
    signer: address,
    expiresAt: uint,
    version: uint,
    available: z.boolean()
  }),
  now: uint,
  sponsored: z.boolean()
});
export const randomAssignmentSchema = z.object({
  coordinator: address,
  id: uint,
  portalId: uint,
  expiresAt: uint,
  ready: z.boolean(),
  usable: z.boolean()
});
export const fetchGiftConfig = async () =>
  giftConfigSchema.parse(await portalRequest("/gifts/config"));
export const fetchGift = async (id: string) =>
  giftSchema.parse(await portalRequest(`/gifts/${id}`));
export const fetchRandomAssignment = async (id: string, owner: string) =>
  randomAssignmentSchema.parse(
    await portalRequest(`/random/${id}?owner=${owner}`)
  );
export type GradingGift = z.infer<typeof giftSchema>;

/** Confirm immutable bindings through the configured grading proxy before approvals. */
export async function verifyGiftConfig(
  client: PublicClient,
  config: z.infer<typeof giftConfigSchema>
) {
  const [cards, usdc, promo, issuer, escrow, linkedGifts, giftGrading] =
    await Promise.all([
      client.readContract({
        address: config.grading as Address,
        abi: portalGradingAbi,
        functionName: "cards"
      }),
      client.readContract({
        address: config.grading as Address,
        abi: portalGradingAbi,
        functionName: "usdc"
      }),
      client.readContract({
        address: config.cards as Address,
        abi: parseAbi(["function promoRegistry() view returns (address)"]),
        functionName: "promoRegistry"
      }),
      client.readContract({
        address: config.promo as Address,
        abi: cardPromoRegistryAbi,
        functionName: "issuer"
      }),
      client.readContract({
        address: config.gifts as Address,
        abi: gradingGiftsAbi,
        functionName: "linkEscrow"
      }),
      client.readContract({
        address: config.escrow as Address,
        abi: giftLinkEscrowAbi,
        functionName: "gifts"
      }),
      client.readContract({
        address: config.gifts as Address,
        abi: gradingGiftsAbi,
        functionName: "grading"
      })
    ]);
  if (
    [cards, usdc, promo, issuer, escrow, linkedGifts, giftGrading]
      .map((v) => v.toLowerCase())
      .join() !==
    [
      config.cards,
      config.usdc,
      config.promo,
      config.gifts,
      config.escrow,
      config.gifts,
      config.grading
    ]
      .map((v) => v.toLowerCase())
      .join()
  )
    throw new Error(
      "Gift contract bindings changed. Refresh before continuing."
    );
}
