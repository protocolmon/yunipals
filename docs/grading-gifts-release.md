# Grading gifts release

Implementation is prepared for review. No production deployment is part of this change.

## Behavior

Anyone can create an immutable, funded Gift NFT with one supported TCG card, positive USDC and positive ETH. Gifts can be transferred unopened. Opening burns the gift, releases all three assets atomically and permanently records the card's first PROMO gift. Existing graded cards can be gifted; grading still permits only one completed grade per card.

A secret link contains a locally generated private signing key in its URL fragment. The application keeps the fragment in the address bar so recipients can reload or reopen the same full link. The key stays in the browser URL/history; it is not sent to the API or stored separately by the application. Browser HTTP requests and referrer headers omit URL fragments. The onchain link stores only its public signer. Each activation or replacement lasts 365 days. Claim, withdrawal and replacement invalidate the prior version permanently. Expired gifts remain recoverable by the depositor. A claim signature binds the chain, escrow, gift, version, recipient, action and short deadline; a copied pending transaction cannot redirect the contents. Owner-authorized opening supports ERC-1271 wallets and uses a transfer nonce.

Random grading uses the existing registry VRF with a dedicated card-bound coordinator. A draw lasts 24 hours, costs the quoted randomness fee, and can be replaced after revelation or expiry. It is invalidated by transfer, even if the card returns to the same owner. Excess funding is credited to the requester and withdrawable with `withdrawRefund(recipient)`. A retired selected portal requires a new draw. A draw never charges grading fees. Use round ID zero only for this route; all existing matching rounds retain their nonzero IDs and admission deadlines. The signed intake receipt, price, raw artwork, ownership, competition and single-grade checks remain mandatory.

New successful matching admissions receive PORTAL MATCH and the deterministic `portal-match/fused-edge-v2` border. Random assignments do not earn it, including coincidental matches. Previously completed and already pending grades retain their original presentation. The border uses translucent edge layers to retain existing black/serum frame details. The named artwork and canonical slab both contain the static effect; the raw AI input and result hashes remain unchanged. PROMO is independent and can be added after grading through the card's canonical metadata/image endpoint.

Sponsored claim/open does not require the shared grading-indexer snapshot: it validates the gift bindings, relay permissions and authorization against the chain. If those checks fail before the transaction sender is entered, the API returns `gift_preflight_unavailable` with a 15-second `Retry-After`. The UI reuses the same signed request for at most three total attempts (15- and 30-second waits, allowing the initial RPC cooldown to expire), rechecking the wallet and link before each attempt. Contract rejections, unknown network outcomes and `gift_submission_unknown` are never retried automatically. Once a hash is returned, the existing confirmation/recheck flow applies. This recovery requires both the API and frontend release; no contract upgrade or database migration is needed.

Diagnostics use fixed fields only: `gift_relay_unavailable` identifies the stage; `portal_rpc_unavailable` and `portal_rpc_recovered` identify the configured endpoint by its one-based index and cooldown. Never add keys, signatures, calldata, endpoint URLs or raw provider errors to these logs.

## Contracts and compatibility

New immutable custody contracts: `GradingGifts`, `GiftLinkEscrow`, `CardPromoRegistry` and `PortalRandomAdmission`. Gift creation starts paused. Their one-time bindings must be checked before activation. They have no administrator asset-withdrawal function. Creation can be paused independently of redemption.

Upgrade `YunipalMonsters` and `PortalGrading` in place. New fields consume reserved storage gaps; existing requests, nonces, reservations, fees, results, history and request-binding encoding are unchanged. Metadata routing and grading validation are stateless helpers deployed by implementation constructors to stay within EIP-170. Preserve both the original and the `pre-gifts` storage baselines.

Keep the existing shared indexer, source definitions, database, read views, cursors and published metadata generation. The four-source portal ingestion ABI remains frozen at `portalSourceAbi.aaca7d17.ts`; no historical replay or metadata projection rebuild is required for gifts. New companion events and the grading proxy’s `AdmissionRoute` event are already captured by the separate confirmed `gift_v1` ledger and cursor, indexed by `gifts:worker` from deployment onward. Match badges are verified against the contract, independently of this history ledger. A reorg invalidates only the gift cursor and replays its events from the configured deployment block before gift history is exposed again.

## Preparing an upgrade

1. Install pinned Solidity dependencies and build with `FOUNDRY_PROFILE=permit`. Run `scripts/portals/check-storage.py`, `check-release.py` and `export-abi.py --check`. Run the contract and application suites.
2. From `apps/yunipals-indexer`, run `GIFTS_UPGRADE_RPC_URL=… pnpm exec tsx scripts/prepare-grading-gifts.ts spec.json unsigned.json`. This checks the expected implementation addresses, deployer nonce, chain and admin roles, then writes unsigned deployment, binding and separate activation transactions. It never signs or broadcasts. Keep the spec/output outside Git; metadata origins and operator addresses are deployment-specific.
3. The spec requires `chainId`, `deployer`, `admin`, `cards`, `grading`, `expectedCardsImplementation`, `expectedGradingImplementation`, `nonce`, `kindId`, `cardMetadataBase` and `giftMetadataBase`. Use the API's `/v1/portals/cards/` and `/v1/portals/gifts/` paths for the metadata bases. Initial supported random kind is Rainbow (kind 1).
4. Rehearse on a fork. Compare all existing proxy slots, input assets, pending request bindings and liabilities; complete a pre-upgrade pending request. Test the unsigned deployment nonce sequence and all one-time bindings. The manifest deliberately pauses admissions and keeps activation separate.
5. Deploy the new API/grading worker/UI against the retained shared indexer release before activating creation. Verify that all four source definitions and the existing read identity still match; do not register a replacement historical ingestion release. Run `pnpm gifts:migrate` with the schema owner. Grant the gift-indexing role SELECT/INSERT/UPDATE/DELETE on `gift_v1_event` and `gift_v1_cursor`, and grant the API SELECT only. Start `pnpm gifts:worker` with `GIFTS_START_BLOCK` at or before the first companion deployment and positive `PORTALS_CONFIRMATIONS` (default 12). Existing portal database and RPC settings are reused. Catch up and compare `/v1/portals/gifts/:id/history` to canonical receipts.
6. Configure sponsorship explicitly: `GIFTS_RELAY_PRIVATE_KEY`, matching `GIFTS_RELAY_ADDRESS`, positive `GIFTS_RELAY_MAX_EXECUTION_FEE_WEI` and `GIFTS_RELAY_DAILY_LIMIT`. Use a dedicated funded wallet with no admin/grader/intake privileges. The API role needs SELECT/INSERT/UPDATE on the existing `portal_v5_transaction` journal when relay is enabled. Signing is serialized with a database lock; execution-fee and daily transaction-count ceilings bound spend. The execution cap excludes the chain's additional L1 data fee. No relay budget is deducted from gift contents.
7. Verify new-wallet connection (the existing RainbowKit flow includes Base's passkey account), secret-link claiming with zero ETH, optional claim-only followed by sponsored opening, regifting, expiry and manual withdrawal. Then review and execute the separate activation calls. If admissions were paused before the upgrade, the manifest leaves them paused.

No new email provider is required: users can send the copied link through email or any messenger. Email-restricted claims and platform-managed embedded-wallet provisioning are outside this first implementation.

## Recovery

Pause gift creation or grading admissions independently while investigating. Existing gifts remain redeemable. Never roll back the card implementation below PROMO support after PROMO provenance exists, or grading below random admission after those requests exist. Prefer a forward fix that preserves all appended fields and recorded request bindings. Do not clear the transaction journal; it is needed to reconcile a relay crash between signing and broadcast. Re-run a manifest only after reviewing the current nonce, deployed companions and proxy implementations.

## Verification recorded for this change

- Solidity: 300 passing tests, 9 pre-existing skips. This includes atomic gift rollback, recipient/action signature binding, link expiry and replacement, stale opening signatures, random admission without a natural match or active window, ownership changes, and the existing VRF callback gas-budget regression tests.
- Backend: 158 portal tests plus 5 gift/ledger tests pass. The new ledger test uses an in-memory PostgreSQL implementation to verify confirmed receipts, idempotency and reorg replay.
- Both application TypeScript checks and the frontend production build pass. The build retains its existing large-chunk warnings.
- Browser fixtures verify sponsored claim/open, no claim on page view, full-link preservation across reload, immediate link updates on fragment/router/back-forward navigation, no secret transmission in request URLs, bodies or headers, opened-state recovery, mobile layout, and existing grading/picker/history behavior.
- Release ABI, storage-prefix/gap checks and EIP-170 checks pass. Runtime sizes: `PortalGrading` 24,345 bytes; `YunipalMonsters` 24,251 bytes.

These are local tests and browser fixtures. Production transactions, live wallet-provider onboarding, and a production-state fork rehearsal have not been performed. The activation checkpoint above requires those environment-specific checks before launch.


### Graded presentation repair

The slab publisher applies reviewed native SVG card outlines before adding the match foil, so the inner card has transparent rounded edges in the stored PNG as well as the browser. Each reviewed outline is bound to the immutable raw artwork hash, never a token ID or a newly generated derivative hash. Unknown artwork retains its native alpha; it must not inherit another card's outline. Match foil is masked by the resulting alpha and cannot paint a new exterior rectangle. The original source artwork and grading result remain immutable.

Portal matches use a violet/teal foil grading label, bright scores, a rainbow rim and a framed PORTAL MATCH seal. Nonmatching grades retain the standard light label. The renderer and border recipe versions are recorded in the display manifest. Existing published display images need an explicit deterministic refresh; changing the renderer does not rewrite stored images automatically. Preserve names, scores, reports, timestamps and old artifacts when refreshing them.


Matching grades also receive the `portal-match/prismatic-case-v1` case: smoked violet crystal, inset rainbow rails, faceted side accents and a portal emblem. This is a deterministic display treatment recorded in the manifest, not an extra grade or rarity. Standard grades retain the silver case. All card, label and transparent outer-corner dimensions remain unchanged.
