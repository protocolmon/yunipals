import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Link } from "react-router-dom";

import { shortAddress } from "@/lib/format";
import { cn } from "@/lib/utils";
import { formatAbsolute, formatRelative } from "./dates";

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

/** Section heading used down the page. */
export const HEADING = "mt-7 font-display text-xl";

/** Small capital label, as on trait names. */
export const LABEL =
  "text-[10px] font-bold uppercase tracking-wider text-muted";

export const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-badge";

/** A link in running text. */
export const PLAIN_LINK = cn(
  "rounded font-bold text-ink underline underline-offset-[3px]",
  FOCUS
);

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (status === "idle") return;
    const timer = window.setTimeout(() => setStatus("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [status]);

  const Icon = status === "copied" ? Check : Copy;
  return (
    <>
      <button
        type="button"
        aria-label={label}
        onClick={() => {
          if (!navigator.clipboard?.writeText) {
            setStatus("failed");
            return;
          }
          navigator.clipboard.writeText(value).then(
            () => setStatus("copied"),
            () => setStatus("failed")
          );
        }}
        className={cn(
          "grid h-6 w-6 shrink-0 place-items-center rounded-full opacity-75 transition-colors hover:bg-line/70 hover:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-badge",
          status === "copied" && "text-success opacity-100"
        )}
      >
        <Icon aria-hidden="true" size={13} />
      </button>
      <span role="status" className="sr-only">
        {status === "copied"
          ? "Copied"
          : status === "failed"
            ? "Could not copy. Select and copy it manually."
            : ""}
      </span>
    </>
  );
}

/**
 * An account on one line with its copy button, shortened. With `href`, the
 * address opens that collector's page.
 */
export function Address({ value, href }: { value: string; href?: string }) {
  const text = shortAddress(value);
  return (
    <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
      {href ? (
        <Link
          to={href}
          title={value}
          className={cn(
            "rounded underline decoration-ink/25 underline-offset-[3px] hover:decoration-ink",
            FOCUS
          )}
        >
          {text}
        </Link>
      ) : (
        <span title={value}>{text}</span>
      )}
      <CopyButton value={value} label={`Copy address ${value}`} />
    </span>
  );
}

/**
 * A date in words; a click switches it to relative time and back. With
 * `steady` it always takes the room of the longer of the two, so switching
 * never resizes what is around it (for table cells).
 */
export function DateToggle({
  timestamp,
  withTime = false,
  steady = false
}: {
  timestamp: number;
  withTime?: boolean;
  steady?: boolean;
}) {
  const [relative, setRelative] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={relative}
      title={relative ? "Show the date" : "Show how long ago"}
      onClick={() => setRelative((value) => !value)}
      className={cn("rounded text-left", FOCUS, steady && "grid items-center")}
    >
      {steady ? (
        <>
          <span
            aria-hidden={relative}
            className={cn("col-start-1 row-start-1", relative && "invisible")}
          >
            {formatAbsolute(timestamp, withTime)}
          </span>
          <span
            aria-hidden={!relative}
            className={cn("col-start-1 row-start-1", !relative && "invisible")}
          >
            {formatRelative(timestamp)}
          </span>
        </>
      ) : relative ? (
        formatRelative(timestamp)
      ) : (
        formatAbsolute(timestamp, withTime)
      )}
    </button>
  );
}
