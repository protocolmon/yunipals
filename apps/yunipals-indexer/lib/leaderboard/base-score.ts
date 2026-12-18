import { z } from "zod";

import {
  BaseChallenges,
  rainbowColors,
  rainbowTypes
} from "./base-score-challenges.js";

export const variantTraits = [
  "Type",
  "Horn",
  "Color",
  "Glitter",
  "Background",
  "Celestial",
  "Special",
  "Variant",
  "Sound",
  "Edition",
  "Series",
  "First Edition"
];
const fusionHorn = z.enum([
  "Candy Cane",
  "Diamond Spear",
  "Dragon Claw",
  "Golden Horn",
  "Ivory Fang",
  "Shadow Branch",
  "Silver Claw",
  "Silver Edge",
  "Spiral Horn",
  "Wicked Spear"
]);
const fusionFinish = z.enum(["None", "Glitter", "Rainbow Glitter"]);
type Fusion = {
  species: string;
  horn: string;
  color: string;
  glitter: string;
  copies: number;
  family: { supply: number };
};

type Variant = {
  rarity: number;
  section?: string;
  fusion?: Fusion;
};

class Wallet {
  tokens = 0;
  readonly types = new Set<string>();
  readonly best = new Map<string, Variant>();
  readonly challenges = new BaseChallenges();
  specials = 0;
  glitters = 0;

  add(traits: Record<string, string>, rarity: number, fusion?: Fusion) {
    const key = JSON.stringify(variantTraits.map((name) => traits[name]));
    const previous = this.best.get(key);
    if (previous === undefined) {
      this.types.add(traits.Type);
      const section = this.challenges.add(traits);
      this.best.set(key, { rarity, section, fusion });
      if (traits.Special === "Yes") this.specials++;
      if (traits.Glitter && traits.Glitter !== "None") this.glitters++;
    } else if (rarity > previous.rarity) {
      previous.rarity = rarity;
    }
  }
}

// Count all live copies before wallet deduplication. Never use wallet count
// as a proxy for supply, or a transfer could change everyone's bonus.
class Supply {
  private readonly families = new Map<string, Fusion["family"]>();
  private readonly variants = new Map<string, Fusion>();
  total = 0;

  add(traits: Record<string, string>, copies: number) {
    const { Type: species, Color: color } = traits;
    const isFusion = rainbowTypes.has(species);
    if (isFusion !== rainbowColors.includes(color))
      throw new Error("Inconsistent Rainbow attributes");
    if (!isFusion) return;
    const horn = fusionHorn.parse(traits.Horn);
    const glitter = fusionFinish.parse(traits.Glitter);
    const familyKey = JSON.stringify([color, glitter]);
    const key = JSON.stringify([color, glitter, species, horn]);
    let variant = this.variants.get(key);
    if (!variant) {
      const family = this.families.get(familyKey) ?? { supply: 0 };
      this.families.set(familyKey, family);
      variant = { species, horn, color, glitter, copies: 0, family };
      this.variants.set(key, variant);
    }
    this.total += copies;
    variant.copies += copies;
    variant.family.supply += copies;
    return variant;
  }
}

const rarityPoints = (rarity: number) => 25 * Math.sqrt(rarity);
const round = (score: number) => Math.round(score * 1e4) / 1e4;

export function rankScores<T extends { owner: string; score: number }>(
  rows: T[]
) {
  rows.sort((a, b) => b.score - a.score || a.owner.localeCompare(b.owner));
  let rank = 0;
  return rows.map((row, i) => {
    if (rows[i - 1]?.score !== row.score) rank++;
    return { rank, ...row };
  });
}

// Read supply only after every wallet has contributed all circulating copies.
function scoreWallet(owner: string, wallet: Wallet, fusionCap: number) {
  const { slots, sets } = wallet.challenges.completed();
  const sections = new Map(sets.map((name) => [name, 0]));
  const fusions = [];
  let rarity = 0;
  let fusionExtra = 0;
  for (const variant of wallet.best.values()) {
    const { section, fusion } = variant;
    rarity += variant.rarity;
    if (section && sections.has(section))
      sections.set(section, sections.get(section)! + variant.rarity);
    if (!fusion) continue;
    const { family, copies, ...traits } = fusion;
    const fraction = Math.sqrt(10 / (Math.max(10, family.supply) * copies));
    const multiplier = 2 * (1 + fraction);
    // Original RP is already in rarity. Only add the premium.
    fusionExtra += variant.rarity * (multiplier - 1);
    fusions.push({
      ...traits,
      copies,
      familySupply: family.supply,
      fraction,
      rarity: variant.rarity,
      multiplier
    });
  }

  const base =
    rarityPoints(rarity) +
    50 * Math.sqrt(wallet.best.size) +
    500 * wallet.types.size +
    750 * Math.sqrt(wallet.specials) +
    250 * Math.sqrt(wallet.glitters);
  const setBonus = 25 * slots;
  // The set boost uses original variant RP, including any qualifying Fusion,
  // without compounding its multiplier. Cap the combined score gain once.
  const sectionRarity = [...sections.values()].reduce((sum, r) => sum + r, 0);
  const adjusted = rarity + 0.05 * sectionRarity;
  const sectionBonus = rarityPoints(adjusted) - rarityPoints(rarity);
  const potential =
    rarityPoints(adjusted + fusionExtra) - rarityPoints(adjusted);
  const fusionBonus = Math.min(fusionCap, potential);
  const subtotal = base + setBonus + sectionBonus;
  return {
    owner,
    tokens: wallet.tokens,
    score: round(subtotal + fusionBonus),
    base,
    variants: wallet.best.size,
    rarity,
    slots,
    sets,
    setBonus,
    sections: Object.fromEntries(sections),
    sectionRarity,
    sectionBonus,
    fusions,
    fusionExtra,
    potential,
    fusionBonus,
    uncappedScore: round(subtotal + potential)
  };
}

// The refresh groups identical traits per owner in SQL. The offline replay
// supplies the same input one token at a time.
export class BaseScoreSnapshot {
  private readonly wallets = new Map<string, Wallet>();
  private readonly supply = new Supply();

  get fusionCount() {
    return this.supply.total;
  }

  add(
    owner: string,
    traits: Record<string, string>,
    rarity: number,
    copies = 1
  ) {
    if (
      !traits?.Type ||
      !Number.isFinite(rarity) ||
      rarity < 0 ||
      !Number.isSafeInteger(copies) ||
      copies < 1
    )
      throw new Error("Incomplete Base Score input");
    let wallet = this.wallets.get(owner);
    if (!wallet) {
      wallet = new Wallet();
      this.wallets.set(owner, wallet);
    }
    const fusion = this.supply.add(traits, copies);
    wallet.tokens += copies;
    wallet.add(traits, rarity, fusion);
  }

  scores(fusionCap = 10_000) {
    if (!Number.isSafeInteger(fusionCap) || fusionCap < 0)
      throw new Error("Expected a nonnegative integer Fusion cap");
    return rankScores(
      [...this.wallets].map(([owner, wallet]) =>
        scoreWallet(owner, wallet, fusionCap)
      )
    );
  }
}
