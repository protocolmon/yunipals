# Daily portal rotations

Daily mode selects one portal for each UTC calendar date. It accepts eligible cards from 00:00 UTC until the following midnight. Today's draw can arrive late; its closing time never moves. Tomorrow can be revealed in advance, but cannot accept entries early. A redeemed selection stays closed for that date rather than drawing a replacement.

The registry keeps the existing collection, grading contract, fees and pending grading jobs. Daily draws use the existing funded Chainlink randomness, snapshot the eligible pool, and exclude the previous day's selected portal when another portal is available. `requestRotation` prepares today's missing draw first, otherwise tomorrow's; `prepareDailyPortal` can explicitly request either date. Each date can be requested only once. The existing randomness recovery path resolves the same draw without extending its date.

## Upgrade and rollout

1. Stop the operator's legacy portal refill work while preserving daily crew work and any pending transaction journal. Resolve pending randomness and let all old windows expire.
2. Test storage compatibility and the exact implementation on a fork. Deploy and source-verify the implementation.
3. Release the compatible API, status projection and frontend. They continue to support the existing schedule until the registry reports daily mode at an indexed block.
4. The registry administrator calls `upgradeToAndCall(implementation, initializeDailySchedule())`. The initializer rejects an undrained schedule or pending rotation and cannot run twice.
5. Wait for canonical indexer confirmation and the indexed portal status to report `dailySchedule: true` before completing activation. Pin the keeper to the new implementation/runtime and enable its daily schedule policy with refill threshold one.
6. Fund the dedicated keeper wallet, verify today's draw and tomorrow's preview, and verify that tomorrow rejects submissions until midnight.

Frontend reads remain indexer-backed. The status projection advances already-indexed rounds by time; stale snapshots disable payable actions. Deployment pages read server observations and do not read chain RPC from the browser.

The deployed portal NFT metadata may retain its original description. Current scheduling rules are shown on the grading page; changing historical NFT artwork/metadata is outside this upgrade.
