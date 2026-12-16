# Base Score v3 preview

This offline replay compares Base OG wallets on a single snapshot. It reads
JSON Lines from standard input and writes a JSON array with scores, dense ranks,
completed challenges and the Fusion responsible for each wallet's bonus.
It has no live leaderboard, database or RPC connection.

Run from the indexer package. The optional arguments are the maximum Fusion
bonus (default 2,500) and points per completed set slot (default 25).

```sh
node --import tsx scripts/preview-base-score-v3.ts < snapshot.jsonl > preview.json
node --import tsx scripts/preview-base-score-v3.ts 0 25 < snapshot.jsonl > without-fusions.json
```

Use an independently counted header and one row per active, unburned Base OG
token, including hidden holdings. Use the same ownership boundary and metadata
generation for the entire snapshot. Supply is global. A wallet page, subset of
holders, or a mix of old and new metadata would misstate scarcity. The script
rejects duplicate IDs, mismatched totals and malformed Rainbow traits. It
cannot detect omissions if the header itself is derived from incomplete data.

Example input with synthetic values

```jsonl
{"collection":"base","tokens":2,"wallets":1,"fusions":1}
{"tokenId":"1","owner":"0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","rarity":123.4,"traits":{"Type":"Rainbow Unisheep","Horn":"Silver Edge","Color":"Dark Rainbow","Glitter":"Rainbow Glitter","Background":"Mountain Range"}}
{"tokenId":"2","owner":"0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","rarity":null,"traits":{"Type":"Mysterious Egg","Color":"Yellow","Glitter":"None"}}
```

Pass indexed capped rarity as a number, or null for a genuinely unscored token.
Use display trait names and string values. Omit absent traits. The simulation
uses JavaScript numbers and rounds the final score to four decimal places.

## What contributes

1. Keep the highest capped rarity per wallet and distinct combination of the
   twelve traits listed in `lib/leaderboard/base-score.ts`. Use the v2 weights on the retained
   tokens. Each contributes once to size, specials and glitter if eligible.
   Missing rarity contributes zero to the rarity sum.
2. Award points once per required slot of a completed challenge. Genesis and
   First Edition require the six ordinary colors and both Rainbow colors per
   species. Unlimited requires the six ordinary colors. Nine family sets use
   distinct species. Seasonal sets take precedence over the normal color
   sets. See `lib/leaderboard/base-score-challenges.ts` for the 39 definitions.
3. Keep the largest single Fusion bonus in the wallet. The Fusion's ordinary
   rarity and set eligibility remain intact.

For each Rainbow Fusion, count active Base tokens with the same color and
glitter finish (F). Within that family count copies also matching species and
horn (V). Background, edition, origin chain, token ID and owner cannot turn a
common Fusion into a scarce one. Rainbow Portals are excluded.

```text
bonus = cap × sqrt(10 / (max(10, F) × V))
```

Ten copies is the threshold for full family credit. Within any
family four identical copies halve the award per qualifying wallet. Multiple
copies in one wallet never stack. A transfer changes who can claim the bonus
without changing supply. A mint or burn can change other wallets' scores.
Recompute globally after supply changes. Splitting a collection across
addresses can earn separate bonuses on separate leaderboard rows. Treat the
result as a per-wallet rank, and keep it separate from payout calculations.
