import { useState } from "react";
import { Expand } from "lucide-react";
import { CardLightbox } from "@/components/CardLightbox";
import { CardArtworkLoader } from "@/components/CardArtworkLoader";
import { cn } from "@/lib/utils";

export function ExpandablePackArtwork({
  image,
  label,
  alt,
  priority = false
}: {
  image: string;
  label: string;
  alt: string;
  priority?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [loadedImage, setLoadedImage] = useState<string>();
  const [failedImage, setFailedImage] = useState<string>();
  if (failedImage === image)
    return (
      <div
        role="status"
        className="flex aspect-[2/3] w-56 max-w-full items-center justify-center rounded-lg bg-lavender/30 p-6 text-center text-sm text-muted sm:w-72"
      >
        The pack preview is unavailable. You can still open your pack.
      </div>
    );
  return (
    <>
      <button
        type="button"
        aria-label={`View ${label} larger`}
        aria-haspopup="dialog"
        onClick={() => setExpanded(true)}
        className="group relative block w-56 max-w-full cursor-zoom-in rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-grape sm:w-72"
      >
        {loadedImage !== image && (
          <CardArtworkLoader
            label={label}
            message="Loading your pack…"
            className="absolute inset-0"
          />
        )}
        <img
          src={image}
          alt={alt}
          width={1024}
          height={1536}
          loading={priority ? "eager" : "lazy"}
          {...{ fetchpriority: priority ? "high" : "auto" }}
          decoding="async"
          draggable={false}
          onLoad={() => setLoadedImage(image)}
          onError={() => setFailedImage(image)}
          className={cn(
            "aspect-[2/3] w-full rounded-lg object-contain drop-shadow-xl",
            loadedImage !== image && "opacity-0",
            priority && "motion-safe:animate-float"
          )}
        />
        <span className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-white/30 bg-ink/90 px-3 py-2 text-xs font-bold text-white shadow-sm transition-colors group-hover:bg-ink">
          <Expand size={16} aria-hidden="true" />
          View larger
        </span>
      </button>
      {expanded && (
        <CardLightbox
          artwork={{ image, name: label }}
          label={label}
          subject="pack"
          onClose={() => setExpanded(false)}
        />
      )}
    </>
  );
}
