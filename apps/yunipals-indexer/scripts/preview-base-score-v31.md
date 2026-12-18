# Base Score v3.1 replay

This offline comparison uses the [v3 snapshot format](preview-base-score-v3.md).
It does not publish scores or change token rarity. Supply must come from the
whole active Base OG collection at one ownership and metadata boundary.

Run from the indexer package. The optional argument sets the maximum extra
Fusion score per wallet. It defaults to 10,000 points, four times the v3
ceiling. This is a scoring guardrail, separate from the staking rules.

```sh
node --import tsx scripts/preview-base-score-v31.ts < snapshot.jsonl > comparison.json
node --import tsx scripts/preview-base-score-v31.ts 7500 < snapshot.jsonl > lower-cap.json
```

The output includes the v3 score and rank, v3.1 score and dense rank,
uncapped score, eligible section rarity and the weight of each retained
Fusion. A cap of zero keeps the new set calculation and removes the entire
Fusion award. Compare against `v3Score` and `v3Rank` for the previous formula.

## What changes

Collector Staking 2.0 applies two factors of two to a Rainbow Fusion's
collector pre-score. Its challenges give a 5% boost within the qualifying
section. This formula adapts those rules to the existing Base rarity scale.
It does not convert staking points to NFT rarity.

- Keep the v3 best copy per twelve-trait wallet variant, other collection
  components, the existing set definitions and 25 points per completed slot.
  A completed set still earns slot points when its tokens have no rarity.
- Add 5% of the original retained rarity within completed sections. Each
  variant belongs to at most one section. No wallet-wide set multiplier applies.
- Replace the v3 single strongest Fusion award. Every retained Rainbow Fusion
  receives a 2× collector weight and a second factor between 1× and 2× based
  on the existing v3 supply rule. All circulating copies count for supply,
  including duplicates. Portals do not qualify.

For a Fusion, F counts active tokens with the same color and glitter finish.
V counts tokens in that group also matching species and horn. A unique
variant in a family of ten or fewer gets full weight. Four copies in the same
small family give each retained variant a 3× weight.

```text
scarcity = sqrt(10 / (max(10, F) * V))
weight = 2 * (1 + scarcity)
R = retained rarity
A = retained rarity in completed sections
X = sum of retained Fusion rarity * (weight - 1) across those Fusions
adjusted = R + 0.05 * A
sectionBonus = 25 * (sqrt(adjusted) - sqrt(R))
potential = 25 * (sqrt(adjusted + X) - sqrt(adjusted))
score = round(v3.base + v3.setBonus + sectionBonus + min(cap, potential), 4)
```

The original Fusion rarity already contributes to R. Only its premium enters
X. Section completion and the Fusion multiplier both use original rarity so
they do not compound. The cap applies once to the extra score after the
square root. This limits the lead a single extreme holding can create. A
wallet at the ceiling can still improve its underlying score and sets.
Splitting across wallets may allow multiple caps. Supply changes can affect
other owners, so every scenario must rank the entire snapshot.
