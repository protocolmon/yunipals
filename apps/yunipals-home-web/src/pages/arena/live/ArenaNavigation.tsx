import {
  BookOpen,
  CircleUserRound,
  Clapperboard,
  Swords,
  Wallet
} from "lucide-react";
import { useLocation } from "react-router-dom";
import { SegmentedTabs, TabsDivider } from "@/components/ui/segmented-tabs";
import { useArenaDeployment } from "@/lib/arenaDeployment";

/*
 * The Arena's tabs, one per question: what can I join (Battles), what can I
 * read (Comics) and what is mine (My Arena). My Arena has its own smaller
 * switch between your battles, rewards and comics.
 */

export type ArenaSection = "battles" | "comics" | "mine";
export type MyArenaPage = "battles" | "rewards" | "comics";

/* The tab an address belongs to, when the page doesn't say. */
function sectionOf(pathname: string, base: string): ArenaSection | null {
  const path = pathname.replace(/\/$/, "");
  if (path === base) return "battles";
  if (path === `${base}/comics` || path.startsWith(`${base}/comics/`))
    return "comics";
  if (
    path === `${base}/me` ||
    path.startsWith(`${base}/me/`) ||
    path === `${base}/rewards`
  )
    return "mine";
  return null;
}

export function ArenaNavigation({ section }: { section?: ArenaSection }) {
  const deployment = useArenaDeployment();
  const { pathname } = useLocation();
  const base = deployment.basePath;
  return (
    <div>
      <SegmentedTabs
        label="Arena navigation"
        value={section ?? sectionOf(pathname, base)}
        tabs={[
          { key: "battles", label: "Battles", Icon: Swords, to: base },
          {
            key: "comics",
            label: "Comics",
            Icon: BookOpen,
            to: `${base}/comics`
          },
          {
            key: "mine",
            label: "My Arena",
            Icon: CircleUserRound,
            to: `${base}/me`
          }
        ]}
      />
      <TabsDivider />
    </div>
  );
}

export function MyArenaTabs({
  page,
  className
}: {
  page: MyArenaPage;
  className?: string;
}) {
  const base = useArenaDeployment().basePath;
  return (
    <SegmentedTabs
      label="My Arena"
      size="sm"
      value={page}
      className={className}
      tabs={[
        {
          key: "battles",
          label: "My battles",
          Icon: Clapperboard,
          to: `${base}/me`
        },
        {
          key: "rewards",
          label: "Rewards",
          Icon: Wallet,
          to: `${base}/rewards`
        },
        {
          key: "comics",
          label: "My comics",
          Icon: BookOpen,
          to: `${base}/me/comics`
        }
      ]}
    />
  );
}
