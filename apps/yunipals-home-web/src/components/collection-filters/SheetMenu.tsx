import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";
import { FOCUS } from "./parts";

export type SheetMenuRow = {
  name: string;
  /** What is picked, or what the screen offers. */
  summary: string;
  /** How many choices the screen holds. */
  picked: number;
};

/** A phone sheet's first screen: one row per filter screen. */
export function SheetMenu({
  rows,
  onOpen,
  children
}: {
  rows: SheetMenuRow[];
  onOpen: (name: string) => void;
  /** Anything shown under the menu. */
  children?: ReactNode;
}) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-1">
      <nav aria-label="Traits">
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
          {rows.map((row) => (
            <li key={row.name}>
              <button
                type="button"
                onClick={() => onOpen(row.name)}
                className={cn(
                  "flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-lavender/20",
                  FOCUS
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-bold text-ink">
                    {row.name}
                  </span>
                  <span
                    className={cn(
                      "block truncate text-xs",
                      row.picked ? "font-semibold text-ink/80" : "text-muted"
                    )}
                  >
                    {row.summary}
                  </span>
                </span>
                {row.picked > 0 && (
                  <span className="grid h-6 min-w-6 place-items-center rounded-full bg-ink px-1.5 text-[11px] font-bold text-white">
                    {row.picked}
                  </span>
                )}
                <ChevronRight
                  aria-hidden="true"
                  size={18}
                  className="shrink-0 text-muted"
                />
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </div>
  );
}

/** One filter screen of a phone sheet: back, its name, and Clear. */
export function SheetScreen({
  title,
  onBack,
  onClear,
  children
}: {
  title: string;
  onBack: () => void;
  /** Shown while the screen holds a choice. */
  onClear?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-line px-2 pb-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to all filters"
          className={cn(
            "grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink hover:bg-line/40",
            FOCUS
          )}
        >
          <ChevronLeft aria-hidden="true" size={22} />
        </button>
        <h3 className="min-w-0 flex-1 truncate text-base font-bold text-ink">
          {title}
        </h3>
        {onClear && (
          <button
            type="button"
            onClick={onClear}
            className={cn(
              "h-9 shrink-0 rounded-full px-3 text-xs font-bold text-muted hover:text-ink",
              FOCUS
            )}
          >
            Clear
          </button>
        )}
      </div>
      {children}
    </div>
  );
}
