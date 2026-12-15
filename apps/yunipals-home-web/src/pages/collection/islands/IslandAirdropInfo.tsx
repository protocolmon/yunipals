import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";

import { Address, FOCUS, HEADING, LABEL } from "@/components/detail/atoms";
import { Journey, type JourneyStep } from "@/components/detail/Journey";
import { TokenArtwork } from "@/components/TokenArtwork";
import { ChainLogo } from "@/components/ui/ChainLogo";
import { formatInteger } from "@/lib/format";
import {
  fetchIsland,
  islandDetailHref,
  type IslandCollectionId,
  islandOwnerHref,
  type IslandToken
} from "@/lib/islandsIndexer";
import { cn } from "@/lib/utils";

const BLOCK_LINK = cn(
  "rounded underline decoration-ink/25 underline-offset-[3px] hover:decoration-ink",
  FOCUS
);

type Twin = {
  collectionId: IslandCollectionId;
  chain: "ethereum" | "base";
  role: string;
  name: string;
  tokenId: string;
  image: string | null;
};

/** One island of the pair: this page's, or a link to its twin. */
function TwinTile({ twin, here }: { twin: Twin; here?: string }) {
  const body = (
    <>
      <span className="block aspect-square overflow-hidden rounded-xl bg-lavender/30">
        <TokenArtwork src={twin.image} alt={`${twin.name} #${twin.tokenId}`} />
      </span>
      <span className="mt-2.5 flex items-center gap-1.5">
        <ChainLogo chainId={twin.chain} className="h-3 w-3 shrink-0" />
        <span className={cn(LABEL, "text-grape")}>{twin.role}</span>
      </span>
      <span className="mt-0.5 line-clamp-2 text-sm font-extrabold leading-snug text-ink">
        {twin.name}
      </span>
      <span
        className={cn(
          "mt-1 inline-flex items-center gap-1 text-xs font-bold",
          here ? "text-muted" : "text-ink"
        )}
      >
        {here ?? (
          <>
            Open the twin
            <ArrowUpRight aria-hidden="true" size={13} />
          </>
        )}
      </span>
    </>
  );
  const box = "min-w-0 rounded-2xl p-2.5";
  if (here)
    return (
      <div
        aria-current="page"
        className={cn(box, "bg-white ring-2 ring-grape/30")}
      >
        {body}
      </div>
    );
  return (
    <Link
      to={islandDetailHref(twin.tokenId, twin.collectionId)}
      className={cn(
        box,
        "block border border-ink/10 bg-white/70 transition-colors hover:bg-white",
        FOCUS
      )}
    >
      {body}
    </Link>
  );
}

/**
 * The Ethereum original and its Base airdrop side by side, then how the
 * airdrop happened, as a short timeline.
 */
export function IslandAirdropInfo({
  token,
  name
}: {
  token: IslandToken;
  name: string;
}) {
  const counterpart = token.counterpart;
  const twinDetail = useQuery({
    queryKey: [counterpart?.collectionId, "token", counterpart?.tokenId],
    queryFn: ({ signal }) =>
      fetchIsland(counterpart!.tokenId, signal, counterpart!.collectionId),
    enabled: Boolean(counterpart),
    staleTime: 60_000,
    retry: 1
  });
  if (!counterpart || !token.airdrop) return null;
  const airdrop = token.airdrop;
  const twinToken = twinDetail.data?.token;
  const onBase = token.collectionId === "base-islands-v2";
  const role = (chain: "ethereum" | "base") =>
    chain === "base" ? "Airdrop" : "Original";
  const self: Twin = {
    collectionId: token.collectionId,
    chain: onBase ? "base" : "ethereum",
    role: role(onBase ? "base" : "ethereum"),
    name,
    tokenId: token.tokenId,
    image: token.metadata?.image || null
  };
  const twin: Twin = {
    collectionId: counterpart.collectionId,
    chain: counterpart.chain,
    role: role(counterpart.chain),
    name:
      twinToken?.metadata?.name ||
      `${twinToken?.edition || token.edition || "Yunipals"} Island`,
    tokenId: counterpart.tokenId,
    image: twinToken?.metadata?.image || null
  };
  const [left, right] = onBase ? [twin, self] : [self, twin];
  const tile = (item: Twin) => (
    <TwinTile twin={item} here={item === self ? "You are here" : undefined} />
  );
  const txLink = (hash: string, label: string) => (
    <a
      href={`https://basescan.org/tx/${hash}`}
      target="_blank"
      rel="noreferrer"
      title="View the transaction on BaseScan"
      className={BLOCK_LINK}
    >
      {label}
    </a>
  );

  const steps: JourneyStep[] = [
    {
      key: "snapshot",
      when: "6 Aug 2026",
      title: "Ethereum snapshot",
      note: (
        <>
          <a
            href={`https://etherscan.io/block/${airdrop.snapshotBlock}`}
            target="_blank"
            rel="noreferrer"
            title="View the block on Etherscan"
            className={BLOCK_LINK}
          >
            Block {formatInteger(airdrop.snapshotBlock)}
          </a>
          <span>· staked islands counted</span>
        </>
      )
    },
    {
      key: "airdrop",
      when: "First airdrop",
      title: (
        <>
          Airdropped to{" "}
          <Address
            value={airdrop.recipient}
            href={islandOwnerHref(airdrop.recipient, "base-islands-v2")}
          />
        </>
      ),
      note: (
        <>
          Base ·{" "}
          {txLink(
            airdrop.mintTransactionHash,
            `Block ${formatInteger(airdrop.mintBlock)}`
          )}
        </>
      )
    }
  ];
  if (token.replacement) {
    const replacement = token.replacement;
    steps.push({
      key: "replacement",
      when: "Reveal",
      title: (
        <>
          Airdropped again to{" "}
          <Address
            value={replacement.recipient}
            href={islandOwnerHref(replacement.recipient, "base-islands-v2")}
          />
        </>
      ),
      note: (
        <>
          Replacement collection, same token ID and artwork ·{" "}
          {txLink(
            replacement.mintTransactionHash,
            `Block ${formatInteger(replacement.mintBlock)}`
          )}
          <span>·</span>
          <a
            href={`https://basescan.org/token/${replacement.sourceContract}?a=${token.tokenId}`}
            target="_blank"
            rel="noreferrer"
            className={BLOCK_LINK}
          >
            Replaced NFT
          </a>
        </>
      )
    });
  }

  return (
    <section aria-labelledby="island-twin-heading">
      <h2 id="island-twin-heading" className={HEADING}>
        Twin islands
      </h2>
      <p className="mt-1 text-[13px] leading-relaxed text-muted">
        The Ethereum original and its Base airdrop are separate NFTs. Each can
        live in a different wallet, and moving one does not move the other.
      </p>
      <div className="mt-4 grid max-w-lg grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3">
        {tile(left)}
        <span
          aria-hidden="true"
          className="grid h-9 w-9 place-items-center rounded-full bg-white text-grape shadow-sm ring-1 ring-ink/10"
        >
          <ArrowLeftRight size={16} />
        </span>
        {tile(right)}
      </div>

      <h3 className="mt-6 text-[15px] font-extrabold text-ink">
        How the twin was made
      </h3>
      <Journey steps={steps} />
    </section>
  );
}
