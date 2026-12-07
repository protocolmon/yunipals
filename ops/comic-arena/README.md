# Comic Arena deployment

This is a fresh deployment. Old video/anime contracts, indexer sources, services,
public routes and media are not migrated or served by the comic deployment.
Stop the old arena services and remove their public proxy locations before
opening this arena. Existing onchain records are immutable.

## Build and contract deployment

- Install pinned dependencies with `python3 contracts/arena/install-dependencies.py`.
- Build the API and frontend with `pnpm build`.
- Run `forge test --root contracts/arena --match-contract YunipalsComicArenaTest`.
- Use `contracts/arena/script/DeployComicArena.s.sol` with an operator-managed
  Foundry signer. It requires the public addresses named in that script and
  `ARENA_RULES_SHA256` from the comic catalog. Dry run first. Entries start paused.
- Record the arena, its constructor-created `ArenaComics` address and the creation
  block in private deployment configuration. Do not copy records into this repo.

## Browser wallet deployment

For deployment through an API-hosted signing page, use the following alternative
to the Foundry signer. Run scripts from the repository root with Node 24 and the
pinned workspace dependencies. Use absolute paths for generated outputs and
configuration. Keep all generated packages, configuration and
receipts in an operator-managed directory outside this repository.

1. Build the arena contracts. Set `BASE_RPC_URL`, `COMIC_PREVIOUS_ARENA` and
   `COMIC_VRF_WRAPPER` privately, then run
   `pnpm --filter @protopals/yunipals-market-api exec tsx scripts/prepare-comic-deployment.mts <package-directory>`.
   This reads the existing arena roles and pins the admin nonce, constructor
   arguments, source, bytecode, gas limit and both predicted CREATE addresses.
2. Create a private JSON observer configuration with `directory` (public package),
   `stateDirectory` (writable persistent state), `rpcUrl`, `databaseUrl` (read-only
   canonical indexer), `releaseId`, `origin` (HTTPS origin) and `port` (loopback).
   Point `COMIC_DEPLOY_CONFIG` to it. Never serve this configuration.
3. With Anvil installed, run
   `pnpm --filter @protopals/yunipals-market-api exec tsx scripts/rehearse-comic-deployment.mts <package-directory>`.
   It submits the exact package only to a local Base fork and verifies both
   runtimes, roles, fee split and paused state. The fork alone receives test ETH.
4. Run `pnpm exec node scripts/arena/build-deployment-page.mjs <package-directory> <approved-cover.webp>`
   and `pnpm exec node scripts/arena/build-deployment-observer.mjs <server.mjs>`.
   The browser bundle pins the package SHA-256. Run the server with the private
   configuration, persistent state and no signing credentials. Proxy only its
   loopback port under a dedicated HTTPS path ending in `/`.
5. Test the package using
   `pnpm exec node apps/yunipals-home-web/scripts/test-comic-deployment-ui.mjs <package-directory>`
   (`CHROME_BINARY` can select an installed Chromium). Verify the published
   package hashes and desktop/mobile page before handing it to the admin.

The admin signs one Base transaction that deploys the arena and its constructor-
created collection. The page uses wallet connection, network selection and
transaction submission only; it performs no application RPC reads. Server
observations verify the exact transaction and deployed state, then wait for the
canonical indexer's matching block hash before reporting completion. Submission
intent and hash survive reloads; ambiguous wallet responses never auto-resubmit.
If the admin nonce changes before signing, prepare and rehearse a new package.

After signing, retain the receipt and actual addresses privately, source-verify
both contracts, and complete the indexer, workers and launch acceptance below.
Deployment alone leaves entries paused. Retire the temporary signing service
and proxy path once the handoff is complete.

## Canonical indexer

Set `UNIFIED_COMIC_ARENA`, `UNIFIED_COMICS_COLLECTION` and
`UNIFIED_COMIC_ARENA_START_BLOCK` together. Register a fresh release containing
these sources and all supported Yunipals ownership sources. Remove old arena
and anime registry source selections. The comic collection indexes ERC-721
transfers separately; it never enters the TCG/grading sources.

The API requires `ARENA_MEDIA_KIND=comic`, `ARENA_CONTRACT_VERSION=3`,
`ARENA_INDEXER_MODE=unified`, a pinned `ARENA_INDEXER_RELEASE_ID` and the read-only
`ARENA_INDEXER_DATABASE_URL`. Use the usual operational `ARENA_DATABASE_URL`,
`ARENA_CONTRACT`, `ARENA_DEPLOYMENT_BLOCK`, signer, strategy encryption and
collection identity configuration. The public frontend uses `VITE_ARENA_API_URL`.
No alternate arena API URLs or browser deployment/RPC setup are needed.

Run the normal arena migration before workers. In addition to existing native
operational grants, the HTTP role needs SELECT/INSERT and UPDATE(requested_at)
on `yunipals_arena.wallet_observation`; the native-client role needs SELECT and
UPDATE(snapshot,checked_at). Both retain their existing canonical read grants.
The HTTP database role must not update observation snapshots.

## Workers and public media

Run `arena-server`, `arena-native-client`, `arena-native-disclosure`,
`arena-native-referee`, `arena-native-execution`, `arena-native-media`,
`arena-capacity` and `arena-monitor` from the API build. Do not run legacy
projector, video, anime, migration/adoption or rollback workers. The client
worker maintains block-bound payment observations; approvals and entries wait
for exact canonical transaction evidence before the frontend refreshes.

Use the existing OpenAI credential for the referee and image worker. Production
must have access to `gpt-6.1-sol` and `gpt-image-2.6-sunburst`. The image API uses
high quality, portrait 1024×1536 PNG, one image per request. Python 3 and Pillow
are required for bounded reference normalization and the four-page PDF.

Set `ARENA_MEDIA_ROOT`, `ARENA_PUBLIC_API_URL` (HTTPS API base) and
`ARENA_PUBLIC_ORIGIN` (HTTPS frontend origin). Retain and back up the publication
files: token metadata is immutable and must remain publicly reachable. Public
artifacts are explicitly allowlisted; private identity and strategy files are
never served. Verify the four pages, metadata, PDF and checksums from outside
the media worker before enabling entry.

## Funding and launch acceptance

The pool is 8 USDC: 6 champion, 1 island beneficiary, 1 AI/operations. The first
entrant funds VRF separately in ETH; unused ETH is refunded or claimable.
Publication atomically awards the champion NFT and credits all USDC recipients.

The ledger reserves $0.40 per referee and $0.15 per image ($1.00 combined).
Reservations are admission limits, **not measured provider billing or a profit
guarantee**. Capped funding counts completed media reservations as spent.
Responses preserve provider usage and conservative token-cost estimates separately from actual billing. Budget checks use the greater of the reservation, estimate and reconciled charge. Never automatically repeat
an ambiguous image POST: inspect the saved task and local receipt. A saved local
receipt resumes without another charge; an uncertain paid request stays held for
operator investigation. Never silently reduce image quality or change payouts.

Before unpausing, complete a bounded real-provider rehearsal, inspect all four
pages and usage/billing, verify margin including identity, gas and storage, and
exercise indexer lag, transfer ownership and claim/refund confirmation. Keep
entries paused if model access, output quality, cost or public delivery fails.
No production deployment or paid rehearsal is performed by these build scripts.
