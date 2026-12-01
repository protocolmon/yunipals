import {
  portalColorNames,
  portalTypeNames
} from "@protopals/yunipals-market-core/portals";
import type { OwnedPortal } from "@/lib/portals";
import { cn } from "@/lib/utils";

export function PortalRequirements({
  gates,
  compact = false
}: {
  gates: OwnedPortal["gates"];
  compact?: boolean;
}) {
  const traits = [
    {
      kind: "Color",
      label: portalColorNames[gates.colorGate],
      image: `color-${portalColorNames[gates.colorGate].toLowerCase()}`
    },
    {
      kind: "Species",
      label: portalTypeNames[gates.typeGate],
      image: `species-${portalTypeNames[gates.typeGate].toLowerCase()}`
    },
    {
      kind: "Finish",
      label: gates.glitterGate ? "Glitter" : "Any finish",
      image: gates.glitterGate ? "finish-glitter" : "any"
    },
    {
      kind: "Horn",
      label: gates.diamondGate ? "Diamond horn" : "Any horn",
      image: gates.diamondGate ? "horn-diamond" : "any"
    }
  ];
  return (
    <span
      role="group"
      aria-label="Entry requirements"
      className={cn("mt-2 grid gap-2", compact ? "grid-cols-4" : "grid-cols-2")}
    >
      {traits.map((trait) => (
        <span
          key={trait.kind}
          title={`${trait.kind}: ${trait.label}`}
          className={cn(
            "min-w-0 rounded-lg text-center",
            compact ? "p-1" : "bg-white/75 p-2"
          )}
        >
          <img
            src={`/images/adventure-traits/${trait.image}-v1.webp`}
            alt=""
            width={400}
            height={400}
            loading="lazy"
            decoding="async"
            className={cn(
              "mx-auto rounded-lg object-cover",
              compact ? "h-8 w-8" : "h-12 w-12"
            )}
          />
          <span
            className={cn(
              compact
                ? "sr-only"
                : "mt-1 block whitespace-normal text-xs font-semibold"
            )}
          >
            {trait.label}
          </span>
        </span>
      ))}
    </span>
  );
}

export function PortalMatchBadge({
  label,
  positive
}: {
  label: string;
  positive: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-1 text-xs font-bold",
        positive ? "bg-mint text-ink" : "bg-white/75 text-muted"
      )}
    >
      {label}
    </span>
  );
}
