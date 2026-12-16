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

class Wallet {
  tokens = 0;
  readonly types = new Set<string>();
  readonly best = new Map<string, number>();
  readonly challenges = new BaseChallenges();
  readonly fusions = new Set<Fusion>();
  specials = 0;
  glitters = 0;

  add(traits: Record<string, string>, rarity: number) {
    const key = JSON.stringify(variantTraits.map((name) => traits[name]));
    const previous = this.best.get(key);
    if (previous === undefined) {
      this.types.add(traits.Type);
      this.challenges.add(traits);
      if (traits.Special === "Yes") this.specials++;
      if (traits.Glitter && traits.Glitter !== "None") this.glitters++;
    }
    if (previous === undefined || rarity > previous) this.best.set(key, rarity);
  }
}

// Count all live copies before wallet deduplication. Never use wallet count
// as a proxy for supply, or a transfer could change everyone's bonus.
class Supply {
  private readonly families = new Map<string, Fusion["family"]>();
  private readonly variants = new Map<string, Fusion>();
  total = 0;

  add(traits: Record<string, string>, wallet: Wallet, copies: number) {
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
    wallet.fusions.add(variant);
  }
}

function strongestFusion(fusions: Set<Fusion>) {
  // The ten-copy threshold limits the advantage of ultra-small families.
  // Break equal supply ties consistently for the explanation only.
  const cost = (f: Fusion) => Math.max(10, f.family.supply) * f.copies;
  const [best] = [...fusions].sort(
    (a, b) =>
      cost(a) - cost(b) ||
      a.species.localeCompare(b.species) ||
      a.horn.localeCompare(b.horn) ||
      a.color.localeCompare(b.color) ||
      a.glitter.localeCompare(b.glitter)
  );
  if (!best) return null;
  const { family, ...variant } = best;
  return {
    ...variant,
    familySupply: family.supply,
    fraction: Math.sqrt(10 / cost(best))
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
    this.supply.add(traits, wallet, copies);
    wallet.tokens += copies;
    wallet.add(traits, rarity);
  }

  scores({ setPoints = 25, fusionCap = 2500 } = {}) {
    const rows = [...this.wallets]
      .map(([owner, wallet]) => {
        const { slots, sets } = wallet.challenges.completed();
        const fusion = strongestFusion(wallet.fusions);
        const fusionBonus = fusionCap * (fusion?.fraction ?? 0);
        const setBonus = setPoints * slots;
        let rarity = 0;
        for (const value of wallet.best.values()) rarity += value;
        const base =
          25 * Math.sqrt(rarity) +
          50 * Math.sqrt(wallet.best.size) +
          500 * wallet.types.size +
          750 * Math.sqrt(wallet.specials) +
          250 * Math.sqrt(wallet.glitters);
        const score = Math.round((base + setBonus + fusionBonus) * 1e4) / 1e4;
        return {
          owner,
          tokens: wallet.tokens,
          score,
          base,
          variants: wallet.best.size,
          rarity,
          slots,
          sets,
          setBonus,
          fusion,
          fusionBonus
        };
      })
      .sort((a, b) => b.score - a.score || a.owner.localeCompare(b.owner));
    let rank = 0;
    return rows.map((row, i) => {
      if (rows[i - 1]?.score !== row.score) rank++;
      return { rank, ...row };
    });
  }
}
