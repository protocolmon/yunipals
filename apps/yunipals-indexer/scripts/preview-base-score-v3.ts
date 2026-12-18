// Offline experiment only. No database or API access. See preview-base-score-v3.md.
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { z } from "zod";

import {
  BaseScoreSnapshot,
  rankScores
} from "../lib/leaderboard/base-score.js";

const header = z
  .object({
    collection: z.literal("base"),
    tokens: z.number().int().positive(),
    wallets: z.number().int().positive(),
    fusions: z.number().int().nonnegative()
  })
  .strict();
const holding = z
  .object({
    tokenId: z.string().regex(/^(0|[1-9][0-9]*)$/),
    owner: z
      .string()
      .regex(/^0x[0-9a-f]{40}$/i)
      .transform((s) => s.toLowerCase())
      .refine((s) => s !== "0x" + "0".repeat(40)),
    rarity: z.number().finite().nonnegative().nullable(),
    traits: z.object({ Type: z.string().min(1) }).catchall(z.string().min(1))
  })
  .strict();
const weights = z
  .object({
    setPoints: z.number().int().min(0).max(100).optional(),
    fusionCap: z.number().int().min(0).max(5000).optional()
  })
  .strict();
export async function readBaseScores(
  lines: AsyncIterable<string> | Iterable<string>,
  cap?: number
) {
  const snapshot = new BaseScoreSnapshot();
  const tokens = new Set<string>();
  let expected: z.infer<typeof header> | undefined;
  for await (const line of lines) {
    if (!expected) {
      expected = header.parse(JSON.parse(line));
      continue;
    }
    const { tokenId, owner, rarity, traits } = holding.parse(JSON.parse(line));
    if (tokens.has(tokenId)) throw new Error("Duplicate token ID " + tokenId);
    tokens.add(tokenId);
    snapshot.add(owner, traits, rarity ?? 0);
  }
  const rows = snapshot.scores(cap);
  if (
    !expected ||
    expected.tokens !== tokens.size ||
    expected.wallets !== rows.length ||
    expected.fusions !== snapshot.fusionCount
  )
    throw new Error("Incomplete Base snapshot or mismatched totals");
  return rows;
}

// Keep the historical single-bonus calculation for offline comparisons only.
export function v3Scores(
  rows: ReturnType<BaseScoreSnapshot["scores"]>,
  options: z.input<typeof weights> = {}
) {
  const { setPoints = 25, fusionCap = 2500 } = weights.parse(options);
  return rankScores(
    rows.map(
      ({ owner, tokens, base, variants, rarity, slots, sets, fusions }) => {
        const [best] = [...fusions].sort(
          (a, b) =>
            b.fraction - a.fraction ||
            a.species.localeCompare(b.species) ||
            a.horn.localeCompare(b.horn) ||
            a.color.localeCompare(b.color) ||
            a.glitter.localeCompare(b.glitter)
        );
        const fusion = best
          ? {
              species: best.species,
              horn: best.horn,
              color: best.color,
              glitter: best.glitter,
              copies: best.copies,
              familySupply: best.familySupply,
              fraction: best.fraction
            }
          : null;
        const fusionBonus = fusionCap * (fusion?.fraction ?? 0);
        const setBonus = setPoints * slots;
        const score = Math.round((base + setBonus + fusionBonus) * 1e4) / 1e4;
        return {
          owner,
          tokens,
          score,
          base,
          variants,
          rarity,
          slots,
          sets,
          setBonus,
          fusion,
          fusionBonus
        };
      }
    )
  );
}

export async function previewBaseScore(
  lines: AsyncIterable<string> | Iterable<string>,
  options: z.input<typeof weights> = {}
) {
  return v3Scores(await readBaseScores(lines), options);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [, , cap, points] = process.argv;
  const rows = await previewBaseScore(
    createInterface({ input: process.stdin, crlfDelay: Infinity }),
    {
      fusionCap: cap === undefined ? undefined : Number(cap),
      setPoints: points === undefined ? undefined : Number(points)
    }
  );
  console.log(JSON.stringify(rows));
}
