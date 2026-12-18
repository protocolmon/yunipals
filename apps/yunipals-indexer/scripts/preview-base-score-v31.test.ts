import { describe, expect, it } from "vitest";

import { previewBaseScore } from "./preview-base-score-v3.js";
import { previewBaseScoreV31 } from "./preview-base-score-v31.js";

const owner = "0x" + "a".repeat(40);
const other = "0x" + "b".repeat(40);
const rainbow = {
  Type: "Rainbow Unisheep",
  Horn: "Silver Edge",
  Color: "Dark Rainbow",
  Glitter: "Rainbow Glitter"
};
function token(
  traits: Record<string, string> = rainbow,
  rarity: number | null = 100,
  address = owner
) {
  return { traits, rarity, owner: address };
}
function snapshot(tokens: ReturnType<typeof token>[], fusions = tokens.length) {
  return [
    {
      collection: "base",
      tokens: tokens.length,
      wallets: new Set(tokens.map((t) => t.owner)).size,
      fusions
    },
    ...tokens.map((t, i) => ({ tokenId: String(i), ...t }))
  ].map((row) => JSON.stringify(row));
}

describe("offline Base Score v3.1 replay", () => {
  it("replaces the flat bonus and multiplies only the Fusion's retained RP", async () => {
    const input = snapshot(
      [token(), token({ Type: "Rainbow Portal" }, 300)],
      1
    );
    const [v3] = await previewBaseScore(input);
    const [row] = await previewBaseScoreV31(input);
    expect(row.v3Score).toBe(v3.score);
    expect(row.fusions).toMatchObject([
      { multiplier: 4, copies: 1, familySupply: 1 }
    ]);
    expect(row.fusionExtra).toBe(300);
    expect(row.fusionBonus).toBeCloseTo(25 * (Math.sqrt(700) - 20));
    expect(row.score).toBeCloseTo(v3.base + row.fusionBonus, 4);
  });

  it("counts every copy globally but only the best identical variant in each wallet", async () => {
    const tokens = [
      token(),
      token(rainbow, 200),
      token({ ...rainbow, Background: "Grassland" }, 100, other),
      token(rainbow, 50, other)
    ];
    const rows = await previewBaseScoreV31(snapshot(tokens));
    const mine = rows.find((row) => row.owner === owner)!;
    expect(mine.fusions).toMatchObject([
      { rarity: 200, copies: 4, familySupply: 4, multiplier: 3 }
    ]);
    expect(mine.fusionExtra).toBe(400);
    expect(rows.find((row) => row.owner === other)?.fusionExtra).toBe(300);
    expect(
      (await previewBaseScoreV31(snapshot(tokens.reverse()))).map(
        (r) => r.score
      )
    ).toEqual(rows.map((r) => r.score));
  });

  it("scales the second factor by finish supply and keeps different finishes separate", async () => {
    const tokens = [
      token(),
      ...Array.from({ length: 39 }, () =>
        token({ ...rainbow, Horn: "Silver Claw" }, 1, other)
      ),
      token({ ...rainbow, Glitter: "None" }, 1, other)
    ];
    const mine = (await previewBaseScoreV31(snapshot(tokens))).find(
      (r) => r.owner === owner
    )!;
    expect(mine.fusions).toMatchObject([
      { multiplier: 3, familySupply: 40, copies: 1 }
    ]);
  });

  it("awards 5% on original rarity only within each completed section", async () => {
    const tokens = ["Green", "Red", "Blue", "Yellow", "Purple", "Black"].map(
      (Color) => token({ Type: "Unisheep", Color })
    );
    tokens.push(
      token({ ...rainbow, Color: "Light Rainbow" }),
      token(),
      token({ Type: "Unisheep", Color: "Red" }, 10),
      token({ Type: "Unisheep", Color: "Red", "First Edition": "Yes" }, 2000),
      token(
        { Type: "Unisheep", Color: "Green", Background: "Haunted Hills" },
        1000
      )
    );
    const [row] = await previewBaseScoreV31(snapshot(tokens, 2));
    expect(row.sections).toEqual({ "Genesis Unisheep": 800 });
    expect(row.sectionBonus).toBeCloseTo(
      25 * (Math.sqrt(3840) - Math.sqrt(3800))
    );
    expect(row.fusionExtra).toBe(600);
    expect(row.fusionBonus).toBeCloseTo(
      25 * (Math.sqrt(4440) - Math.sqrt(3840))
    );
  });

  it("caps the combined gain once per wallet after the square root", async () => {
    const input = snapshot([
      token(rainbow, 1_000_000),
      token({ ...rainbow, Horn: "Silver Claw" }, 1_000_000)
    ]);
    const [row] = await previewBaseScoreV31(input);
    const [zero] = await previewBaseScoreV31(input, 0);
    expect(row.fusionBonus).toBe(10000);
    expect(row.potential).toBeCloseTo(25 * Math.sqrt(2_000_000));
    expect(row.score - zero.score).toBeCloseTo(10000);
    expect(row.uncappedScore).toBe(zero.uncappedScore);
  });

  it("preserves v3 slot points on unscored sets and ranks ties densely", async () => {
    const babies = [
      "Baby Uniair",
      "Baby Unicursed",
      "Baby Unidonkey",
      "Baby Unisheep",
      "Baby Uniturtle",
      "Binance Baby Unidragon"
    ];
    const input = snapshot(
      [
        ...babies.map((Type) => token({ Type }, null)),
        token({ Type: "Uniair" }, 0, other),
        token({ Type: "Uniair" }, 0, "0x" + "c".repeat(40)),
        token({ Type: "Mysterious Egg" }, 100, "0x" + "d".repeat(40))
      ],
      0
    );
    const rows = await previewBaseScoreV31(input);
    expect(rows[0].score).toBe(rows[0].v3Score);
    expect(rows[0].sections).toEqual({ "Binance Babies": 0 });
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 3]);
  });

  it("rejects malformed supply and invalid caps", async () => {
    await expect(previewBaseScoreV31(snapshot([token()], 0))).rejects.toThrow(
      "mismatched"
    );
    await expect(previewBaseScoreV31(snapshot([token()]), -1)).rejects.toThrow(
      "cap"
    );
  });
});
