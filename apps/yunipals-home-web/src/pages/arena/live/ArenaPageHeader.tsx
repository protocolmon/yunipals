import { CircleHelp } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useArenaDeployment } from "@/lib/arenaDeployment";
import { cn } from "@/lib/utils";
import {
  ArenaNavigation,
  MyArenaTabs,
  type ArenaSection,
  type MyArenaPage
} from "./ArenaNavigation";

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-badge focus-visible:ring-offset-2";

/* The rules, as help beside the title rather than another destination. */
function HowItWorks() {
  const { basePath } = useArenaDeployment();
  const { pathname } = useLocation();
  const to = `${basePath}/rules`;
  return (
    <Link
      to={to}
      aria-label="How it works"
      title="How it works"
      aria-current={pathname.replace(/\/$/, "") === to ? "page" : undefined}
      className={cn(
        "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full border border-line bg-white px-3 text-sm font-bold text-ink shadow-sm transition hover:bg-line/30 aria-[current=page]:border-grape/40 aria-[current=page]:text-grape sm:px-4",
        FOCUS
      )}
    >
      <CircleHelp aria-hidden="true" size={17} />
      <span className="hidden sm:inline">How it works</span>
    </Link>
  );
}

export function ArenaPageHeader({
  title,
  description,
  section,
  mine
}: {
  title: string;
  description: string;
  section?: ArenaSection;
  /** A My Arena page: one title for all three, then the switch between them. */
  mine?: MyArenaPage;
}) {
  const deployment = useArenaDeployment();
  // The tabs come first, then a title that stays the same within My Arena,
  // so nothing moves when you switch. Each tab leads back to its pages, so
  // there is no back link.
  return (
    <>
      <ArenaNavigation section={mine ? "mine" : section} />
      <header className={mine ? "mb-6" : "mb-8 sm:mb-10"}>
        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-widest text-grape">
              {deployment.label}
            </p>
            <h1 className="mt-3 font-display text-3xl sm:text-4xl md:text-5xl">
              {mine ? "My Arena" : title}
            </h1>
          </div>
          <HowItWorks />
        </div>
        <p className="mt-3 max-w-2xl leading-relaxed text-muted">
          {mine
            ? "Your fighters, rewards and comics in one place."
            : description}
        </p>
        {mine && <MyArenaTabs page={mine} className="mt-6" />}
      </header>
      {mine && (
        <p className="mb-8 max-w-2xl text-sm leading-relaxed text-muted">
          {description}
        </p>
      )}
    </>
  );
}
