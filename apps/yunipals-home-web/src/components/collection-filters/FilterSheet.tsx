import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

import { dialogButtonVariants, DialogSurface } from "@/components/ui/dialog";
import { formatInteger } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FOCUS } from "./parts";

/**
 * The dialog every filter profile shares: a sheet from the bottom on phones,
 * a phone-sized frame in the page's phone preview, a wide dialog otherwise.
 * Its choices are a draft until Show.
 */
export function FilterSheet({
  open,
  onClosed,
  compact,
  phoneScreen,
  chosen,
  chips,
  onClearAll,
  showLabel,
  onShow,
  eyebrow = "All traits",
  heading = "Explore every trait and how rare it is",
  children
}: {
  open: boolean;
  onClosed: () => void;
  /** A sheet with a fixed header and footer, for phones. */
  compact: boolean;
  /** A real phone, not the page's phone preview. */
  phoneScreen: boolean;
  /** How many choices are in the draft. */
  chosen: number;
  chips: ReactNode;
  onClearAll: () => void;
  showLabel: ReactNode;
  /** An invalid draft cannot be applied or dismissed with Show. */
  onShow: (() => void) | undefined;
  eyebrow?: string;
  heading?: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);
  const close = () => dialog.current?.close();
  // A press on the dimmed page around the sheet closes it without applying,
  // as the close button does. It must start and end outside: a text
  // selection dragged out of the sheet keeps it open.
  const pressedOutside = useRef(false);
  const outside = (event: {
    target: EventTarget;
    clientX: number;
    clientY: number;
  }) => {
    const box = dialog.current?.getBoundingClientRect();
    return (
      event.target === dialog.current &&
      !!box &&
      (event.clientX < box.left ||
        event.clientX > box.right ||
        event.clientY < box.top ||
        event.clientY > box.bottom)
    );
  };
  return (
    <DialogSurface
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClosed}
      onPointerDown={(event) => {
        pressedOutside.current = outside(event);
      }}
      onClick={(event) => {
        if (pressedOutside.current && outside(event)) close();
        pressedOutside.current = false;
      }}
      className={cn(
        compact ? "flex-col overflow-hidden p-0 open:flex sm:p-0" : "max-w-5xl",
        // A real phone: a sheet from the bottom, nearly full height.
        phoneScreen &&
          "inset-x-0 bottom-0 top-auto m-0 h-[94dvh] max-h-[94dvh] w-full max-w-none rounded-b-none rounded-t-[28px] border-0",
        // The page's phone preview: the same sheet in a phone-sized frame.
        compact &&
          !phoneScreen &&
          "h-[min(844px,calc(100dvh-2rem))] w-[400px] max-w-[400px] rounded-[32px]"
      )}
    >
      {open && (
        <SheetContent
          titleId={titleId}
          onClose={close}
          compact={compact}
          grabber={phoneScreen}
          chosen={chosen}
          chips={chips}
          eyebrow={eyebrow}
          heading={heading}
          footer={
            <>
              <button
                type="button"
                disabled={chosen === 0}
                onClick={onClearAll}
                className={cn(
                  dialogButtonVariants({ variant: "secondary" }),
                  compact && "shrink-0 px-4"
                )}
              >
                Clear all
              </button>
              <button
                type="button"
                disabled={!onShow}
                onClick={() => {
                  if (!onShow) return;
                  onShow();
                  close();
                }}
                className={cn(
                  dialogButtonVariants(),
                  "bg-ink hover:bg-ink/90",
                  compact && "min-w-0 flex-1"
                )}
              >
                {showLabel}
              </button>
            </>
          }
        >
          {children}
        </SheetContent>
      )}
    </DialogSurface>
  );
}

function SheetContent({
  titleId,
  onClose,
  compact,
  grabber,
  chosen,
  chips,
  eyebrow,
  heading,
  footer,
  children
}: {
  titleId: string;
  onClose: () => void;
  /** A sheet with a fixed header and footer, for phones. */
  compact: boolean;
  /** The handle on top of a real phone's bottom sheet. */
  grabber: boolean;
  /** How many choices are in the draft. */
  chosen: number;
  chips: ReactNode;
  eyebrow: string;
  heading: string;
  footer: ReactNode;
  children: ReactNode;
}) {
  const close = (
    <button
      type="button"
      aria-label="Close without applying"
      onClick={onClose}
      className={cn(
        "grid h-10 w-10 shrink-0 place-items-center rounded-full bg-lavender/20 text-muted hover:bg-lavender/40 hover:text-ink",
        FOCUS
      )}
    >
      <X aria-hidden="true" size={18} />
    </button>
  );
  if (compact)
    return (
      <>
        <header className="shrink-0 px-4 pb-3 pt-3">
          {grabber && (
            <span
              aria-hidden="true"
              className="mx-auto mb-2 block h-1 w-10 rounded-full bg-line"
            />
          )}
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="font-display text-xl text-ink">
                Filters
              </h2>
              <p className="text-xs text-muted">
                {chosen === 0
                  ? "Nothing chosen yet"
                  : `${chosen} chosen · applies when you press Show`}
              </p>
            </div>
            {close}
          </div>
        </header>
        {children}
        <footer className="shrink-0 space-y-2.5 border-t border-line bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_24px_-16px_rgba(13,21,38,0.25)]">
          {chips}
          <div className="flex gap-2">{footer}</div>
        </footer>
      </>
    );
  return (
    <>
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="mb-1 text-xs font-bold uppercase tracking-wider text-grape">
            {eyebrow}
          </p>
          <h2
            id={titleId}
            className="font-display text-2xl leading-tight text-ink"
          >
            {heading}
          </h2>
        </div>
        {close}
      </header>
      <div className="mt-4 [container-type:inline-size]">
        {children}
        {chips}
      </div>
      <footer className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
        <p className="mr-auto text-xs text-muted">
          Choices apply when you press Show.
        </p>
        {footer}
      </footer>
    </>
  );
}

/**
 * The number on the Show button. While the filters are being counted only
 * the number turns into a placeholder; the button itself stays usable.
 */
export function MatchCount({
  total,
  error
}: {
  total: number | undefined;
  error: boolean;
}) {
  if (error) return null;
  if (total === undefined)
    return (
      <span className="inline-block h-3.5 w-12 animate-pulse rounded-full bg-white/35 motion-reduce:animate-none">
        <span className="sr-only">counting</span>
      </span>
    );
  return <span className="tabular-nums">{formatInteger(total)}</span>;
}
