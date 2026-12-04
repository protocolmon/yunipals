# Indexed grading and gift selection

`GET /v1/boosters/portal-cards` provides display-only card eligibility for both
pickers and the selected card's portal-match badges. It shares the counts API's
completed-block, source-binding and readiness checks. It does not call RPC.

Parameters: `owner`, `grading`, `collection`, optional `after` (numeric token ID),
optional `tokenId` (exact lookup), and up to eleven comma-separated `portalIds`.
Results contain at most twelve cards, a continuation cursor, source pack IDs and
per-source matching portal IDs. Pagination is over available owned cards; clients
continue through pages with no qualifying matches.

The query uses existing ownership, card facts, portal requirements, completed
and pending grades, reservations, and fusion/singularity source projections.
All gates must match the same source. Random grading and gifts require every
source to be known and compatible; a portal match needs one compatible source.
An unavailable or incomplete index returns an error, not an empty wallet.

## Remaining live reads

- Different pack types can share artwork. `TypeActivated` does not expose the
  artwork hash used by `compatiblePack`, so the browser checks each distinct
  foreign pack/reference pair once, with a bounded 60-second cache. Same-pack
  cards need no compatibility RPC. Failed checks are not cached as nonmatches.
- Metadata still uses the canonical per-card endpoint to preserve PROMO and
  evolved artwork. This endpoint can perform backend chain reads; this change
  removes eligibility reads, not all artwork-related RPC.
- Immediate gift-to-grading deep links retain their narrow current-chain lookup
  so the recipient need not wait for ownership indexing.
- Quotes, approvals and transaction submission retain their current live checks.
  Indexed eligibility is not transaction authorization.

## Release

Deploy the updated booster/API reader before the frontend that uses this route.
No database migration, historical replay, contract change or indexing-worker
restart is required. Existing portal/evolution source coverage must be ready.

Tests cover SQL eligibility, transferred/burned/busy/graded cards, pagination,
singularity ancestry, context validation, missing facts, compatibility failures,
keyboard selection, artwork, scrolling and fresh checks before gift creation.
