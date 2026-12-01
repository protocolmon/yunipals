import { useState } from "react";
import { Expand } from "lucide-react";
import { CardLightbox } from "@/components/CardLightbox";
import { CardArtworkLoader } from "@/components/CardArtworkLoader";
import type { CardArtwork } from "@/components/BoosterCardViewer";
import { cardArtworkCutoutStyle } from "@/lib/cardArtworkCutout";
import { cn } from "@/lib/utils";

/** Static card artwork that opens the shared large tilt view. */
export function ExpandableCardArtwork({
  image,
  label,
  effect,
  className
}: {
  image: string;
  label: string;
  effect?: CardArtwork["effect"];
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [loadedSource, setLoadedSource] = useState<string | null>(null);
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const imageReady = loadedSource === image;
  const imageFailed = failedSource === image;
  return (
    <>
      <button
        type="button"
        aria-label={`View ${label} larger`}
        aria-haspopup="dialog"
        onClick={() => setExpanded(true)}
        className={cn(
          "group relative block aspect-[2/3] w-full cursor-zoom-in rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-grape",
          className
        )}
      >
        {!imageReady && !imageFailed && (
          <CardArtworkLoader
            label={label}
            className="absolute inset-0 h-full"
          />
        )}
        {imageFailed && (
          <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-lavender/20 p-3 text-center text-sm text-muted">
            Artwork unavailable
          </span>
        )}
        <img
          src={image}
          style={cardArtworkCutoutStyle(image)}
          alt={label}
          width={1024}
          height={1536}
          loading="lazy"
          decoding="async"
          className={cn(
            "card-artwork-cutout aspect-[2/3] w-full rounded-2xl object-contain",
            (!imageReady || imageFailed) && "opacity-0"
          )}
          onLoad={() => setLoadedSource(image)}
          onError={() => setFailedSource(image)}
        />
        <span className="absolute right-2 top-2 rounded-full bg-white/90 p-2 text-grape shadow-sm group-hover:bg-white">
          <Expand size={16} aria-hidden="true" />
        </span>
      </button>
      {expanded && (
        <CardLightbox
          artwork={{ image, name: label, effect }}
          label={label}
          onClose={() => setExpanded(false)}
        />
      )}
    </>
  );
}
