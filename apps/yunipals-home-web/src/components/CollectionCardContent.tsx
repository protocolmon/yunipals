import type { ReactNode } from "react";

import { ChainBadge } from "@/components/ui/ChainBadge";
import { cn } from "@/lib/utils";

const artworkBackgrounds: Record<string, string> = {
  Yellow: "from-amber-100 to-amber-50",
  Green: "from-mint to-emerald-50",
  Blue: "from-sky to-sky/20",
  Red: "from-rose-100 to-rose-50",
  Purple: "from-fuchsia-100 to-violet-50",
  Black: "from-slate-200 to-slate-100"
};

export const collectionCardClassName =
  "group relative overflow-hidden rounded-card border border-line bg-white shadow-card transition duration-300 motion-safe:hover:-translate-y-1 hover:shadow-cardHover";

export function CollectionCardContent({
  artwork,
  name,
  subtitle,
  color,
  badges,
  children
}: {
  artwork: ReactNode;
  name: string;
  subtitle: string;
  color?: string;
  badges: { label: string; accent?: boolean }[];
  children?: ReactNode;
}) {
  return (
    <>
      <div
        className={cn(
          "relative aspect-square overflow-hidden bg-gradient-to-br",
          artworkBackgrounds[color ?? ""] ?? "from-lavender/40 to-lavender/10"
        )}
      >
        <div className="mx-auto h-full w-2/3">{artwork}</div>
        <ChainBadge
          chainId="base"
          className="absolute left-2.5 top-2.5 px-2.5 py-1"
        />
      </div>
      <div className="p-4">
        <p className="truncate text-sm font-extrabold text-ink">{name}</p>
        <p className="mt-1 text-xs font-semibold text-muted">{subtitle}</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {badges.map(({ label, accent }) => (
            <span
              key={label}
              className={cn(
                "rounded-full px-2 py-1 text-[11px]",
                accent
                  ? "bg-cyanx/15 font-bold text-bluex"
                  : "bg-line/60 font-semibold text-ink/65"
              )}
            >
              {label}
            </span>
          ))}
        </div>
        {children}
      </div>
    </>
  );
}
