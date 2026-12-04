# Active portal display

`GET /v1/portals`, including `?roundId=…`, reads PostgreSQL only. The grading
page's active-portal loader no longer waits for contract reads or live RPC
readiness checks on each poll. Quotes, random draws and submissions retain their
existing live checks. API runtime startup still validates chain configuration.

The existing `portal-competition-index` consumer also maintains the private
`portal_v8_status_read` table. It captures current and revealed rounds, portal
metadata, fees and configuration at the shared indexer's confirmed block. It
refreshes after indexed portal events change, and at least once per minute when
its dependencies are healthy. It polls every five seconds; unchanged passes
skip RPC. All background reads use the existing budget gateway and free-first
fallback policy. No AI generation, signing or new service is required.

Publication checks indexed round/payment readiness and the canonical block and
source generation before atomically replacing the snapshot. HTTP reads verify
the stored source witness using the database. Window transitions and countdowns
are derived from recorded timestamps, so they do not wait for another refresh.
Expired links remain closed, including older rounds read from indexed history.
Unknown rounds fail clearly; none trigger an RPC fallback.

Newer indexed events or a snapshot older than two minutes keep the prior display
visible with `indexing: true`, `open: false`, and rotation actions disabled.
Missing snapshots or invalidated canonical history return 503. The displayed
`asOfBlock` and `indexedThroughBlock` identify the snapshot's actual boundary.
Live quote validation remains authoritative before payment.

## Rollout

1. Run `portals:migrate` with the normal migration role. It creates the additive
   application table and grants API reads and worker writes. No shared source
   identity, historical replay, or existing database reset is needed.
2. Package the updated `portal-competition-index` consumer and run
   `portals:competitions --once` with its existing environment. Confirm both the
   competition and portal snapshots populate, then run the supervised consumer.
3. Deploy the updated portal API only after the snapshot is present. Verify
   default and selected-round responses, window rollover, and live quote checks.
   Monitor snapshot age and consumer retry logs. Use the private operations
   repository for deployment-specific commands and evidence.
4. Rollback can restore the previous API and consumer. Leave the additive table
   in place; no replay or data deletion is required.
