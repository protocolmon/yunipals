# Yunipals Comic Arena

Four owned Yunipal NFTs enter one tournament on Base, paying 2 USDC each. Two
semifinals and a final produce a four-page comic: cover, semifinal one, semifinal
two and final. The champion receives the comic NFT and 6 USDC; the island
beneficiary receives 1 USDC and AI/operations receives 1 USDC.

## Battle and publication

The existing Video Arena eligibility and combat rules remain in force. The first
entrant funds the Chainlink VRF island draw separately in ETH; excess is refunded
or becomes withdrawable credit. Four seats and the selected island open the
24-hour strategy window. Signed strategies stay private until input disclosure;
missing strategies receive deterministic legal fallback attacks.

One `gpt-6.1-sol` request with **high** reasoning resolves the entire bracket.
Deterministic validation must accept the result before settlement. VRF proves
island selection; the centralized referee interprets strategies. Artwork never
changes the accepted winner.

The image worker creates four `gpt-image-2.6-sunburst` images at **high** quality,
1024 × 1536. Prompts bind the original fighter artwork, island, accepted actions,
winners and final health/energy. Durable per-page receipts allow safe recovery
without repeating completed paid requests. An ambiguous paid request requires
investigation rather than automatic resubmission.

After verifying public metadata and image delivery, publication atomically mints
one `ArenaComics` ERC-721 to the champion's entering wallet and releases the
6/1/1 USDC credits. This is a separate collection with no grading. Anyone can read
the cover and three battle pages, inspect the battle evidence or download the
PDF. NFT transfers change collection ownership, not the original prize recipient.

Unfilled tournaments expire after seven days; unresolved battles expire after
24 hours from input freeze and refund entries. There is no early withdrawal.
Media failure retains the accepted result and holds publication/payouts for
technical recovery.

## Data boundary

The website reads indexed APIs only. Ownership, credits, NFT issuance and exact
transaction effects come from canonical indexer evidence. Balance, allowance
and draw quotes are persisted block-bound observations maintained by a worker;
HTTP reads never proxy chain RPC requests. Wallets sign and submit transactions.
The UI waits for indexed confirmation and refreshed views before showing success.

## Delivery

This replaces the video/anime public experiences with `/arena` and
`/arena/comics`. Deployment is fresh: no historical import, compatibility routes
or migration. Old onchain records are immutable. Retired services and sources
must be removed during operator cutover; the implementation does not modify
running services or deploy contracts automatically.

- [Implementation plan](comic-arena-implementation-plan.md)
- [Deployment and launch gates](../../ops/comic-arena/README.md)
- [Implementation verification](comic-arena-verification.md)

Focused checks:

```sh
pnpm typecheck
pnpm build
forge test --root contracts/arena --match-contract YunipalsComicArenaTest
pnpm --filter @protopals/yunipals-home-web test:arena
pnpm --filter @protopals/yunipals-home-web test:arena:ui
pnpm --filter @protopals/yunipals-market-api test:arena:comic
pnpm --filter @protopals/yunipals-market-api test:arena:comic-anvil
pnpm --filter @protopals/yunipals-indexer exec vitest run test/comic-arena.test.ts
```

Database tests require isolated local test databases; browser tests accept
`CHROME_BINARY`. The Anvil rehearsal starts its own local chain and uses real
Ponder handlers/readers against a test-only schema. It does not run Ponder's RPC
sync engine. Real-provider rehearsals are manual and never run in CI.
