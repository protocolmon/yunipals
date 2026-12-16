import assert from "node:assert/strict";
import { test } from "node:test";

import { normalizeCollectorRarityRange } from "@/lib/collector";
import type { CollectionFilters } from "@/lib/collectionBrowserFilters";
import {
  availableFlags,
  marketLabel,
  RARITY_LEVELS,
  selectedLevel,
  startFilters,
  toggleFlag
} from "./model";
import {
  chainPossible,
  clashes,
  clashSentences,
  narrowedBy,
  valuePossible
} from "./rules";

function pick(
  traits: Record<string, string[]>,
  chains: CollectionFilters["chains"] = []
): CollectionFilters {
  return { ...startFilters(), traits, chains };
}

test("nothing is ruled out before anything is chosen", () => {
  const filters = pick({});
  assert.equal(valuePossible(filters, "Horn", "Normal"), true);
  assert.equal(valuePossible(filters, "Type", "Ghost Unidragon"), true);
  assert.equal(chainPossible(filters, "solana"), true);
});

test("a Ghost Type offers the ten Horns and the Ghost Backgrounds", () => {
  const filters = pick({ Type: ["Ghost Unidragon"] });
  assert.equal(valuePossible(filters, "Horn", "Golden Horn"), true);
  // Stated: every Ghost Type can have all ten, seen yet or not.
  assert.equal(valuePossible(filters, "Horn", "Diamond Spear"), true);
  assert.equal(valuePossible(filters, "Horn", "Normal"), false);
  assert.equal(valuePossible(filters, "Background", "Ghostland"), true);
  assert.equal(valuePossible(filters, "Background", "Grassland"), false);
  assert.equal(valuePossible(filters, "Glitter", "Gold Glitter"), false);
});

test("every Fusion Type can have all ten Horns and five Backgrounds", () => {
  const filters = pick({ Type: ["Rainbow Unidragon"] });
  assert.equal(valuePossible(filters, "Horn", "Diamond Spear"), true);
  assert.equal(valuePossible(filters, "Background", "Haunted Hills"), true);
  assert.equal(valuePossible(filters, "Background", "Ghostland"), false);
});

test("a value narrows the Types too", () => {
  const sapphire = pick({ Glitter: ["Sapphire Field"] });
  assert.equal(valuePossible(sapphire, "Type", "Exodonkey"), true);
  assert.equal(valuePossible(sapphire, "Type", "Unidonkey"), false);
  const baby = pick({ Horn: ["Baby Horn"] });
  assert.equal(valuePossible(baby, "Type", "Baby Unichick"), true);
  assert.equal(valuePossible(baby, "Type", "Unidragon"), false);
});

test("values within a trait are alternatives", () => {
  const filters = pick({ Type: ["Ghost Unidragon", "Unidragon"] });
  assert.equal(valuePossible(filters, "Horn", "Normal"), true);
  assert.equal(valuePossible(filters, "Background", "Ghostland"), true);
});

test("chains narrow the Types and the Types narrow the chains", () => {
  const exo = pick({ Type: ["Exodonkey"] });
  assert.equal(chainPossible(exo, "solana"), true);
  assert.equal(chainPossible(exo, "ethereum"), false);
  const polygon = pick({}, ["polygon"]);
  assert.equal(valuePossible(polygon, "Type", "Crystal Unichick"), false);
});

test("a clash marks both chips and names the other choice", () => {
  const found = clashes(pick({ Type: ["Ghost Unidragon"], Horn: ["Normal"] }));
  const blame = (key: string) =>
    found.find((clash) => clash.chip.key === key)?.with?.label;
  assert.equal(blame("trait:Horn:Normal"), "Ghost Unidragon");
  assert.equal(blame("trait:Type:Ghost Unidragon"), "Horn: Normal");
  assert.deepEqual(clashSentences(found), [
    "Ghost Unidragon can’t go with Horn: Normal"
  ]);
  assert.equal(
    clashes(pick({ Type: ["Ghost Unidragon"], Horn: ["Golden Horn"] })).length,
    0
  );
});

test("only rules-known choices are named as narrowing a list", () => {
  const filters = {
    ...pick({ Type: ["Ghost Unidragon"] }),
    sale: "listed" as const,
    rarityMin: "1000",
    excludedChains: ["base" as const]
  };
  assert.equal(narrowedBy(filters, "Horn"), "Ghost Unidragon");
  assert.equal(clashes(filters).length, 0);
});

test("level presets exclude the next tier without dropping decimal scores", () => {
  for (const [index, level] of RARITY_LEVELS.entries()) {
    const range = normalizeCollectorRarityRange(
      level.min ? String(level.min) : "",
      level.max ?? ""
    );
    assert.equal(selectedLevel({ ...startFilters(), ...range }), level);
    if (!index) continue;
    const threshold = RARITY_LEVELS[index - 1].min;
    assert.throws(() =>
      normalizeCollectorRarityRange(String(threshold), range.rarityMax)
    );
    assert.doesNotThrow(() =>
      normalizeCollectorRarityRange(
        `${threshold - 1}.999999999999999`,
        range.rarityMax
      )
    );
    assert.equal(
      selectedLevel({
        ...startFilters(),
        ...range,
        rarityMax: String(threshold)
      }),
      undefined
    );
  }
});

test("Special uses the indexed trait and can be cleared independently", () => {
  const facets = [
    {
      kind: "categorical" as const,
      traitType: "Special",
      values: [{ value: "Yes", count: 2 }]
    }
  ];
  const [special] = availableFlags(facets);
  const current = pick({ Color: ["Red"] });
  const next = toggleFlag(special, current, facets);
  assert.deepEqual(next.traits.Special, ["Yes"]);
  assert.deepEqual(toggleFlag(special, next, facets).traits, current.traits);
});

test("a price range open at one end says so", () => {
  const eth = {
    ...startFilters(),
    sale: "listed" as const,
    currency: "native" as const,
    chains: ["ethereum" as const],
    marketReturnChains: ["ethereum" as const, "solana" as const]
  };
  const label = (priceMin: string, priceMax: string) =>
    marketLabel({ ...eth, priceMin, priceMax });
  assert.equal(label("0", ""), "For sale · From 0 ETH on Ethereum");
  assert.equal(label("", "0.07"), "For sale · Up to 0.07 ETH on Ethereum");
  assert.equal(label("0.05", "0.5"), "For sale · 0.05–0.5 ETH on Ethereum");
  assert.equal(label("", ""), "For sale · ETH on Ethereum");
});
