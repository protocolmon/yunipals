import { cva } from "class-variance-authority";
import { ChevronDown, type LucideIcon } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState
} from "react";
import { Link, useLocation } from "react-router-dom";

import { cn } from "@/lib/utils";

/*
 * The site's tabs: a grey track with the open tab as a white pill. When the
 * tabs don't fit in one row, as many as fit stay in the track and the rest
 * move behind a More tab, so the row never scrolls sideways. The open tab
 * always stays in view.
 *
 * Tabs with an address are links to it (marked with aria-current="page");
 * tabs without one are buttons that switch the page's view (aria-pressed).
 */

export type SegmentedTab = {
  key: string;
  label: string;
  Icon?: LucideIcon;
  /** The address the tab opens. Without one, the tab calls onSelect. */
  to?: string;
};

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-badge focus-visible:ring-offset-2";
/* md: a page's main tabs. sm: a smaller set inside a page, under them. */
export type SegmentedTabsSize = "md" | "sm";
const trackVariants = cva("flex gap-1 rounded-full bg-line", {
  variants: { size: { md: "p-1", sm: "p-0.5" } },
  defaultVariants: { size: "md" }
});
const tabVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-bold transition",
  {
    variants: {
      size: { md: "h-10 sm:px-3.5 sm:text-sm", sm: "h-9" }
    },
    defaultVariants: { size: "md" }
  }
);
const tabState = (open: boolean) =>
  open ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink";
/* Room kept for the More tab beside the tabs that stay in the track, and
   the track's own padding, for each size. */
const MORE_WIDTH = { md: 92, sm: 84 };
const PADDING = { md: 8, sm: 4 };
const GAP = 4;

function TabContent({ tab, open }: { tab: SegmentedTab; open: boolean }) {
  return (
    <>
      {tab.Icon && (
        <tab.Icon
          aria-hidden="true"
          size={15}
          className={cn("hidden shrink-0 sm:block", open && "text-grape")}
        />
      )}
      <span className="truncate">{tab.label}</span>
    </>
  );
}

function Tab({
  tab,
  open,
  onSelect,
  className,
  children
}: {
  tab: SegmentedTab;
  open: boolean;
  onSelect?: (key: string) => void;
  className: string;
  children: React.ReactNode;
}) {
  if (tab.to)
    return (
      <Link
        to={tab.to}
        aria-current={open ? "page" : undefined}
        onClick={() => onSelect?.(tab.key)}
        className={cn(FOCUS, className)}
      >
        {children}
      </Link>
    );
  return (
    <button
      type="button"
      aria-pressed={open}
      onClick={() => onSelect?.(tab.key)}
      className={cn(FOCUS, className)}
    >
      {children}
    </button>
  );
}

/* Each tab's width in one row and the room the row has, measured from an
   invisible copy of the row. */
function useRowFit(tabs: SegmentedTab[], size: SegmentedTabsSize) {
  const box = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({
    fits: true,
    widths: [] as number[],
    room: 0
  });
  const measure = useCallback(() => {
    if (!box.current || !copy.current) return;
    const room = box.current.clientWidth;
    const widths = [...copy.current.children].map(
      (tab) => (tab as HTMLElement).offsetWidth
    );
    const fits = copy.current.offsetWidth <= room;
    setFit((last) =>
      last.fits === fits &&
      last.room === room &&
      last.widths.join() === widths.join()
        ? last
        : { fits, widths, room }
    );
  }, []);
  const labels = tabs.map((tab) => tab.label).join("|");
  useLayoutEffect(() => {
    measure();
    // Measure again when either changes size, and once the web fonts
    // arrive, since the text is wider in the fallback font.
    const observer = new ResizeObserver(measure);
    if (box.current) observer.observe(box.current);
    if (copy.current) observer.observe(copy.current);
    let live = true;
    void document.fonts?.ready.then(() => {
      if (live) measure();
    });
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [measure, labels]);
  const ruler = (
    <div
      aria-hidden="true"
      className="pointer-events-none invisible absolute left-0 top-0 h-0 w-max overflow-hidden"
    >
      <div ref={copy} className={cn(trackVariants({ size }), "w-max")}>
        {tabs.map((tab) => (
          <span key={tab.key} className={tabVariants({ size })}>
            <TabContent tab={tab} open={false} />
          </span>
        ))}
      </div>
    </div>
  );
  return { box, ruler, ...fit };
}

/*
 * Which tabs stay in the track beside the More tab: the open one first,
 * then the others in order while they fit. The rest go behind More.
 */
function tabsShown(
  widths: number[],
  room: number,
  openIndex: number,
  size: SegmentedTabsSize
) {
  const keep = new Set<number>();
  let used = PADDING[size] + MORE_WIDTH[size];
  if (openIndex >= 0) {
    keep.add(openIndex);
    used += widths[openIndex] + GAP;
  }
  for (let index = 0; index < widths.length; index += 1) {
    if (keep.has(index)) continue;
    if (used + widths[index] + GAP > room) break;
    used += widths[index] + GAP;
    keep.add(index);
  }
  // More must always have something behind it.
  if (keep.size === widths.length)
    keep.delete(
      [...keep].filter((index) => index !== openIndex).pop() ?? openIndex
    );
  if (keep.size === 0) keep.add(0);
  return keep;
}

export function SegmentedTabs({
  label,
  tabs,
  value,
  onSelect,
  size = "md",
  className
}: {
  /** The name of the set of tabs, for screen readers. */
  label: string;
  tabs: SegmentedTab[];
  /** The open tab's key, or null when the page is none of them. */
  value: string | null;
  onSelect?: (key: string) => void;
  size?: SegmentedTabsSize;
  className?: string;
}) {
  const { box, ruler, fits, widths, room } = useRowFit(tabs, size);
  const [open, setOpen] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();
  const { pathname, search } = useLocation();
  const close = useCallback(() => setOpen(false), []);
  // A link chosen from the More list opens a new address: close it there.
  useEffect(close, [close, pathname, search]);
  useEffect(() => {
    if (fits) setOpen(false);
  }, [fits]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      more.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!list.current?.contains(target) && !more.current?.contains(target))
        setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const links = tabs.some((tab) => tab.to);
  const Group = links ? "nav" : "div";
  const groupProps = links
    ? { "aria-label": label }
    : { role: "group", "aria-label": label };

  let shown = tabs;
  let rest: SegmentedTab[] = [];
  if (!fits) {
    const keep = tabsShown(
      widths,
      room,
      tabs.findIndex((tab) => tab.key === value),
      size
    );
    shown = tabs.filter((_, index) => keep.has(index));
    rest = tabs.filter((_, index) => !keep.has(index));
  }
  const pick = (key: string) => {
    onSelect?.(key);
    setOpen(false);
  };

  return (
    <div
      ref={box}
      className={cn("relative min-w-0", className)}
      onBlur={(event) => {
        // Close the More list once the keyboard leaves the tabs.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setOpen(false);
      }}
    >
      {ruler}
      <Group
        {...groupProps}
        className={cn(
          trackVariants({ size }),
          fits ? "w-full sm:w-fit" : "w-full"
        )}
      >
        {shown.map((tab) => {
          const isOpen = tab.key === value;
          return (
            <Tab
              key={tab.key}
              tab={tab}
              open={isOpen}
              onSelect={pick}
              className={cn(
                tabVariants({ size }),
                fits ? "flex-1 sm:flex-none" : "min-w-0 flex-auto",
                tabState(isOpen)
              )}
            >
              <TabContent tab={tab} open={isOpen} />
            </Tab>
          );
        })}
        {!fits && (
          <button
            ref={more}
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen((last) => !last)}
            className={cn(
              tabVariants({ size }),
              FOCUS,
              "shrink-0 gap-1 px-3 text-ink",
              open && "bg-white/70"
            )}
          >
            More
            <span className="sr-only"> {label}</span>
            <ChevronDown
              aria-hidden="true"
              size={15}
              className={cn("transition", open && "rotate-180")}
            />
          </button>
        )}
      </Group>
      {!fits && open && (
        <div
          id={listId}
          ref={list}
          className="absolute right-0 top-full z-30 mt-2 w-64 max-w-full rounded-3xl border border-line bg-white p-1.5 shadow-cardHover motion-safe:animate-fade-in"
        >
          <Group
            {...(links
              ? { "aria-label": `More ${label}` }
              : { role: "group", "aria-label": `More ${label}` })}
            className="flex flex-col gap-0.5"
          >
            {rest.map((tab) => (
              <Tab
                key={tab.key}
                tab={tab}
                open={false}
                onSelect={pick}
                className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-extrabold text-ink transition hover:bg-line/50"
              >
                {tab.Icon && (
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-line/70">
                    <tab.Icon aria-hidden="true" size={17} />
                  </span>
                )}
                {tab.label}
              </Tab>
            ))}
          </Group>
        </div>
      )}
    </div>
  );
}

/* The divider between a page's tabs and the content under them. */
export function TabsDivider({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("my-6 h-px bg-line sm:my-7", className)}
    />
  );
}
