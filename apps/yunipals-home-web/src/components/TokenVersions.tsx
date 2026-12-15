import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { environment } from "@/environment";
import { collectionChainDetails } from "@/data/chains";
import {
  fetchVersionCapabilities,
  fetchVersionSummaries,
  monsterAssetKey
} from "@/lib/monsterVersions";
import type { YunipalToken } from "@/lib/yunipalsIndexer";
import { Parachute } from "@/components/ui/Parachute";

/** Relationship reads are limited to an individual Base NFT's detail page. */
export function TokenVersionInfo({ token }: { token: YunipalToken }) {
  const enabled = environment.monsterVersionsEnabled && token.chain === "base";
  const capabilities = useQuery({
    queryKey: ["monster-version-capabilities"],
    queryFn: ({ signal }) => fetchVersionCapabilities(signal),
    enabled,
    staleTime: 60_000,
    retry: false
  });
  const key = monsterAssetKey(token);
  const summary = useQuery({
    queryKey: [
      "monster-version-summary",
      capabilities.data?.revision,
      key,
      token.lifecycle
    ],
    queryFn: ({ signal }) => fetchVersionSummaries([token], signal),
    enabled: enabled && Boolean(capabilities.data),
    staleTime: 30_000,
    retry: false
  });
  const info = enabled && capabilities.data ? summary.data?.[key] : undefined;
  const original = info?.versions.find(
    (version) => version.role === "original"
  );
  if (!enabled) return null;
  if (capabilities.isError || summary.isError)
    return (
      <p className="mt-4 text-[13px] text-muted">
        Original NFT information is temporarily unavailable.
      </p>
    );
  if (!original || info?.role !== "airdrop") return null;
  const originalChain = collectionChainDetails[original.chain].label;
  return (
    <section
      className="mt-4 rounded-2xl border border-bluex/15 bg-bluex/5 px-4 py-3 text-[13px] leading-relaxed text-ink/80"
      aria-label="Original NFT"
    >
      <h2 className="flex items-center gap-1.5 font-bold text-bluex">
        <Parachute className="h-3.5 w-3.5 shrink-0" />
        Airdropped from an original on {originalChain}
      </h2>
      <p className="mt-1">
        Each NFT has its own owner. Buying or transferring one does not include
        the other.
      </p>
      <p className="mt-2">
        <Link
          to={`/collection/${original.chain}/${original.tokenId}`}
          className="rounded font-bold text-ink underline underline-offset-[3px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-badge"
        >
          View {originalChain} original
          {original.chain !== "solana" && ` #${original.tokenId}`} →
        </Link>
        {original.burned && !original.unavailable && (
          <span className="ml-2 text-[10px] font-extrabold uppercase tracking-widest text-red-600">
            Burned
          </span>
        )}
        {original.unavailable && (
          <span className="ml-2 text-muted">Ownership unavailable</span>
        )}
      </p>
    </section>
  );
}
