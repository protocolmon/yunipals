import { ArrowLeft } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useArenaDeployment } from "@/lib/arenaDeployment";
import { ArenaNavigation, type ArenaSection } from "./ArenaNavigation";

export function ArenaPageHeader({
  title,
  description,
  section
}: {
  title: string;
  description: string;
  section?: ArenaSection;
}) {
  const deployment = useArenaDeployment();
  const { pathname } = useLocation();
  // The Arena's own front page has nowhere in the Arena to go back to.
  const home = pathname.replace(/\/$/, "") === deployment.basePath;
  return (
    <>
      {!home && (
        <Link
          to={deployment.basePath}
          className="-my-2.5 mb-3.5 inline-flex items-center gap-2 rounded py-2.5 text-sm font-semibold text-muted hover:text-grape focus-visible:outline focus-visible:outline-2 focus-visible:outline-grape"
        >
          <ArrowLeft size={15} aria-hidden="true" /> Arena
        </Link>
      )}
      <header>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs font-bold uppercase tracking-widest text-grape">
            {deployment.label}
          </p>
        </div>
        <h1 className="mt-3 font-display text-3xl sm:text-4xl md:text-5xl">
          {title}
        </h1>
        <p className="mt-3 max-w-2xl leading-relaxed text-muted">
          {description}
        </p>
      </header>
      <ArenaNavigation section={section} />
    </>
  );
}
