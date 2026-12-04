import { z } from "zod";
import { parseAbi, type Address, type PublicClient } from "viem";
import { environment } from "@/environment";
import { portalApiUrl, type ActivePortalStatus } from "@/lib/portals";

const id = z.string().regex(/^[1-9][0-9]{0,77}$/);
const pageSchema = z.object({
  owner: z.string(),
  grading: z.string(),
  collection: z.string(),
  cards: z.string(),
  chainId: z.literal(8453),
  indexedBlock: z.string().regex(/^\d+$/),
  registry: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  referencePackId: id,
  nextCursor: id.nullable(),
  items: z
    .array(
      z.object({
        tokenId: id,
        level: z.union([
          z.literal(0),
          z.literal(1),
          z.literal(2),
          z.literal(3)
        ]),
        sources: z
          .array(
            z.object({
              tokenId: id,
              packId: id.nullable(),
              known: z.boolean(),
              matchingPortals: z.array(id).max(11)
            })
          )
          .max(4)
      })
    )
    .max(12)
});
type Page = z.infer<typeof pageSchema>;
const compatibilityAbi = parseAbi([
  "function compatiblePack(uint256 id, uint256 referenceId) view returns (bool)"
]);
// This frozen pack property is absent from indexed events. Cache only successful
// reads, scoped to deployment and both packs; never cache RPC errors as false.
const compatibility = new Map<
  string,
  { expires: number; value: Promise<boolean> }
>();
async function compatible(
  client: Pick<PublicClient, "readContract">,
  deployment: { chainId: number; registry: string },
  candidate: string,
  reference: string
) {
  if (candidate === reference) return true;
  const key = `${deployment.chainId}:${deployment.registry.toLowerCase()}:${candidate}:${reference}`;
  const cached = compatibility.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;
  if (compatibility.size >= 128)
    compatibility.delete(compatibility.keys().next().value!);
  const value = client.readContract({
    address: deployment.registry as Address,
    abi: compatibilityAbi,
    functionName: "compatiblePack",
    args: [BigInt(candidate), BigInt(reference)]
  });
  const entry = { expires: Date.now() + 60_000, value };
  compatibility.set(key, entry);
  try {
    return await value;
  } catch (error) {
    if (compatibility.get(key) === entry) compatibility.delete(key);
    throw error;
  }
}

export async function resolveIndexedPortalCards(
  page: Page,
  purpose: "match" | "random" | "gift",
  portalIds: string[],
  isCompatible: (packId: string, reference: string) => Promise<boolean>
) {
  const packs = [
    ...new Set(
      page.items.flatMap((card) =>
        card.sources
          .filter((source) => source.known && source.packId)
          .map((source) => source.packId!)
      )
    )
  ];
  const accepted = new Set(
    (
      await Promise.all(
        packs.map(async (pack) =>
          (await isCompatible(pack, page.referencePackId)) ? pack : null
        )
      )
    ).filter((pack): pack is string => pack !== null)
  );
  return page.items.flatMap((card) => {
    const sources = card.sources.filter(
      (source) => source.known && source.packId && accepted.has(source.packId)
    );
    const matchingPortals = portalIds.filter((portal) =>
      sources.some((source) => source.matchingPortals.includes(portal))
    );
    if (
      purpose === "match"
        ? !matchingPortals.length
        : !card.sources.length || sources.length !== card.sources.length
    )
      return [];
    return [
      {
        tokenId: card.tokenId,
        metadataUri: `${portalApiUrl()}/v1/portals/cards/${card.tokenId}.json`,
        name: "Yunipal",
        matchingPortals,
        portalWitness:
          purpose === "match"
            ? sources
                .filter((source) =>
                  source.matchingPortals.includes(portalIds[0])
                )
                .sort((a, b) =>
                  BigInt(a.tokenId) < BigInt(b.tokenId) ? -1 : 1
                )[0]?.tokenId
            : undefined
      }
    ];
  });
}
export async function fetchIndexedPortalCards(
  input: {
    owner: string;
    deployment: ActivePortalStatus["deployment"];
    purpose: "match" | "random" | "gift";
    portalIds?: string[];
    after?: string | null;
    tokenId?: string;
    signal?: AbortSignal;
  },
  client: Pick<PublicClient, "readContract">
) {
  const portalIds = [...new Set(input.portalIds ?? [])];
  const params = new URLSearchParams({
    owner: input.owner,
    grading: input.deployment.grading,
    collection: input.deployment.collection,
    portalIds: portalIds.join(","),
    after: input.after ?? "0"
  });
  if (input.tokenId) params.set("tokenId", input.tokenId);
  const response = await fetch(
    `${environment.yunipalsIndexerUrl}/v1/boosters/portal-cards?${params}`,
    {
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      signal: input.signal
        ? AbortSignal.any([input.signal, AbortSignal.timeout(8000)])
        : AbortSignal.timeout(8000)
    }
  );
  if (!response.ok)
    throw new Error("Could not load your cards. Please try again.");
  const page = pageSchema.parse(await response.json());
  if (
    page.owner.toLowerCase() !== input.owner.toLowerCase() ||
    page.grading.toLowerCase() !== input.deployment.grading.toLowerCase() ||
    page.collection.toLowerCase() !==
      input.deployment.collection.toLowerCase() ||
    page.cards.toLowerCase() !== input.deployment.cards.toLowerCase() ||
    page.chainId !== input.deployment.chainId ||
    (environment.boosterRegistry &&
      page.registry.toLowerCase() !==
        environment.boosterRegistry.toLowerCase()) ||
    page.items.some(
      (card) =>
        (input.tokenId && card.tokenId !== input.tokenId) ||
        BigInt(card.tokenId) <= BigInt(input.after ?? "0")
    ) ||
    (page.nextCursor !== null &&
      (page.nextCursor !== page.items.at(-1)?.tokenId ||
        BigInt(page.nextCursor) <= BigInt(input.after ?? "0")))
  )
    throw new Error("Card selection context changed. Please try again.");
  const items = await resolveIndexedPortalCards(
    page,
    input.purpose,
    portalIds,
    (pack, reference) => compatible(client, page, pack, reference)
  );
  input.signal?.throwIfAborted();
  return { items, nextCursor: page.nextCursor };
}
