import { describe, expect, it } from "vitest";
import { previewBaseScore } from "./preview-base-score-v3.js";

const owner = "0x" + "a".repeat(40);
const other = "0x" + "b".repeat(40);
const fusion = {
  Type: "Rainbow Unisheep",
  Color: "Dark Rainbow",
  Glitter: "Rainbow Glitter",
  Horn: "Silver Edge"
};
function token(
  id: number,
  traits: Record<string, string> = fusion,
  address = owner,
  rarity: number | null = 100
) {
  return { tokenId: String(id), owner: address, rarity, traits };
}
function snapshot(tokens: ReturnType<typeof token>[], fusions = tokens.length) {
  const wallets = new Set(tokens.map((t) => t.owner.toLowerCase())).size;
  return [
    { collection: "base", tokens: tokens.length, wallets, fusions },
    ...tokens
  ].map((v) => JSON.stringify(v));
}

describe("offline Base Score v3 preview", () => {
  it("counts every copy in circulation and only the strongest bonus per wallet", async () => {
    const spare = { ...fusion, Horn: "Ivory Fang" };
    const tokens = [
      token(1),
      token(2, spare),
      token(3, spare),
      token(4, spare, other)
    ];
    const rows = await previewBaseScore(snapshot(tokens));
    expect(rows[0]).toMatchObject({
      owner,
      variants: 2,
      fusionBonus: 2500,
      fusion: { horn: "Silver Edge", copies: 1, familySupply: 4 }
    });
    expect(rows[1].fusionBonus).toBeCloseTo(2500 / Math.sqrt(3));
    expect(await previewBaseScore(snapshot(tokens.reverse()))).toEqual(rows);
  });

  it("keeps supply stable across transfers and ignores background, edition and serial in scarcity", async () => {
    const a = token(1),
      b = token(2, {
        ...fusion,
        Background: "Grassland",
        "First Edition": "Yes"
      });
    const [before] = await previewBaseScore(snapshot([a, b]));
    const after = await previewBaseScore(snapshot([a, { ...b, owner: other }]));
    expect(before.variants).toBe(2);
    expect(before.fusionBonus).toBeCloseTo(2500 / Math.sqrt(2));
    for (const row of after) expect(row.fusion).toEqual(before.fusion);
    const [afterBurn] = await previewBaseScore(snapshot([a]));
    expect(afterBurn.fusionBonus).toBe(2500);
  });

  it("discounts a unique variant in a common family and ignores other families", async () => {
    const tokens = [
      token(0),
      ...Array.from({ length: 39 }, (_, i) =>
        token(i + 1, { ...fusion, Type: "Rainbow Uniair" }, other)
      )
    ];
    tokens.push(token(40, { ...fusion, Glitter: "None" }, other));
    const rows = await previewBaseScore(snapshot(tokens), { fusionCap: 1500 });
    expect(rows.find((r) => r.owner === owner)?.fusionBonus).toBe(750);
    expect(rows.find((r) => r.owner === other)?.fusionBonus).toBe(1500);
    const off = await previewBaseScore(snapshot(tokens), { fusionCap: 0 });
    expect(off.every((r) => r.fusionBonus === 0)).toBe(true);
  });

  it("keeps the best copy, awards a completed color set once and separates editions", async () => {
    const colors = [
      "Green",
      "Red",
      "Blue",
      "Yellow",
      "Purple",
      "Black",
      "Light Rainbow",
      "Dark Rainbow"
    ];
    const tokens = colors.map((Color, i) =>
      token(i, { ...fusion, Type: i < 6 ? "Unisheep" : fusion.Type, Color })
    );
    tokens.push({
      ...tokens[0],
      tokenId: "8",
      rarity: 400,
      owner: "0x" + "A".repeat(40)
    });
    const [full] = await previewBaseScore(snapshot(tokens, 2));
    expect(full).toMatchObject({
      sets: ["Genesis Unisheep"],
      slots: 8,
      setBonus: 200,
      variants: 8,
      rarity: 1100
    });
    tokens[7].traits["First Edition"] = "Yes";
    expect((await previewBaseScore(snapshot(tokens, 2)))[0].slots).toBe(0);
  });

  it("counts unscored Binance Babies and excludes portals from Fusion bonuses", async () => {
    const types = [
      "Baby Uniair",
      "Baby Unicursed",
      "Baby Unidonkey",
      "Baby Unisheep",
      "Baby Uniturtle",
      "Binance Baby Unidragon",
      "Rainbow Portal"
    ];
    const [row] = await previewBaseScore(
      snapshot(
        types.map((Type, i) => token(i, { Type }, owner, null)),
        0
      )
    );
    expect(row).toMatchObject({
      sets: ["Binance Babies"],
      setBonus: 150,
      rarity: 0,
      fusion: null,
      fusionBonus: 0
    });
  });

  it("preserves dense ranks for equal scores", async () => {
    const tokens = [
      token(1),
      token(2, fusion, other),
      token(3, { Type: "Uniair" }, "0x" + "c".repeat(40))
    ];
    const rows = await previewBaseScore(snapshot(tokens, 2));
    expect(rows.map((r) => r.rank)).toEqual([1, 1, 2]);
  });

  it("rejects partial, malformed and double-counted input before producing results", async () => {
    const good = snapshot([token(1)]);
    await expect(previewBaseScore(good.slice(0, 1))).rejects.toThrow(
      "Incomplete"
    );
    await expect(previewBaseScore(snapshot([token(1)], 0))).rejects.toThrow(
      "mismatched"
    );
    await expect(
      previewBaseScore(snapshot([token(1), token(1, fusion, other)]))
    ).rejects.toThrow("Duplicate");
    await expect(
      previewBaseScore(snapshot([token(1, { ...fusion, Horn: "unavailable" })]))
    ).rejects.toThrow();
    await expect(
      previewBaseScore(snapshot([token(1, { Type: fusion.Type })]))
    ).rejects.toThrow("Inconsistent");
    await expect(previewBaseScore(good, { fusionCap: -1 })).rejects.toThrow();
    await expect(
      previewBaseScore([good[0].replace("base", "bnb"), good[1]])
    ).rejects.toThrow();
  });
});
