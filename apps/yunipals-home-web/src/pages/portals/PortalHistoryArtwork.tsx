import { useState } from "react";

import { CardArtworkLoader } from "@/components/CardArtworkLoader";
import { portalImage } from "@/lib/portals";
import { cn } from "@/lib/utils";

/** Use the published preview in the page; the viewer retains the full slab. */
export function PortalHistoryArtwork({
  image,
  thumbnail,
  label,
  priority
}: {
  image: string;
  thumbnail?: string;
  label: string;
  priority: boolean;
}) {
  const [loaded, setLoaded] = useState<string>();
  const [failedPreview, setFailedPreview] = useState<string>();
  const [failedImage, setFailedImage] = useState<string>();
  const preview = thumbnail ? portalImage(thumbnail) : "";
  const source = preview && failedPreview !== preview ? preview : image;
  const unavailable = failedImage === image;
  return (
    <span className="relative block aspect-[9/17] w-full">
      {loaded !== source && !unavailable && (
        <CardArtworkLoader label={label} className="absolute inset-0 h-full" />
      )}
      {unavailable && (
        <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-lavender/20 p-4 text-sm text-muted">
          Artwork temporarily unavailable
        </span>
      )}
      <img
        className={cn(
          "h-auto w-full drop-shadow-xl",
          (loaded !== source || unavailable) && "opacity-0"
        )}
        src={source}
        alt={label}
        width={720}
        height={1360}
        loading={priority ? "eager" : "lazy"}
        {...{ fetchpriority: priority ? "high" : "auto" }}
        decoding="async"
        onLoad={() => setLoaded(source)}
        onError={() =>
          source === image ? setFailedImage(source) : setFailedPreview(source)
        }
      />
    </span>
  );
}
