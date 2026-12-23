import { promoArtworkResponse } from "./promo-artwork.js";
import { publishedCard } from "./published-card.js";
import { indexedPortalStatus } from "./status-index.js";
import {
  cardFinishes,
  serumPresences
} from "@protopals/yunipals-market-core/serums";
import { registerGiftRoutes } from "./gifts.js";
import { cardPromoRegistryAbi } from "@protopals/yunipals-market-core/portalAbi";
import { parseAbi, zeroAddress, ContractFunctionZeroDataError } from "viem";
import { registerPortalMintRoutes } from "./mint-routes.js";
import { portalReadiness } from "./readiness.js";
import { portalHealth } from "./health.js";
import { publicPortalCard, publishedPortalArtifact } from "./publication.js";
import { portalProcessing } from "./processing.js";
import { registerPortalEvidenceRoutes } from "./action-evidence.js";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import {
  BaseError,
  ContractFunctionRevertedError,
  isAddress,
  type Address,
  type Hex
} from "viem";
import {
  portalColorNames,
  portalTypeNames,
  portalSpellCommitment,
  portalSpellSigningData,
  portalAuthorLinkSigningData
} from "@protopals/yunipals-market-core/portals";
import { portalJson, portalCardAbi } from "./chain.js";
import { PortalSourceError, PortalUserError } from "./errors.js";
import { createPortalArtifactRuntime } from "./artifact-runtime.js";
import { createPortalRuntime, type PortalRuntime } from "./runtime.js";
import { registerPortalOwnerRoutes } from "./owner-routes.js";
import { indexedCompetitions } from "./competition-index.js";
import {
  portalCompetitionAbi,
  portalGradingAbi
} from "@protopals/yunipals-market-core/portalAbi";
import { evolutionCardsAbi } from "@protopals/yunipals-market-core/evolutionAbi";

const uint = z
  .string()
  .regex(/^(0|[1-9][0-9]{0,77})$/)
  .refine((s) => /^[0-9]+$/.test(s) && BigInt(s) < 2n ** 256n);
const uint64 = uint.refine((s) => BigInt(s) < 2n ** 64n);
const address = z.string().refine((s) => isAddress(s));
const hash = z.string().regex(/^0x[0-9a-fA-F]{64}$/);
const signature = z
  .string()
  .regex(/^0x[0-9a-fA-F]+$/)
  .max(16384);
const upload = z
  .object({
    submitter: address,
    tokenId: uint,
    artVersion: uint64,
    nonce: uint,
    spell: z
      .string()
      .min(1)
      .max(6000)
      .refine((s) => s.trim().length > 0),
    salt: hash,
    expiresAt: uint64,
    signature,
    requestId: uint.optional(),
    admissionHash: hash.optional(),
    roundId: uint64.optional()
  })
  .strict();
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(portalJson(value)), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });

async function requireCardOwner(
  chain: PortalRuntime["chain"],
  token: bigint,
  block?: bigint
) {
  try {
    await chain.owner(token, block);
  } catch (error) {
    const reverted =
      error instanceof BaseError
        ? error.walk((cause) => cause instanceof ContractFunctionRevertedError)
        : null;
    if (
      reverted instanceof ContractFunctionRevertedError &&
      reverted.data?.errorName === "ERC721NonexistentToken"
    )
      throw new PortalUserError(
        "This card no longer exists. Its grading history remains available.",
        404
      );
    throw error;
  }
}

export function registerPortalRoutes(
  app: Hono,
  options: {
    runtime?: () => Promise<PortalRuntime>;
    artifacts?: () => Promise<Pick<PortalRuntime, "store" | "assets">>;
    enabled?: () => boolean;
  } = {}
) {
  const router = new Hono();
  router.onError((error, c) => {
    if (error instanceof PortalUserError)
      return json({ error: error.message }, error.status);
    if (error instanceof z.ZodError)
      return json({ error: "Invalid portal request." }, 400);
    const code =
      error instanceof PortalSourceError
        ? error.code
        : "dependency_unavailable";
    // Never log RPC URLs, SQL parameters, provider responses or private spells.
    console.error(
      JSON.stringify({
        event: "portal_read_unavailable",
        code,
        method: c.req.method,
        path: c.req.path
      })
    );
    const response = json(
      { error: "Portals are temporarily unavailable. Please try again.", code },
      503
    );
    response.headers.set("Retry-After", "5");
    response.headers.set("Access-Control-Expose-Headers", "Retry-After");
    return response;
  });
  let runtime: Promise<PortalRuntime> | undefined;
  const enabled =
    options.enabled ?? (() => process.env.PORTALS_ENABLED === "true");
  const get = () =>
    (runtime ??= (options.runtime ?? createPortalRuntime)().catch((error) => {
      runtime = undefined;
      throw error;
    }));
  let artifacts: ReturnType<typeof createPortalArtifactRuntime> | undefined;
  const getArtifacts = () =>
    options.artifacts
      ? options.artifacts()
      : options.runtime
        ? get()
        : (artifacts ??= createPortalArtifactRuntime());
  router.use(
    "/v1/portals/*",
    bodyLimit({
      maxSize: 64 * 1024,
      onError: (c) => c.json({ error: "Spell upload is too large." }, 413)
    })
  );
  // Completed card views and their reports are published SQL/files. Register
  // before source-readiness and promo middleware so these reads never start RPC.
  router.get("/v1/portals/cards/:file", async (c, next) => {
    const file = c.req.param("file");
    // The monster page only needs the published slab and grading state.
    // A missing publication alone cannot establish that a card is ungraded.
    const view = c.req.query("view");
    if (
      file.endsWith(".json") &&
      (view === "artwork" || view === "published")
    ) {
      const tokenId = uint.parse(file.slice(0, -5));
      const { store, assets } = await getArtifacts();
      const card = await publishedCard(store, assets.origin, tokenId);
      const slab = card?.publication.at(-1)?.result.slab;
      if (!card || !slab) {
        // A completed grade may still be publishing. Never fall through to
        // live metadata when the indexed detail page asks for its slab.
        if (view === "published")
          throw new PortalUserError("The grade is being published.", 503);
        return next();
      }
      return json({
        name: slab.cardName ? `${slab.cardName} #${tokenId}` : null,
        image: card.promoImage ?? slab.uri,
        yunipals: { version: slab.version, historyCount: card.historyCount }
      });
    }
    if (!/^(0|[1-9][0-9]{0,77})$/.test(file)) return next();
    const tokenId = uint.parse(file);
    const before = c.req.query("before");
    const cursor =
      before === undefined ? undefined : BigInt(uint.parse(before));
    const { store, assets } = await getArtifacts();
    const card = await publishedCard(store, assets.origin, tokenId, cursor);
    if (card) return json(card);
    return next();
  });
  router.get("/v1/portals/gifts/promo/:filename", async (c, next) => {
    const match = /^(0|[1-9][0-9]{0,77})\.png$/.exec(c.req.param("filename"));
    if (!match) return next();
    const tokenId = uint.parse(match[1]);
    const { store, assets } = await getArtifacts();
    const card = await publishedCard(store, assets.origin, tokenId);
    if (!card?.promo) return next();
    const slab = card.publication.at(-1)?.result.slab;
    if (!slab) return next();
    return promoArtworkResponse(assets, slab, true);
  });
  router.get("/v1/portals/assets/:file", async (c, next) => {
    const match = /^([0-9a-f]{64})\.json$/.exec(c.req.param("file"));
    if (!match) return next();
    const { store, assets } = await getArtifacts();
    if (!(await store.isPublishedArtifact(match[1]))) return next();
    return new Response(Uint8Array.from(await assets.read(match[1], "json")), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff"
      }
    });
  });
  router.use("/v1/portals/*", async (c, next) => {
    const readMethod = c.req.method === "GET" || c.req.method === "HEAD";
    if (readMethod && c.req.path === "/v1/portals") return next();
    // Published images are immutable files, independent of current chain/indexer
    // availability or whether new portal admissions are enabled.
    if (
      readMethod &&
      /^\/v1\/portals\/assets\/[0-9a-f]{64}\.(png|webp|thumb-v1\.png)$/.test(
        c.req.path
      )
    )
      return next();
    if (!enabled())
      return c.json({ error: "Portals are being prepared." }, 503);
    if (readMethod && c.req.path === "/v1/portals/health") return next();
    // Intake and sponsored gifts use live chain/private state; they must remain
    // available while the shared grading indexer catches up.
    if (
      c.req.method === "POST" &&
      [
        "/v1/portals/spells",
        "/v1/portals/authors/link",
        "/v1/portals/gifts/relay"
      ].includes(c.req.path)
    )
      return next();
    const value = await get();
    await value.ledger.snapshot(next);
  });
  registerPortalOwnerRoutes(router, get);
  registerPortalMintRoutes(router, get);
  registerPortalEvidenceRoutes(router, get);
  registerGiftRoutes(router, get);
  // A completed grade always increments the input version. For untouched
  // cards we can skip history, ancestry, traits and promo enrichment entirely.
  // Nonzero versions can also be serum or fusion art, so keep the full lookup.
  router.get("/v1/portals/cards/:file", async (c, next) => {
    const file = c.req.param("file");
    if (!file.endsWith(".json") || c.req.query("view") !== "artwork")
      return next();
    const token = BigInt(uint.parse(file.slice(0, -5)));
    const { chain } = await get();
    const [[artwork, version]] = await Promise.all([
      chain.input(token),
      requireCardOwner(chain, token)
    ]);
    if (version !== 0n) return next();
    return json({
      image: artwork.uri,
      yunipals: { version, historyCount: "0" }
    });
  });
  router.use("/v1/portals/cards/*", async (c, next) => {
    await next();
    if (!c.res.ok || !/\/cards\/[0-9]+(?:\.json)?$/.test(c.req.path)) return;
    const runtime = await get();
    const tokenId = BigInt(
      c.req.path
        .split("/")
        .at(-1)!
        .replace(/\.json$/, "")
    );
    let promo = zeroAddress as Address;
    try {
      promo = await runtime.chain.client.readContract({
        address: runtime.chain.deployment.cards,
        abi: parseAbi(["function promoRegistry() view returns (address)"]),
        functionName: "promoRegistry"
      });
    } catch (error) {
      const cause =
        error instanceof BaseError
          ? error.walk(
              (c) =>
                c instanceof ContractFunctionZeroDataError ||
                c instanceof ContractFunctionRevertedError
            )
          : null;
      if (
        !(
          cause instanceof ContractFunctionZeroDataError ||
          (cause instanceof ContractFunctionRevertedError &&
            !cause.data?.errorName)
        )
      )
        throw error;
    }
    const provenance =
      promo === zeroAddress
        ? null
        : await runtime.chain.client.readContract({
            address: promo,
            abi: cardPromoRegistryAbi,
            functionName: "provenance",
            args: [tokenId]
          });
    const body = await c.res.json();
    const isMetadata = c.req.path.endsWith(".json");
    if (provenance?.[0]) {
      body.promo = {
        giftId: provenance[0].toString(),
        openedAt: provenance[1].toString()
      };
      body.promoImage = `${runtime.assets.origin}/v1/portals/gifts/promo/${tokenId}.png`;
      if (isMetadata) {
        body.image = body.promoImage;
        body.attributes = [
          ...(body.attributes ?? []),
          { trait_type: "Edition", value: "PROMO" }
        ];
      }
    }
    if (isMetadata) {
      const count = await runtime.chain.client.readContract({
        address: runtime.chain.deployment.grading,
        abi: portalGradingAbi,
        functionName: "historyCount",
        args: [tokenId]
      });
      if (count) {
        const id = await runtime.chain.client.readContract({
          address: runtime.chain.deployment.grading,
          abi: portalGradingAbi,
          functionName: "historyAt",
          args: [tokenId, count - 1n]
        });
        if (await runtime.chain.matched(id))
          body.attributes = [
            ...(body.attributes ?? []),
            { trait_type: "Portal match", value: "Matched" },
            { trait_type: "Border", value: "Fused holo" }
          ];
      }
    }
    c.res = json(body);
  });
  router.get("/v1/portals/health", async () => {
    const health = await portalHealth(await get());
    return json(health, health.ready ? 200 : 503);
  });
  router.get("/v1/portals/competitions", async (c) => {
    const before = c.req.query("before")
      ? BigInt(uint.parse(c.req.query("before")))
      : undefined;
    if (before === 0n)
      throw new PortalUserError("Invalid competition page.", 400);
    const { batches: all, ...snapshot } = await indexedCompetitions(
      await get()
    );
    const eligible =
      before === undefined
        ? all
        : all.filter((batch) => BigInt(batch.id) < before);
    const batches = eligible.slice(0, 6);
    return json({
      ...snapshot,
      batches: batches.map(({ entries, ...batch }) => batch),
      nextBefore: eligible.length > batches.length ? batches.at(-1)!.id : null
    });
  });
  router.get("/v1/portals/competitions/:id", async (c) => {
    const id = uint.parse(c.req.param("id"));
    const { batches, ...snapshot } = await indexedCompetitions(await get());
    const batch = batches.find((batch) => batch.id === id);
    if (!batch) throw new PortalUserError("Competition not found.", 404);
    const { entries, ...summary } = batch;
    return json({ ...snapshot, batch: summary });
  });
  router.get("/v1/portals/competitions/:id/entries", async (c) => {
    const id = uint.parse(c.req.param("id"));
    const { batches, ...snapshot } = await indexedCompetitions(await get());
    const batch = batches.find((batch) => batch.id === id);
    if (!batch) throw new PortalUserError("Competition not found.", 404);
    if (!batch.entries)
      throw new PortalUserError(
        "Competition entries are being indexed. Please try again shortly.",
        503
      );
    return json({ ...snapshot, batch });
  });
  router.get("/v1/portals", async (c) => {
    const roundId = uint64.optional().parse(c.req.query("roundId"));
    if (!enabled()) return json({ enabled: false });
    try {
      const runtime = await get();
      const status = await indexedPortalStatus(
        runtime,
        roundId === undefined ? undefined : BigInt(roundId)
      );
      return json({
        enabled: true,
        ...status
      });
    } catch (error) {
      if (error instanceof PortalUserError) throw error;
      return json(
        { error: "Portals are temporarily unavailable. Please try again." },
        503
      );
    }
  });
  router.get("/v1/portals/quote", async (c) => {
    const tokenId = uint.parse(c.req.query("tokenId"));
    const owner = address.parse(c.req.query("owner"));
    const runtime = await get();
    const roundId = uint64.optional().parse(c.req.query("roundId"));
    const quote = await runtime.chain.quote(
      BigInt(tokenId),
      owner as Address,
      roundId === undefined ? undefined : BigInt(roundId)
    );
    const readiness = await portalReadiness(runtime, quote);
    if (readiness.indexing)
      throw new PortalUserError(
        "Portal updates are being indexed. Please wait before reviewing a new spell.",
        503
      );
    return json({ ...quote, ...readiness });
  });
  router.post("/v1/portals/spells", async (c) => {
    const data = upload.parse(await c.req.json());
    const { chain, store, intake } = await get();
    if (data.admissionHash && (data.requestId || !intake))
      throw new PortalUserError(
        "Private spell acknowledgements are unavailable. Please try again later.",
        503
      );
    const now = Number((await chain.client.getBlock()).timestamp);
    const expires = Number(data.expiresAt);
    if (expires <= now || expires > now + 900)
      throw new PortalUserError(
        "The spell signature expired. Please sign again."
      );
    const input = {
      chainId: chain.deployment.chainId,
      grading: chain.deployment.grading,
      submitter: data.submitter as Address,
      tokenId: BigInt(data.tokenId),
      artVersion: BigInt(data.artVersion),
      nonce: BigInt(data.nonce),
      spell: data.spell,
      salt: data.salt as Hex
    };
    const commitment = portalSpellCommitment(input);
    const signed = portalSpellSigningData(input, BigInt(data.expiresAt));
    if (
      !(await chain.client.verifyTypedData({
        address: input.submitter,
        ...signed,
        signature: data.signature as Hex
      }))
    )
      throw new PortalUserError("Invalid spell signature.");
    if (data.requestId) {
      const request = await chain.request(BigInt(data.requestId));
      if (
        request.submitter.toLowerCase() !== data.submitter.toLowerCase() ||
        request.spellCommitment !== commitment
      )
        throw new PortalUserError(
          "The spell does not match the accepted request."
        );
    } else {
      const [owner, nonce] = await Promise.all([
        chain.owner(input.tokenId),
        chain.nonce(input.submitter)
      ]);
      if (
        owner.toLowerCase() !== data.submitter.toLowerCase() ||
        nonce !== input.nonce
      )
        throw new PortalUserError(
          "Card ownership or spell nonce changed. Please prepare the spell again."
        );
    }
    await store.saveSpell({
      commitment,
      submitter: data.submitter.toLowerCase(),
      tokenId: data.tokenId,
      artVersion: data.artVersion,
      nonce: data.nonce,
      spell: data.spell,
      salt: data.salt
    });
    const receipt = data.admissionHash
      ? await intake!.issue(chain, store, {
          ...input,
          commitment,
          expiresAt: BigInt(data.expiresAt),
          admissionHash: data.admissionHash as Hex,
          roundId: data.roundId === undefined ? undefined : BigInt(data.roundId)
        })
      : undefined;
    return json({ commitment, ...(receipt ? { receipt } : {}) });
  });
  router.post("/v1/portals/authors/link", async (c) => {
    const data = z
      .object({
        left: address,
        right: address,
        leftSignature: signature,
        rightSignature: signature
      })
      .strict()
      .parse(await c.req.json());
    const { chain, store } = await get();
    const signed = portalAuthorLinkSigningData(
      chain.deployment.chainId,
      chain.deployment.grading,
      data.left as Address,
      data.right as Address
    );
    if (signed.message.left === signed.message.right)
      throw new PortalUserError("Choose two different wallets.");
    const ordered =
      data.left.toLowerCase() === signed.message.left.toLowerCase();
    const leftSignature = ordered ? data.leftSignature : data.rightSignature;
    const rightSignature = ordered ? data.rightSignature : data.leftSignature;
    const valid = await Promise.all([
      chain.client.verifyTypedData({
        address: signed.message.left,
        ...signed,
        signature: leftSignature as Hex
      }),
      chain.client.verifyTypedData({
        address: signed.message.right,
        ...signed,
        signature: rightSignature as Hex
      })
    ]);
    if (valid.some((v) => !v))
      throw new PortalUserError("Both wallets must sign the author link.");
    await store.linkAuthors(
      signed.message.left,
      signed.message.right,
      leftSignature,
      rightSignature
    );
    return json({ linked: true });
  });
  router.get("/v1/portals/cards/:file", async (c) => {
    const file = c.req.param("file");
    const match = /^(0|[1-9][0-9]{0,77})(\.json)?$/.exec(file);
    if (!match) throw new PortalUserError("Invalid card ID.");
    const runtime = await get();
    const { chain } = runtime;
    const token = BigInt(uint.parse(match[1]));
    const before = c.req.query("before");
    const card = await chain.card(
      token,
      before ? BigInt(uint.parse(before)) : undefined,
      match[2] ? 1 : 10
    );
    const published = await publicPortalCard(runtime, card);
    if (!match[2])
      return json({
        ...published,
        processing: await portalProcessing(
          runtime,
          card,
          [...card.history]
            .reverse()
            .find(
              (attempt) =>
                !published.history.some((ready) => ready.id === attempt.id)
            )?.id
        ).catch(() => null)
      });
    await requireCardOwner(chain, token, card.asOfBlock);
    if (card.historyCount === 0n && card.evolution?.history.finish) {
      const controller = await chain.client.readContract({
        address: chain.deployment.cards,
        abi: evolutionCardsAbi,
        functionName: "evolutionController"
      });
      const uri = await chain.client.readContract({
        address: controller,
        abi: parseAbi(["function metadataURI(uint256) view returns (string)"]),
        functionName: "metadataURI",
        args: [token],
        blockNumber: card.asOfBlock
      });
      const prefix = `${runtime.assets.origin}/v1/evolution/assets/`;
      const file = uri.startsWith(prefix)
        ? /^([0-9a-f]{64})\.json$/.exec(uri.slice(prefix.length))
        : null;
      if (!file)
        throw new PortalUserError("Evolution metadata is unavailable.", 503);
      const metadata = JSON.parse(
        (await runtime.assets.read(file[1], "json")).toString()
      );
      const [artwork, version] = await chain.input(token, card.asOfBlock);
      if (metadata.image !== artwork.uri)
        throw new PortalUserError("Evolution artwork changed.", 503);
      return json({
        ...metadata,
        evolution: card.evolution,
        yunipals: {
          ...metadata.yunipals,
          version,
          historyCount: card.historyCount,
          artworkHash: artwork.hash,
          rawArtworkURI: artwork.uri
        }
      });
    }
    if (card.evolution?.history.level) {
      const [artwork, version] = await chain.input(token, card.asOfBlock);
      const latest = card.history[card.history.length - 1];
      const display = published.publication.find(
        (row) => row.requestId === latest?.id.toString()
      );
      if (card.historyCount > 0n && !display)
        throw new PortalUserError("The grade is being published.", 503);
      return json({
        name: `${display?.result.slab.cardName ?? (card.evolution.history.level === 3 ? "Yunipal Singularity" : "Yunipal Fusion")} #${token}`,
        description:
          "A fused Yunipals TCG card with immutable source ancestry and ordered serum history.",
        image: display?.result.slab.uri ?? artwork.uri,
        attributes: [
          {
            trait_type: "Card kind",
            value: card.evolution.history.level === 3 ? "Singularity" : "Fusion"
          },
          { trait_type: "Fusion level", value: card.evolution.history.level },
          {
            trait_type: "Finish",
            value: cardFinishes[card.evolution.history.finish]
          },
          {
            trait_type: "Presence",
            value: serumPresences[card.evolution.history.presence]
          },
          ...(latest
            ? ["Creativity", "Harmony", "Craft", "Impact"].map((name, i) => ({
                trait_type: name,
                value: latest.result.scores[i]
              }))
            : [])
        ],
        evolution: card.evolution,
        yunipals: {
          version,
          historyCount: card.historyCount,
          artworkHash: artwork.hash,
          rawArtworkURI: artwork.uri,
          slab: display?.result.slab ?? null
        }
      });
    }
    const [sequence, mintedAt, known] = card.facts;
    if (!known)
      throw new PortalUserError("Card metadata is being prepared.", 503);
    const [packId, originalId, variantId, traits, original] = card.provenance;
    const origin = await chain.client.readContract({
      address: chain.deployment.cards,
      abi: portalCardAbi,
      functionName: "cardFacts",
      args: [originalId],
      blockNumber: card.asOfBlock
    });
    if (!origin[2])
      throw new PortalUserError(
        "Original card metadata is being prepared.",
        503
      );
    const [artwork, version] = await chain.input(token, card.asOfBlock);
    const latest = card.history[card.history.length - 1];
    const display = published.publication.find(
      (row) => row.requestId === latest?.id.toString()
    );
    if (
      card.historyCount > 0n &&
      (!display || display.result.slab.version !== version.toString())
    )
      throw new PortalUserError(
        "The graded card is being indexed and published. Please try again shortly.",
        503
      );
    return json({
      name: `${display?.result.slab.cardName ?? portalTypeNames[traits.monsterType - 1] ?? "Yunipal"} #${token}`,
      description:
        "A Yunipals TCG card with onchain traits and artwork history.",
      image: display?.result.slab.uri ?? artwork.uri,
      attributes: [
        { trait_type: "Type", value: portalTypeNames[traits.monsterType - 1] },
        { trait_type: "Color", value: portalColorNames[traits.color - 1] },
        { trait_type: "Horn", value: traits.horn === 2 ? "Diamond" : "Spiral" },
        { trait_type: "Glitter", value: traits.glitter === 1 ? "Yes" : "No" },
        { trait_type: "Original", value: original ? "Yes" : "No" },
        ...(card.evolution
          ? [
              {
                trait_type: "Finish",
                value: cardFinishes[card.evolution.history.finish]
              },
              {
                trait_type: "Presence",
                value: serumPresences[card.evolution.history.presence]
              }
            ]
          : []),
        { trait_type: "Sequence", display_type: "number", value: sequence },
        { trait_type: "Born", display_type: "date", value: Number(mintedAt) },
        {
          trait_type: "Birth day",
          display_type: "number",
          value: Number((mintedAt - origin[1]) / 86400n)
        },
        ...(latest
          ? ["Creativity", "Harmony", "Craft", "Impact"].map((label, i) => ({
              trait_type: label,
              display_type: "number",
              value: latest.result.scores[i]
            }))
          : [])
      ],
      evolution: card.evolution,
      yunipals: {
        packTypeId: packId,
        originalId,
        variantId,
        version,
        pendingRequest: card.pending,
        artworkHash: artwork.hash,
        rawArtworkURI: artwork.uri,
        slab: display?.result.slab ?? null,
        historyCount: card.historyCount,
        latestRequest: latest?.id ?? null,
        grader: latest?.grader ?? null,
        reportURI: latest?.result.reportURI ?? null,
        reportHash: latest?.result.reportHash ?? null,
        copied: latest?.result.copied ?? false
      }
    });
  });
  router.get("/v1/portals/assets/:file", async (c) => {
    const match = /^([0-9a-f]{64})\.(png|json|webp|thumb-v1\.png)$/.exec(
      c.req.param("file")
    );
    if (!match) throw new PortalUserError("Invalid asset reference.", 404);
    if (match[2] !== "json") {
      const { store, assets } = await getArtifacts();
      // Publication is the release boundary. Never serve a guessed draft hash.
      if (!(await store.isPublishedArtifact(match[1])))
        throw new PortalUserError("Asset not found.", 404);
      let bytes: Buffer;
      try {
        bytes =
          match[2] === "thumb-v1.png"
            ? await assets.thumbnail(match[1])
            : await assets.readPublished(match[1], match[2] as "png" | "webp");
      } catch (error) {
        if (
          error instanceof Error &&
          "code" in error &&
          error.code === "ENOENT"
        )
          throw new PortalUserError("Asset not found.", 404);
        throw error;
      }
      return new Response(Uint8Array.from(bytes), {
        headers: {
          "Content-Type": match[2] === "webp" ? "image/webp" : "image/png",
          "Cache-Control": "public, max-age=31536000, immutable",
          ETag: `"${c.req.param("file")}"`,
          "X-Content-Type-Options": "nosniff"
        }
      });
    }
    const runtime = await get();
    const { store, assets, chain } = runtime;
    let published = await publishedPortalArtifact(runtime, match[1]);
    if (!published && match[2] === "json") {
      const rows = await store.db.query<{ pool: Address; batch: string }>(
        "SELECT pool,batch_id::text AS batch FROM portal_v4_theme_job WHERE deployment=$1 AND progress->'artifact'->>'hash'=$2 LIMIT 1",
        [store.deployment, `0x${match[1]}`]
      );
      const row = rows.rows[0];
      if (row) {
        const head = await chain.client.getBlockNumber();
        const confirmations = BigInt(process.env.PORTALS_CONFIRMATIONS ?? "12");
        const cursor = await runtime.ledger.cursor();
        if (
          cursor &&
          head >= confirmations &&
          (await chain.client.getBlock({ blockNumber: BigInt(cursor.block) }))
            .hash === cursor.hash
        ) {
          const safe =
            head - confirmations < BigInt(cursor.block)
              ? head - confirmations
              : BigInt(cursor.block);
          const theme = await chain.client.readContract({
            address: row.pool,
            abi: portalCompetitionAbi,
            functionName: "getTheme",
            args: [BigInt(row.batch)],
            blockNumber: safe
          });
          const indexed = await runtime.ledger.db.query(
            "SELECT 1 FROM portal_v5_state WHERE deployment=$1 AND source=$2 AND component='theme' AND entity_id=$3 AND value->>'themeHash'=$4 AND block_number<=$5",
            [
              runtime.ledger.deployment,
              row.pool.toLowerCase(),
              row.batch,
              theme.hash,
              safe.toString()
            ]
          );
          published =
            theme.artifactHash === `0x${match[1]}` &&
            indexed.rows.length === 1 &&
            (await runtime.ledger.cursor())?.generation === cursor.generation &&
            (await chain.client.getBlock({ blockNumber: BigInt(cursor.block) }))
              .hash === cursor.hash;
        }
      }
    }
    if (!published) throw new PortalUserError("Asset not found.", 404);
    const bytes = await assets.read(match[1], "json");
    return new Response(Uint8Array.from(bytes), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff"
      }
    });
  });
  app.route("/", router);
}
