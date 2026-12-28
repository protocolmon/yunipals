import { useArenaDeployment, useArenaRequest } from "@/lib/arenaDeployment";
import { useQuery } from "@tanstack/react-query";
import { ArenaPageHeader } from "./ArenaPageHeader";
import { ArenaLoading } from "./ArenaFeedback";

export function ArenaRulesPage() {
  const deployment = useArenaDeployment();
  const arenaRequest = useArenaRequest();
  const rules = useQuery({
    queryKey: ["arena-live", deployment.scope, "rules"],
    queryFn: ({ signal }) =>
      arenaRequest<{ rulesHash: string; manifest: unknown }>(
        "/rules",
        undefined,
        signal
      ),
    enabled: !!deployment.apiUrl,
    staleTime: 60000
  });
  return (
    <main className="mx-auto max-w-6xl px-5 pb-20 pt-8 sm:pt-10 text-ink">
      <ArenaPageHeader
        title="How the Arena works"
        description="From your first entry to your final reward: the rules, costs and timing of a battle."
      />
      <div className="space-y-6">
        <section className="rounded-card border border-line bg-white p-6">
          <h2 className="text-xl font-bold">Enter with your Yunipal</h2>
          <p className="mt-3 text-muted">
            Four different Yunipal NFTs fight two semifinals and a final. The
            bracket follows entry order: seats 1–2 and seats 3–4. A wallet can
            enter multiple NFTs. Each NFT can occupy one active seat and stays
            in your wallet.
          </p>
          <p className="mt-3 text-muted">
            Entry costs {deployment.entry} USDC on Base. A full tournament pays{" "}
            {deployment.champion} USDC to the champion, 1 USDC to the island
            hosting beneficiary and 1 USDC for AI production (75% / 12.5% /
            12.5%). Wallet transactions also require Base ETH for gas.
          </p>
          {
            <p className="mt-3 text-muted">
              The first successful entrant also pays the quoted island draw fee
              in ETH. Later entrants pay no draw fee. Unused ETH is returned
              automatically; if your wallet rejects the transfer, you can claim
              that refund separately. The oracle fee already spent is not
              refunded if the battle expires.
            </p>
          }
        </section>
        <section className="rounded-card border border-line bg-white p-6">
          <h2 className="text-xl font-bold">An island selected by VRF</h2>
          <p className="mt-3 text-muted">
            The first entry requests one verifiable island draw. All 898
            revealed Base islands are eligible. Each Genesis island has three
            tickets and each Personal island has one: 1,948 tickets in total.
            The island is never rerolled.
          </p>
          <p className="mt-3 text-muted">
            Terrain, cover and the island's published combat profile affect how
            actions can work. Cosmetic rarity grants no free damage or new
            powers. The island resident stays off the fighting surface and does
            not attack.
          </p>
        </section>
        <section className="rounded-card border border-line bg-white p-6">
          <h2 className="text-xl font-bold">Write your own strategy</h2>
          <p className="mt-3 text-muted">
            Once all four fighters and the island are ready, you have up to 24
            hours to submit a custom strategy of up to 2,400 characters. Include
            attacks, defenses and conditional plans for the final. Each
            submission locks.
          </p>
          <p className="mt-3 text-muted">
            The server stores strategies privately until the complete input is
            frozen. Its operator can read them. Missing the deadline assigns
            your fighter an automatic legal attack; your full entry stays in the
            pool. Player and automatic strategies are revealed together after
            confirmation.
          </p>
        </section>
        <section className="rounded-card border border-line bg-white p-6">
          <h2 className="text-xl font-bold">
            One result, then a four-page comic
          </h2>
          <p className="mt-3 text-muted">
            The central AI referee interprets both players' strategies under the
            same health, energy, damage, range and timing limits. Winged
            fighters fly. Fighters and the island reset between matches. Exact
            ties use the published priority shown before strategy submission.
          </p>
          <p className="mt-3 text-muted">
            The bracket and champion are fixed before producing a cover and
            three illustrated battle pages: both semifinals and the final. Each
            page follows the accepted result and the fighters’ condition after
            that match. Artwork never changes the result. The champion’s
            entering wallet receives a comic NFT in a separate collection.
            Everyone can read all four pages and download the PDF. Comics do not
            support grading. Rewards unlock when publication and the NFT award
            are confirmed by the indexer; a production delay keeps them pending.
          </p>
          <p className="mt-3 text-muted">
            VRF proves the island draw. AI adjudication is centralized. Results
            are public onchain; hiding them on the website is a viewing
            preference.
          </p>
        </section>
        <section className="rounded-card border border-line bg-white p-6">
          <h2 className="text-xl font-bold">
            Deadlines, ownership and refunds
          </h2>
          <ul className="mt-3 list-disc space-y-3 pl-5 text-muted">
            <li>
              The first entry starts a seven-day joining window. An unfilled
              lobby refunds every entrant in full. An empty lobby has no running
              deadline.
            </li>
            <li>
              There are no early withdrawals. A missed strategy uses an
              automatic attack and continues the tournament.
            </li>
            <li>
              The server has a fixed 24-hour recovery window after the strategy
              deadline to freeze input. Failure to advance within it allows full
              refunds. Once frozen, the referee has 24 hours to settle a result;
              a missed referee deadline also allows full refunds.
            </li>
            <li>
              The entering wallet keeps its entry and prize if the NFT is later
              sold or gifted.
            </li>
            <li>
              The hosting beneficiary is the island owner when selection is
              finalized. Later transfers do not move that tournament's reward. A
              burned or unavailable island keeps the same draw and sends its
              hosting share to the recorded operations treasury.
            </li>
            <li>
              Refunds and rewards become available after their transactions are
              indexed. A claim withdraws your combined available USDC balance.
            </li>
          </ul>
        </section>
        <details className="rounded-card border border-line p-6">
          <summary className="cursor-pointer font-semibold">
            Published rules version
          </summary>
          {deployment.apiUrl && rules.isPending ? (
            <div className="mt-4">
              <ArenaLoading label="Loading published rules…" />
            </div>
          ) : deployment.apiUrl && rules.isError ? (
            <p role="alert" className="mt-4">
              The live rules service is unavailable. The published launch copy
              is available below.{" "}
              <button
                className="font-semibold underline"
                onClick={() => void rules.refetch()}
              >
                Try again
              </button>
            </p>
          ) : rules.data ? (
            <>
              <p className="mt-4 break-all font-mono text-xs text-muted">
                {rules.data?.rulesHash}
              </p>
              <a
                href={`${deployment.apiUrl}/rules`}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-block font-semibold underline"
              >
                View complete rules manifest
              </a>
            </>
          ) : null}
          {/* Only an Arena with a service has a manifest to open. */}
          {deployment.apiUrl && (
            <>
              <a
                href={`${deployment.apiUrl}/rules`}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-block font-semibold underline"
              >
                Read the published launch manifest
              </a>
              <p className="mt-2 text-sm text-muted">
                Compare its rules hash with the hash recorded for your
                tournament.
              </p>
            </>
          )}
        </details>
      </div>
    </main>
  );
}
