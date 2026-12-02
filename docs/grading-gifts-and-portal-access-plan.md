# Yunipals Grading Gifts and Portal Access Implementation Plan

Status: implementation authorized on 1 December 2026 and prepared in `codex/grading-gifts`. This document preserves the agreed design; see [the release guide](grading-gifts-release.md) for implemented behavior and rollout steps. Production activation remains separate.

The release introduces publicly created, transferable grading gifts and two grading routes: a randomly assigned portal without trait or window restrictions, or the existing matching route through a revealed portal for an additional PORTAL MATCH badge. PROMO records permanent gift provenance independently of the grading route.

## Product rules

### Grading routes and labels

| Route           | Portal selection                                         | Trait requirement                      | Window requirement                                           | Completed grading label |
| --------------- | -------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------ | ----------------------- |
| Random portal   | Verifiable random assignment from supported live portals | None                                   | None                                                         | Normal grade            |
| Matching portal | User selects an existing revealed round                  | All applicable portal gates must match | Revealed, unexpired, and live under existing admission rules | PORTAL MATCH            |

Both routes retain supported card/pack checks, recorded facts, ownership, available raw artwork, valid stored-spell receipts, payment, normal scoring, competition availability, and the card's grading limits. The random route does not depend on the active portal or the revealed queue being populated. It still needs at least one supported live portal and functioning randomness. “Always” here means no trait-match or portal-window restriction; it does not promise service availability, free grading, or removal of the competition's sequential theme pause.

Natural matching uses all existing immutable gates: type, color, glitter, diamond horn, and original-only or sequence rules. Keep `matches()` as the natural-match predicate. Verify matching eligibility onchain for the selected round; neither the client nor the AI awards the badge.

Planning default: PORTAL MATCH rewards use of the matching route. A random assignment that happens to match does not automatically award it. This default is implemented. Publish the badge only after successful grading, and preserve the route and match evidence in history.

A successful matching-route grade also earns a distinctive holo border. Fuse this finish with the card's existing border identity, including special dark or metallic treatments, rather than replacing every border with the same rainbow frame. The badge and border are two presentations of the same earned distinction. Neither changes scores or underlying rarity/gate traits.

PROMO cards use the same two routes. Opening a gift permanently activates PROMO; it does not grant special portal access. No all-portals whitelist, wildcard, or admin-only gift creation is required. A card may display both PROMO and PORTAL MATCH.

### Existing baseline and timing

Use the newer revealed-admission implementation as the baseline, not the older single-active-portal checkout. The registry has one current eleven-minute window and a queue of up to eleven future windows. `admissionRound(roundId)` accepts matching cards as soon as a round is revealed, until its existing closing time. The same portal NFT can appear in different rounds, so round identity must survive quoting, signing, payment, and publication.

Retain that entire matching route and its queue/refill behavior. There is no new catalog of eleven distinct portals, recent-activation list, or unrestricted choice among all portal NFTs. The random route is separate from the queue and does not rotate, refill, or consume its windows.

The newer application permits only one completed grading per card. Preserve that policy for both routes unless separately changed. Earlier discussion of repeated regrading is not authorization to remove it. Historical requests/artifacts remain readable. Contract enforcement and any evolution/card-reservation integration must be reconciled against the exact release selected for implementation.

### Gifts and links

Anyone can create a gift by depositing exactly one supported card they own, a configured USDC amount, and a configured ETH amount. Funding and minting the Gift NFT are atomic. Gift contents become immutable after creation. Gift creation rejects cards with pending grading requests so advertised art and provenance are stable while escrowed.

Recipients can claim the Gift NFT unopened or claim and open in a single transaction. Opening burns the Gift NFT, releases the card and both currencies, and permanently marks the card PROMO. Any failure reverts the entire operation. Existing PROMO cards can be gifted again without resetting their first provenance record.

An unopened Gift NFT can be transferred normally or deposited into link escrow for regifting. Only existing gifts are redistributed; regifting does not mint a second funded gift. A new link has a fresh secret and authorization version. Claiming, replacement, cancellation, or withdrawal makes the previous link unusable permanently.

Each link is valid for one year unless invalidated earlier. Proposed contract interpretation is 365 days from onchain link activation, with the exact expiry timestamp shown in the UI. Expiry disables claiming without destroying the gift. The depositing wallet can recover or relink an unclaimed gift; after successful claiming it has no rights over the recipient's gift. Successful onchain ordering resolves claim-versus-cancellation races.

Sponsor claim and open transactions from a separate operating budget. Recipients receive the exact advertised contents. Grading remains a separate paid action, and gifted funds are freely spendable. Do not promise unlimited grading or deduct sponsorship costs from the gift.

## Existing integration points

| Area                                                                       | Current behavior                                                              | Required change                                                                              |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `contracts/boosters/src/PortalRegistry.sol`                                | Current plus revealed future windows, historical VRF pools, utility selection | Preserve matching rounds; reuse supported random selection through a bound coordinator       |
| `contracts/boosters/src/PortalGrading.sol`                                 | Requires an accepting revealed round and natural match                        | Add random assignments as a separate path and record route/badge context                     |
| `contracts/boosters/src/PortalGradingValidator.sol`                        | Version 1 stored-spell receipt and result validation                          | Version new admissions and bind the chosen portal and eligibility context                    |
| `contracts/boosters/src/PortalCollection.sol`                              | Live portal inventory, immutable gates, retirement and owner balances         | Reuse inventory and gate history; preserve retirement and claim-controller binding           |
| `contracts/boosters/src/YunipalMonsters.sol`                               | Graded metadata override and grading-only metadata notification               | Add narrowly scoped PROMO metadata and notification integration                              |
| `contracts/boosters/src/PortalGradingCompetition.sol`                      | Global admission-order batches and sequential themes                          | Retain one competition across selected portals and verify unchanged settlement               |
| `apps/yunipals-indexer/lib/portals/chain.ts`, `intake.ts`, `routes.ts`     | Selected revealed-round quotes and signed intake                              | Add random assignment identity and route-aware validation without regressing round selection |
| `apps/yunipals-indexer/lib/unified/portal-*`                               | Confirmed portal projections and release-bound reads                          | Index random assignments, match, gift, link, and PROMO evidence                              |
| `apps/yunipals-indexer/lib/portals/worker.ts`, `slab.ts`, `publication.ts` | Finalized grading publication and deterministic slabs                         | Publish labels from confirmed onchain evidence, preserving old artifacts                     |
| `apps/yunipals-home-web/src/hooks/usePortals.ts`, `src/pages/portals/*`    | Revealed-round selector, matching picker, and submission                      | Add random route, assignment progress, and explicit label previews                           |
| `packages/yunipals-market-core/src/portalSlab.ts`                          | Shared deterministic slab rendering                                           | Separate PROMO and PORTAL MATCH presentation                                                 |

The older receipt-enabled grading runtime was recorded as 24,446 bytes, close to the 24,576-byte limit. That figure predates subsequent upgrades and is not the newer implementation size. Reconcile the exact release, its storage baselines, and any card-reservation integrations before fresh release-profile measurement. The [older implementation status](portals-implementation-status.md) is historical context, not a current deployment specification.

## Contract changes

### Admission policy and request compatibility

Introduce an explicit versioned admission mode: random assignment or matching revealed round. Keep request state, payment, and completion in the existing grading proxy. Put randomness coordination and suitable stateless validation outside it to conserve bytecode; do not use arbitrary delegatecall extensions.

Separate card validity from gate matching. The random path must still reject unsupported packs, missing facts, burned cards, unavailable raw artwork, cards with pending jobs, and cards already graded under the current policy.

For matching admissions, retain `registry.admissionRound(roundId)`, the exact portal ID check, natural matching, and the round's exclusive closing time. Do not regress this to `activePortal()`. For random admissions, validate an unconsumed assignment bound to the submitting wallet and card, verify its selected live portal, and bypass only natural gates and rotation windows.

Version the non-storage admission input and signed intake message. Bind mode, chosen portal, revealed round or random assignment identity, policy version, payment version, input/art version, rubric, nonce, fee ceiling, and spell commitment. The final contract must recompute route eligibility. Both routes use the selected portal kind's actual pricing and credit the actual portal used.

Preserve existing stored `Request` and `Result` layouts. Add route/context data in a separate mapping within the reviewed storage gap. Record route, policy version, round/assignment identity, match-badge eligibility, gate commitment where relevant, and PROMO provenance at admission. Existing requests have explicit legacy context without retroactively invented badges.

Preserve legacy `requestBinding()` bytes for all existing request IDs. Use a reviewed versioned binding or additional context commitment for new requests, and update completion serializers and worker validation together. Emit new context events without changing historical event meanings. A random admission has no selected revealed round; represent this explicitly rather than misusing the currently active round ID.

For new matching admissions, use a versioned entry point so route/badge semantics are explicit. Existing paid requests remain completable. Disable or constrain legacy selectors at cutover so they cannot bypass new policy, and invalidate old intake signatures through an explicit version/domain transition.

### Random selection and registry integration

The newer registry already provides `requestSelection()`, `selectionResult()`, and `selectionStatus()` for snapshot-based random utility selection. Those functions explicitly do not grant grading admission. Reuse their randomness and historical pool machinery only after adding ownership, card binding, expiry, consumption, and supported-pool validation.

Recommended first implementation: a separate `PortalRandomAdmission` coordinator and a two-step user flow:

1. The owner chooses a supported card and requests a random portal. The coordinator records the owner/card, nonce, policy/pool context, expiry, and resulting VRF request ID. Randomness funding is separately quoted or sponsored; grading USDC is not collected yet.
2. The random result reveals a portal. Read its current availability and selected-kind fee, then let the user write/review the spell and confirm the normal grading payment. A valid assignment never requires that portal to be in the revealed queue.
3. The grading transaction atomically consumes the assignment and admits the request. Failed payment or admission leaves no partial consumption or grading charge. Only the configured grading proxy can consume it.

Bind assignment to chain, coordinator, owner, card, and policy. Users cannot bring arbitrary favorable utility draw IDs into admission, substitute another card/portal, or reuse a consumed selection. Allow at most one outstanding selection per owner/card under the coordinator's policy. Expired, superseded, or transferred-card selections must not become silently reusable. A selection is not itself a paid grading request or a lock on the card's ownership.

Use a defined snapshot of live portals whose kinds have supported transformation policies and configured fees. A random result must be uniform under the declared pool rule, not selected by the browser or a backend operator. If all live portals satisfy this rule, reuse the global pool. If mixed supported/unsupported kinds are possible, specify an onchain eligible pool or an explicitly chosen supported kind; never repeatedly draw until a backend likes the result.

If a selected portal retires or becomes unsupported before payment, reject admission without charging a grading fee and offer a fresh draw. Do not redirect earnings to a burned portal or silently substitute another portal. Once paid admission succeeds, later retirement does not prevent completion.

Treat VRF costs, failed/abandoned draws, pending-result recovery, expiry, explicit redraw policy, and sponsorship limits as part of the selection API. The initial recommendation allows abandoning a draw before grading and makes each fresh draw's cost explicit; do not promise cost-free rerolls. Any refunds credited to a coordinator by the existing registry must be attributable and recoverable by the correct funder, separate from gift and grading balances.

Preserve the current eleven-minute rotation, future windows, immutable VRF snapshots, and recovery of pending pre-upgrade requests. Random grading draws must not mutate rotation state. No new eleven-portal membership mechanism is needed.

### New Gift NFT and custody contract

Proposed new contract: `GradingGifts.sol`, separate from `PortalGrading`.

- Restrict contents to the supported TCG collection and configured canonical USDC on the deployment chain. Use integer USDC units and wei, with explicit amount bounds. Public creation does not mean arbitrary asset support.
- Require the creator to own the card; an existing marketplace operator approval alone does not authorize wrapping it. Verify any explicitly supported delegated creator signature separately.
- Pull the card and exact USDC amount, verify custody and received balance, and accept the exact ETH amount before issuing the Gift NFT. Restrict NFT receiver callbacks to expected transfers.
- Record immutable contents, creator, creation time, and content commitment. Keep per-gift and aggregate currency liabilities. Unsolicited assets must never be treated as gift funding or make escrowed liabilities withdrawable.
- Opening requires the current owner's action or a scoped owner signature, not merely general NFT transfer approval. Bind gift ID, contents, recipient, action, nonce, deadline, chain, and contract. Support contract-wallet signatures for owner-authorized operations.
- Burn and reduce liabilities before external transfers, under reentrancy protection. Card transfer, USDC transfer, ETH transfer, and PROMO recording must all succeed together. Rejecting receivers leave the gift unopened and retryable; permit the owner to authorize another capable recipient.
- Provide a narrowly scoped escrow-opening route for atomic claim-and-open. It must require the configured link escrow to own that exact gift and to have validated its recipient-bound claim. It cannot grant an escrow operator access to arbitrary wallet-owned gifts.
- Emit creation/opening events and standard ownership events. Gift metadata exposes real contents and unopened status without claim secrets or recipient email.
- Separate pausing new creation from emergency containment. Ordinary operational pauses should preserve owner recovery where safe. Do not add a generic admin sweep of escrowed contents.

Recommend immutable custody rules with restricted configuration; if upgradeable custody is selected instead, document that trust dependency and add independent storage and upgrade coverage. Public creation fees and minimum funding are product decisions, not implicit deductions. Plan default: no creation fee, nonzero USDC and ETH, and unrestricted self-gifting. Configurable minimums must be disclosed before funding.

### Link escrow and recipient authorization

Proposed new contract: `GiftLinkEscrow.sol`. Per deposit, store gift ID, depositing owner, link public signer, authorization version, creation/expiry timestamps, and consumed/cancelled state. Never reuse an earlier authorization version when a gift returns to escrow.

Recommended bearer-link mechanism: generate a fresh random signing key in the creator's browser and put its secret in the URL fragment. Commit only its public signer address to escrow. The recipient's browser uses that key to sign a typed claim bound to the exact gift, link version, recipient wallet, claim mode, chain, escrow address, and a short transaction deadline. Anyone may relay that signature, but nobody can change its destination or action. The secret never needs to appear in calldata or reach the relay backend.

This replaces the earlier optional centralized claim-signer proposal. A valid secret remains a bearer capability: anyone holding it can sign a claim, and the first successful onchain claim wins. Copying an already-signed transaction must deliver to the same recipient. Typed signatures require explicit version/nonce consumption and expiry checks; [EIP-712 does not supply replay protection](https://eips.ethereum.org/EIPS/eip-712).

Both link expiry and transaction-signature expiry are enforced onchain. Cancellation, key replacement, and withdrawal increment/invalidate authorization before any external transfer. Expired links cannot be revived by relaying a signature issued before expiry. Link-only operations do not alter the gift's contents or permanent card provenance.

Do not consume a link on HTTP GET, preview, email scanning, wallet connection, or signature creation. Claim success is the canonical onchain transition. Concurrent submissions, relayer replacement, and reorgs must be reconciled against that state.

Owner-driven link creation, cancellation, and recovery need direct wallet transactions or replay-protected owner signatures if relayed. Validate contract wallets through the standard signature interface where applicable. [ERC-1271](https://eips.ethereum.org/EIPS/eip-1271)

Email delivery is an optional channel for the bearer link. Verified-email restriction is a separate feature requiring an additional identity attestation and recovery policy; keep it outside the initial contract scope unless explicitly selected.

### Permanent PROMO provenance and card metadata

Proposed new contract: `CardPromoRegistry.sol`, with a write-once first-gift record keyed by supported collection and card token ID. Only the configured gift custody contract can record a successful opening. There is no public arbitrary setter, no wallet whitelist, and no PROMO revoke method. Subsequent gifts emit their own history without replacing first provenance.

Upgrade `YunipalMonsters` narrowly to support this source. Append a configured PROMO metadata source and a restricted metadata-notification path. PROMO cards must resolve to canonical token-specific metadata even when `artVersion == 0`. Keep the existing grading metadata path and `notifyGradingUpdate()` authority working; simply replacing `gradingRegistry` with a router would currently break its caller restriction.

The gift opening records PROMO and triggers a card metadata update atomically. Use the existing metadata update standard for marketplace refresh notifications. [ERC-4906](https://eips.ethereum.org/EIPS/eip-4906)

Render PROMO as a deterministic visible mark on the card's display artwork immediately after opening. Ungraded cards retain their original raw art and have no numeric grade. Already-graded cards get a new display presentation of their latest grade with PROMO, while their original historical publication remains intact. Do not modify shared variant images or immutable traits.

No PROMO or PORTAL MATCH decoration enters AI input. Preserve raw-art references separately from display images. Store presentation revisions separately from grading art versions so gift opening does not fabricate a new grading, change a score, or bypass the one-completed-grade policy. If regrading is separately reintroduced later, its input must remain undecorated raw art.

## Backend and indexer changes

### Random selection, quotes, and intake

Extend the existing selected-round APIs rather than reconstructing them from the obsolete active-only implementation. Add random assignment request/status reads and version the grading quote/receipt schema with explicit mode, selected portal, and either round ID or coordinator/assignment ID. Do not silently substitute another portal when a selected or assigned portal becomes unavailable.

Update `chain.ts`, `routes.ts`, `intake.ts`, `readiness.ts`, `health.ts`, shared types, and OpenAPI together. Quote at one block/hash and return selected portal identity/gates, route and immutable assignment or round context, expected badge, payment policy, competition theme commitment, art version/input hash, nonce, and expiry.

After persisting and re-reading the private spell, recompute the quote for its exact route and identity. Matching receipt expiry cannot exceed the selected revealed round's closing time. Random receipt expiry is capped by the assignment deadline and ordinary short receipt lifetime, not the current portal window. Recheck completed-grade policy and any card-reservation state for both modes.

Preserve one global 111-entry competition and sequential themes, contribution, rubric, ranking, settlement, and next-theme behavior. A random draw alone does not reserve a competition entry or collect competition USDC; membership is assigned at successful paid admission. The theme may change between draw and payment, requiring a fresh review. Transformation context must come from the assigned/selected portal and kind, not the currently active portal. Labels are cosmetic distinctions, not score bonuses.

### Public projections and evidence

Extend the canonical shared source manifest, ABIs, event allowlists, source identities, projections, SQL views, and action-evidence checks. Current source configuration requires exactly four portal contracts; adding gift/provenance sources needs an explicit versioned migration, not merely additional environment fields.

Track these entities with chain/contract-qualified identities:

| Entity             | Required indexed state                                                                         |
| ------------------ | ---------------------------------------------------------------------------------------------- |
| Revealed rounds    | Existing round identities, closing times, queue/refill events, and retirement                  |
| Random assignments | Owner/card, selection request, pool snapshot, result, expiry, supersession, and consumption    |
| Grading context    | Request policy version, selected portal, path, natural match, gate commitment, PROMO snapshot  |
| Gift               | Immutable contents, creator, current owner or escrow, unopened/opened state, opening recipient |
| Link escrow        | Depositor, public signer, authorization version, expiry, claim/cancel/withdraw transitions     |
| Card provenance    | First gift contract/ID, opening event, permanent PROMO state                                   |
| Presentation       | Raw art version, label context, display revision, renderer version, artifact hashes            |

Reorgs must roll back public projections, including apparent claims and PROMO activation. Link expiry is a timestamp-derived state, not an event that can be waited for. Apply events and cursors atomically and retain historical reads at the validated snapshot. Keep secrets, email, wallet onboarding sessions, private spells, and relay credentials outside public projections.

Update `portalIndex.ts`, `portal-sources.ts`, `portal-projection.ts`, `portal-keys.ts`, `portal-views.ts`, `portal-schema.ts`, `shared-ledger.ts`, `ledger-application.ts`, `action-evidence.ts`, and the worker consumer schema. Update the legacy ledger adapter only where it remains supported; capability-gate unsupported adapters explicitly.

Sponsored transactions have a relayer as `receipt.from`. Evidence must bind the verified recipient/owner authorization and expected events separately from the transaction sender. Do not weaken existing direct grading sender checks globally. Success still requires the canonical receipt and matching applied projections, not just a transaction hash or global indexed head.

### Gift API, relay, and onboarding

Add gift detail/metadata, owned gift inventory, link status, typed-action preparation, relay submission/status, and recipient recovery reads. Add random-selection request/status/quote endpoints separately from gift claiming. Validate prepared actions against fresh onchain state and exact allowed contract/method/argument combinations. The backend never accepts arbitrary sponsored calldata.

Use a durable relay queue with an idempotency key scoped to chain, escrow, gift, link version, action, and recipient. Track broadcast, replacement, canonical receipt, and applied index evidence. Retrying an uncertain submission must reconcile before sending again. Bound gas, per-action spend, and operating budgets; rate-limit sponsorship without restricting direct contract ownership rights.

Fresh browser claim secrets remain local. Disable analytics and third-party scripts on secret-bearing routes, set a restrictive referrer policy, redact fragments and typed authorization material from error reporting, and retain the fragment in the recipient’s address bar so reloading preserves access. The full bearer URL remains in browser history; the application must not send it to the API or store it separately. OAuth/passkey redirects require an explicit secret-continuity design: use short-lived isolated session storage if necessary, never a return URL containing the secret, and clear it after claim/cancellation. Lost local secrets can be replaced only by the depositor through an onchain link change.

Choose an embedded wallet provider after verifying chain support, wallet recovery/export, contract signing, reliable NFT/USDC/ETH receipt, and compatibility with existing wagmi/RainbowKit flows. Existing wallets and newly created wallets must resolve to the same recipient identity through claim, approval, grading signature, and submission. A new wallet with zero ETH must be able to claim and open; subsequent grading can spend the released funds. Do not make paymaster infrastructure a prerequisite if a scoped relay covers the required actions.

Keep verified-email claims and automated email sending optional. If email delivery is implemented, disable link rewriting/tracking and treat the email provider as a bearer-link trust boundary. Delivery retries must not mint another gift or silently rotate the key.

### Metadata and publication

Extend `portalSlab.ts`, `slab.ts`, `worker.ts`, `publication.ts`, the card metadata route, and collection metadata adapters. Version renderer and manifest schemas; retain readers for old artifacts. Publish only verified match/provenance context, never a request parameter or an AI-generated label.

Include machine-readable PROMO status and first gift provenance, per-grading natural match and portal ID, policy version, presentation revision, raw artwork reference/hash, and display artifact commitment. Use conventional NFT attributes for visible labels and structured fields for full provenance.

Gift opening must enqueue publication even when no grading worker job exists. Support ungraded cards and already-graded cards. If publication lags, show a specific preparing state and retry; do not silently serve a newly claimed PROMO display as if it were already finalized. Ensure canonical artifact checks and CDN/cache keys include presentation/renderer versions and label context.

Historical publications remain immutable. Legacy requests keep their original slabs and an explicit legacy distinction state; do not retroactively label every older matching grade as PORTAL MATCH without a separately defined migration.

### Portal Match border treatment

Make the matching reward recognizable in the card image itself, including collection thumbnails, the graded slab, marketplace metadata images, and downloaded artwork. The intended result is a special mixed holo border that preserves the original card's visual identity. Apply it to the card frame within the graded presentation, not merely a generic glow around the web component or the outside of the slab.

| Existing border                             | Proposed matching finish                                                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Standard border                             | A distinct prismatic holo edge with restrained reflective detail                                                   |
| Dark or black special border                | Preserve the dark base and silhouette; fuse iridescent streaks, foil highlights, and luminous edge accents into it |
| Existing colored or metallic special border | Preserve its palette, material, and motifs; combine them with a complementary portal holo treatment                |
| Already decorated with this matching finish | Reuse the recorded finish without stacking it again                                                                |

These are art directions, not new rarity names or claims that every example border already exists in the collection. Approve representative previews using actual supported card artwork before implementation, including a dark-border example and PROMO plus PORTAL MATCH together.

Use a deterministic composition recipe based on the verified original border profile, approved border mask, selected portal theme, and renderer version. Resolve the base profile from authoritative collection/variant artwork configuration, not the spell, a guessed image color, or an AI-invented rarity. Add explicit profile/mask assets where the current artwork pipeline lacks them. The original card border, nameplates, creature, and scores must remain legible; restrict the effect to the intended frame region. Define a conservative, identity-preserving treatment for unknown profiles and gate release on visual coverage of all supported profiles.

Keep raw generated artwork and scoring input unchanged. The match finish is applied during deterministic display publication after confirmed successful grading. Preserve raw-art hashes and historical artifacts; pin the base profile, finish recipe, portal theme, mask/asset commitments, and presentation version in the publication manifest so retries reproduce the same result. Expose a machine-readable border finish attribute alongside the PORTAL MATCH attribute. Its eligibility comes from the same authoritative admission context as the badge, with no separate public border-grant operation.

Publish a strong static holo appearance in the canonical image so the reward survives exports and third-party NFT viewers. The website may add restrained pointer/tilt shimmer as an enhancement; it must remain recognizable without animation, on touch devices, and with reduced motion enabled. Scope effects to avoid double-applying the existing viewer's glitter/foil layers. Portal holo does not set the card's underlying Glitter trait.

Opening a gift containing an already matched card adds PROMO while preserving its existing fused border and match badge. Transfers preserve the finish. Random-route grades keep their existing border treatment under the current badge policy. PROMO alone does not grant the match finish.

Implement the shared composition/finish definitions beside the canonical slab renderer and reuse them across backend publication and frontend previews. Where masks are needed for an embedded card frame, apply them before placing that display image inside the slab. This is presentation metadata and rendering work; no additional onchain border storage is necessary if existing request context already proves the reward.

## Frontend changes

### Portal selection and grading

Add two clear entry choices: “Grade with a random portal” and “Match a revealed portal.” Keep the existing revealed schedule and its exact closing times for the matching route. It is not replaced by a new all-live-portal picker.

The random route lets the user choose an ungraded supported card without trait filtering, request/recover the assignment, see the assigned portal and real artwork, then review the spell, normal grading fee, competition theme, and transaction before payment. Clearly distinguish any random-draw fee from the grading fee. Show waiting, failed, expired, retired-result, and superseded-selection states without implying grading has already started.

The matching route retains existing gate-based card filtering and selected round identity, with “Earn PORTAL MATCH” shown before submission. No portal gets an “Open to all cards” action in this route. PROMO is independent and can appear with either result.

Show an explicitly labeled border-finish preview for the selected card before matching submission, including how its current special border will combine with the holo treatment. Pair it with concise copy such as “Earn a Portal Match badge and an exclusive holo border.” Previews must not fabricate a grade or imply the reward has already been earned.

Update `PortalPage.tsx`, `PortalSchedule.tsx`, `PortalCardPicker.tsx`, `portalCardPicker.ts`, `usePortals.ts`, `lib/portals.ts`, and transaction intent storage. Refresh quote/eligibility after wallet changes, USDC approval, or a stale review. Never silently change mode or portal. A random assignment remains independent of unrelated queue rotations.

Persist chain, deployment/policy, route, assignment or round ID, portal, card, and exact transaction intent for reload recovery. Match submission confirmations to both the request identity and selected portal. Success requires canonical receipts and matching applied projections.

Update portal detail/owner pages, activity, grading history, collection cards/lightboxes, token detail, downloads, and the guide. Explain both labels consistently, remove all-portals-whitelist and unlimited-regrade copy, and show the one-completed-grade policy. Use accessible artwork-led layouts and readable mobile labels.

### Gift creation, claim, and management

Add routes/components for creating a gift, viewing its contents, claiming by link, owned gifts, opening, regifting, and managing an unclaimed link. Reuse shared artwork components, money formatting, wallet state, and transaction evidence patterns.

Creation selects an owned supported card, shows its current art and grade, validates no pending submission, accepts exact USDC/ETH amounts, and reviews approvals and funding. State plainly that opening permanently marks the card PROMO. A normal transfer of the unopened Gift NFT remains available independently of link generation.

The public claim screen shows actual contents before onboarding, then offers “Keep gift unopened” and “Claim & open.” Include precise states for expired, invalidated, already claimed, transaction pending, indexing, publication, and sponsorship unavailable. Never display a consumed link as available merely because an API cache is stale.

After opening, show the received card and funds with a clear grading action for ungraded cards. Portal windows and competition readiness must not block opening. Offer random grading and currently matching revealed rounds, or explain a service/competition pause. For an already-graded gift card, show its grade/history and PROMO presentation without promising another grading.

Link management shows absolute expiry, copied-link sensitivity, cancellation and recovery controls, and the effect of replacing a link. Invalidation becomes effective only when its onchain transaction succeeds. A prior creator cannot manage a gift after the recipient claims it.

Use semantic controls, keyboard focus, readable contrast, reduced-motion support, reserved image dimensions, and optimized approved artwork. Clearly label mockups and previews. Keep private secrets out of screenshots, telemetry, and share previews.

## Upgrade and release plan

### Expected contract impact

| Contract                                                                | Expected action                                                                                                     |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `PortalGrading`                                                         | Upgrade existing proxy; preserve requests, history, balances, nonces, and completion compatibility                  |
| `PortalGradingValidator` or a new admission helper                      | Deploy with the new implementation; validate binding and bytecode impact                                            |
| `PortalRegistry`                                                        | Prefer unchanged utility selection and revealed-window queue; upgrade only if the supported random pool requires it |
| `YunipalMonsters`                                                       | Upgrade existing proxy for permanent ungraded/graded PROMO metadata and restricted notifications                    |
| `PortalCollection`                                                      | Prefer unchanged; preserve its permanently bound claim controller and live/history pools                            |
| `PortalGradingCompetition`                                              | Prefer unchanged; maintain grading proxy address, batch state, and existing liabilities                             |
| Gift custody, link escrow, PROMO registry, random admission coordinator | New deployments with explicit bindings; segregate gift liabilities and randomness refunds                           |
| `BoosterPacks`, `PackRegistry`, randomness dependencies                 | No planned upgrade; regression coverage remains required                                                            |

### Storage and compatibility checkpoint

Build with the repository's pinned release profile and measure every changed/new runtime before full implementation. Extract only well-defined stateless validation if needed. If grading still cannot fit, revise the architecture before building dependent APIs; do not assume a replacement grading address is a harmless fallback, because the collection claim controller and competition are bound to the existing proxy.

Preserve existing field order, types, mapped struct layouts, and inherited storage. Consume each contract's reviewed gap without moving its end. Keep `BoosterAdmin` stateless. Append a reviewed supplemental storage baseline rather than overwrite existing baselines. Initializers must be versioned, restricted, and safe against repetition; implementations remain initializer-locked. These constraints follow the existing storage checker and [OpenZeppelin upgrade guidance](https://docs.openzeppelin.com/upgrades-plugins/writing-upgradeable).

Fork/local upgrade fixtures must contain nonzero portal balances, a partial competition, completed and pending requests, imported card facts, graded cards, the existing twelve-slot revealed-window queue, pending rotation/utility VRF fulfillment, and retired portals. Compare state before/after and complete existing requests using their old bindings. No default field value may silently label an old grade or permit an unsupported admission.

### Deployment sequence

1. Freeze the random-pool, draw cost/redraw policy, incidental-match badge rule, and remaining gift defaults. Prepare reviewed bytecode, storage reports, ABI artifacts, schema migrations, tests, and an unsigned upgrade/configuration manifest. Include expected chain, implementation hashes, proxy bindings, role checks, initialization versions, and preconditions without embedding operator records in Git.
2. Rehearse the full sequence locally against populated legacy state. Test fresh deployment separately; do not run fresh setup against populated proxies. Verify the migration is idempotent and fails on unexpected state.
3. Before any production inspection or execution, read the operator's untracked root `AGENTS.local.md`. Without it, assume no production access. Obtain deployment identities and current state from those private records; do not reuse historical documentation addresses or receipts.
4. Deploy backward-compatible schema/readers and source definitions before activation. Register new event sources from their creation blocks and preserve existing journal/consumer positions. Keep new UI actions disabled until contract and projection capabilities agree.
5. Deploy new helpers, random coordinator, and gift contracts with new admissions, creation, and link issuance disabled. Configure fixed trusted bindings and least-privilege roles. Keep funded gift recovery paths usable where applicable. Provision the relay separately from intake, grader, and upgrade authority.
6. Pause new grading admissions and stop issuing old receipts. Existing completion, publication, and payouts remain operational. Wait for old short-lived receipts to expire and reconcile pending transactions. For a clean competition transition, activate the new admission policy at a batch boundary; existing grading jobs need not be discarded. If already inside a batch, finish it under the old policy before the final pause.
7. Upgrade registry only if random-pool integration requires it, upgrade card metadata integration, and upgrade grading with one-time initialization/configuration under the pause. Revalidate claim-controller and competition bindings, metadata authority, storage, policy versions, and helper addresses. Do not rebind the collection or reset any balance/history.
8. Enable the versioned intake/worker/API capabilities, replay new events, and verify confirmed projections and artifact readiness. Deploy frontend capability checks and then enable new portal admissions. Enable public gift creation and sponsorship only after end-to-end claim/open and PROMO publication checks pass.
9. Run controlled release verification using private operator records. Check a random assignment outside the revealed queue, a random nonmatching submission, a matching revealed-future submission, a rejected nonmatching matching-route attempt, both labels, exact fee destinations, a zero-ETH recipient claim/open, relinking, expiry boundaries, and completion of a legacy job. Record production receipts outside the repository.

Steps involving production are future release actions, not actions performed by this planning task.

### Recovery and monitoring

If a new capability fails, disable its intake/creation/relay/UI entry point and preserve already-owned gifts, recoverable escrows, paid grading jobs, and competition payouts. A frontend rollback cannot make new onchain requests compatible with an old worker. Keep the compatible worker/readers available.

After new-format requests or gifts exist, prefer a forward fix. Downgrading an implementation is safe only after proving it can interpret all state written since upgrade. Never restore an old database snapshot over newer finalized events without canonical replay and reconciliation.

Monitor custody reserves against liabilities, claim/open failures, relay spend and replacement queues, link invalidation lag, index lag/reorg recovery, metadata publication lag, grading bytecode versions, random-versus-matching admissions, selected-portal fee credits, and competition contribution totals. Avoid secrets and recipient email in operational logs.

## Validation and acceptance

| Layer                           | Required coverage                                                                                                                                                                                                                                                                                                            |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admission contracts             | Both routes; unsupported/already-graded cards rejected; matching gates and round closing times; random route independent of windows; stale/forged receipts; retirement; pauses; competition unavailable                                                                                                                      |
| Random coordinator and registry | Snapshot integrity, uniform selection, supported pool, owner/card binding, expiry, supersession, consumption rollback, double use, abandoned draws, correct VRF refunds, retired results, existing queue/refill and pending VRF unchanged                                                                                    |
| Gift custody                    | Atomic funding, exact amounts, ownership, pending-card rejection, transfer/regift, replay, double open, rejected NFT/ETH/USDC receivers, reentrancy, unsolicited assets, aggregate liabilities                                                                                                                               |
| Link escrow                     | Claim/claim-and-open, zero-ETH recipient, copied signature cannot redirect, one winner, expiry at the boundary, cancellation race, replaced secret, deposit-withdraw-deposit, old link never revives, failed action retry                                                                                                    |
| Provenance and labels           | Write-once first PROMO, repeated gifts, ungraded PROMO, gifted existing grade, both labels, random route badge policy, one-grade rejection, transfers, legacy publications, raw AI input unchanged                                                                                                                           |
| Match border                    | Standard/dark/metallic profile coverage; preserved base identity; no effect outside approved frame masks; reproducible manifest/artifact hashes; no repeated stacking; static/export/mobile/reduced-motion visibility; PROMO addition preserves match finish; random route cannot acquire it through presentation parameters |
| Indexer and backend             | Selected portal in quote/intake/worker, mixed legacy/new ABI events, reorgs, release identity changes, same-block ordering, duplicate jobs, crash/retry, relay sender versus recipient, canonical publication                                                                                                                |
| Economics                       | Selected portal receives its fee, ordinary competition contribution/ranking/theme remains, gift and portal liabilities separate, sponsorship never reduces contents, all payment legs revert together                                                                                                                        |
| Frontend                        | Real wallet and embedded onboarding, navigation/reload, wallet/network changes, stale approval, random-result recovery, revealed-round expiry, exact lock reasons, disabled sponsorship, expired/claimed link, accessible mobile layouts                                                                                     |
| Upgrade                         | Storage prefixes/gap ends, runtime size, initializer access, existing balances/history, pending completions and signatures, scheduled rounds, source/schema migration, new-format rollback limitations                                                                                                                       |

Use deterministic AI/VRF fixtures for accounting and the existing 111-entry challenge flow, with admissions distributed across eligible portals. Keep a small separately authorized provider sample for rendering/quality integration; no paid AI or public-chain transactions in default checks.

Extend the existing CI workflow and scripts rather than creating a parallel validation path. Planned checks include `FOUNDRY_PROFILE=permit forge test --root contracts/boosters`, `scripts/portals/check-storage.py`, `scripts/portals/check-release.py`, generated ABI consistency, portal unit/PostgreSQL/shared-indexer/local-browser suites, frontend and backend type checks, and the canonical frontend build. Add focused gift and upgrade suites to the same release gates. These are future implementation checks, not test results for this document.

Release acceptance requires end-to-end evidence that a new user can open a funded gift without prior ETH, receive the exact assets and visible permanent PROMO provenance, select a permitted portal, pay normal fees, and receive the correct grading labels. Existing owners must retain their portal balances, paid jobs, card identities, and history.

## Implementation order

| Phase | Deliverable                                                                                                                                                | Completion gate                                                                                              |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| 0     | Exact newer release baseline, random-pool and draw semantics, versioned admission model, gift/link semantics, metadata design, fresh size/storage baseline | Resolve architecture before dependent code                                                                   |
| 1     | Random coordinator, admission/helper changes, preserved revealed-round matching                                                                            | Both routes, legacy completion, one-grade policy, bytecode, storage, ABI pass                                |
| 2     | Shared schemas, random status/quote/intake, indexer evidence, worker context, PORTAL MATCH badge and fused holo border                                     | Route and assigned/selected portal survive through publication; approved border profiles render consistently |
| 3     | Gift custody, link escrow, PROMO registry, card metadata upgrade                                                                                           | Funding/claims/provenance invariants and upgrade tests pass                                                  |
| 4     | Gift API, relay, publication pipeline, embedded onboarding                                                                                                 | Zero-ETH wallet can claim/open and recover from retries                                                      |
| 5     | Random grading flow, preserved matching selector, gift flows, collection/history labels, accessibility and copy                                            | Browser flows pass against actual local contracts and projections                                            |
| 6     | Combined migration rehearsal, release manifests, audit of changed contract boundaries, operational runbook                                                 | Reviewed release package with compatibility and recovery evidence                                            |

Portal access and gifts can be delivered in separate reviewed changes, but launch claims must reflect which capabilities are actually enabled. Do not advertise permanent all-portals access or a guaranteed number of grades.

## Remaining decisions

The working direction is random portal grading without trait or window restrictions, optional existing revealed-round matching with PORTAL MATCH, public transferable gifts, permanent PROMO on opening, and one-year invalidatable bearer links. The existing matching schedule remains intact. No decision about a new set of eleven portals is needed.

Resolve these implementation details before their dependent work:

1. Confirm the random pool: proposed default is all supported live portal NFTs with configured pricing and transformation policies. This is separate from the revealed-window queue.
2. Confirm PORTAL MATCH is exclusive to the matching route, even when a random assignment happens to match. The plan currently uses that interpretation.
3. Set VRF funding/sponsorship, assignment lifetime, and explicit redraw policy. Recommended flow draws before collecting grading USDC and permits abandoning a draw without a grading charge; the randomness cost still exists.
4. Confirm one year means 365 days from onchain link activation, with depositor recovery/replacement only while unclaimed.
5. Set any gift creation fee and minimum USDC/ETH amounts. The current planning default is no creation fee, positive amounts, and self-gifting allowed. Gift funding is not a conversion fee.
6. Select embedded onboarding and sponsorship limits. Email delivery and verified-email restrictions remain optional.

Preserve the newer one-completed-grade policy and competition pauses by default. Changing either requires a separate product decision and corresponding contract/API/economics review. Finalize badge artwork and representative fused holo border previews without altering the two labels' meanings.
