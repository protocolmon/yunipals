import { Clapperboard, ScrollText, Swords, Wallet } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { SegmentedTabs, TabsDivider } from "@/components/ui/segmented-tabs";
import { useArenaDeployment } from "@/lib/arenaDeployment";

export type ArenaSection = "join" | "battles" | "rewards";

export function ArenaNavigation({ section }: { section?: ArenaSection }) {
  const deployment = useArenaDeployment();
  const { pathname } = useLocation();
  const tabs = [
    {
      to: deployment.basePath,
      label: "Join a battle",
      key: "join",
      Icon: Swords
    },
    {
      to: `${deployment.basePath}/me`,
      label: "My battles",
      key: "battles",
      Icon: Clapperboard
    },
    {
      to: `${deployment.basePath}/rewards`,
      label: "Rewards & claims",
      key: "rewards",
      Icon: Wallet
    }
  ];
  const open = section
    ? section
    : (tabs.find((tab) => tab.to === pathname)?.key ?? null);
  return (
    <div className="mt-7">
      <SegmentedTabs label="Arena navigation" tabs={tabs} value={open} />
      <nav
        aria-label="Arena information"
        className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-muted"
      >
        <Link
          to={`${deployment.basePath}/comics`}
          aria-current={pathname.endsWith("/comics") ? "page" : undefined}
          className="-my-2.5 inline-flex items-center rounded py-2.5 hover:text-grape focus-visible:outline focus-visible:outline-2 focus-visible:outline-grape aria-[current=page]:text-grape"
        >
          Read comics
        </Link>
        <Link
          to={`${deployment.basePath}/rules`}
          aria-current={pathname.endsWith("/rules") ? "page" : undefined}
          className="-my-2.5 inline-flex items-center gap-1.5 rounded py-2.5 hover:text-grape focus-visible:outline focus-visible:outline-2 focus-visible:outline-grape aria-[current=page]:text-grape"
        >
          <ScrollText size={14} aria-hidden="true" /> How it works
        </Link>
      </nav>
      <TabsDivider />
    </div>
  );
}
