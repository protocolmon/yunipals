import { YunipalsLoader } from "@/components/YunipalsLoader";
import { cn } from "@/lib/utils";

/** Reserve the artwork layout while using the shared project loading indicator. */
export function CardArtworkLoader({
  label,
  message = "Loading your pal…",
  className
}: {
  label: string;
  message?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "card-artwork-loader flex aspect-[2/3] w-full items-center justify-center overflow-hidden rounded-card bg-lavender/30 p-3 text-grape",
        className
      )}
      aria-label={`Loading artwork for ${label}`}
    >
      <YunipalsLoader
        label={message}
        className="w-full flex-col gap-4 text-center text-xs"
      />
    </div>
  );
}
