import { describe, it, expect } from "vitest";
import { keccak256, toHex, hashTypedData, recoverTypedDataAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { renderAsync } from "@resvg/resvg-js";
import {
  giftClaimSigningData,
  giftOpenSigningData,
  giftLinkLifetime
} from "@protopals/yunipals-market-core/gradingGifts";
import {
  renderPortalMatchArtwork,
  renderPromoArtwork,
  renderPortalSlab
} from "@protopals/yunipals-market-core/portalSlab";
const escrow = "0x1111111111111111111111111111111111111111",
  recipient = "0x2222222222222222222222222222222222222222";
const claim = {
  chainId: 8453,
  escrow,
  giftId: 1n,
  version: 3n,
  recipient,
  open: false,
  deadline: 1500n
} as const;
describe("gift authorizations", () => {
  it("binds every bearer claim to its exact chain, escrow, gift, version, recipient, action and deadline", async () => {
    const account = privateKeyToAccount(
      keccak256(toHex("synthetic gift test key"))
    );
    const signing = giftClaimSigningData(claim),
      signature = await account.signTypedData(signing);
    expect(await recoverTypedDataAddress({ ...signing, signature })).toBe(
      account.address
    );
    for (const change of [
      { chainId: 1 },
      { escrow: recipient },
      { giftId: 2n },
      { version: 4n },
      { recipient: escrow },
      { open: true },
      { deadline: 1501n }
    ] as const) {
      expect(
        hashTypedData(giftClaimSigningData({ ...claim, ...change }))
      ).not.toBe(hashTypedData(signing));
    }
    expect(giftLinkLifetime).toBe(31536000);
  });
  it("invalidates an owner opening signature when the transfer nonce changes", () => {
    const args = {
      chainId: 8453,
      gifts: escrow,
      giftId: 1n,
      owner: recipient,
      recipient,
      nonce: 1n,
      deadline: 1500n
    } as const;
    expect(hashTypedData(giftOpenSigningData(args))).not.toBe(
      hashTypedData(giftOpenSigningData({ ...args, nonce: 2n }))
    );
  });
});
describe("exported match and promo artwork", () => {
  it("uses deterministic translucent edge layers and an independent PROMO mark", async () => {
    const png = await renderAsync(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536"><rect width="1024" height="1536" fill="#090612"/></svg>'
    );
    const uri = `data:image/png;base64,${Buffer.from(png.asPng()).toString("base64")}`;
    const source = renderPortalMatchArtwork(uri);
    expect(source).toBe(renderPortalMatchArtwork(uri));
    expect(source).toContain('fill="none"');
    expect(source).toContain('opacity=".55"');
    const fused = await renderAsync(source);
    expect([fused.width, fused.height]).toEqual([1024, 1536]);
    const promo = await renderAsync(renderPromoArtwork(uri, false));
    expect([promo.width, promo.height]).toEqual([1024, 1536]);
    const args = {
      kindId: "1",
      tokenId: "1",
      title: "Fixture preview",
      imageURI: uri,
      scores: { creativity: 80, harmony: 80, craft: 80, impact: 80 }
    };
    expect(renderPortalSlab(args)).not.toContain("PORTAL MATCH");
    expect(renderPortalSlab({ ...args, portalMatch: true })).toContain(
      "PORTAL MATCH"
    );
  });
  it("rejects active source image payloads", () => {
    expect(() => renderPortalMatchArtwork("javascript:alert(1)")).toThrow();
    expect(() =>
      renderPromoArtwork("data:image/svg+xml,<svg/>", false)
    ).toThrow();
  });
});
