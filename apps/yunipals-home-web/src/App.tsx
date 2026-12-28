import {
  ArenaComicPage,
  ArenaComicsCollection
} from "@/pages/arena/ComicPages";
import { lazy, Suspense, useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";

import { RouteMetadata } from "@/hooks/usePageMetadata";
import { Footer } from "@/components/Footer";
import { Nav } from "@/components/Nav";
import { environment } from "@/environment";
import { exomonCollectionRedirect } from "@/lib/collectionBrowserFilters";
import {
  collectionViewFromPath,
  isOldCollectionLink,
  oldCollectionLinkTarget
} from "@/lib/collectionAddress";
import { PendingMarketTransactions } from "@/components/marketplace/PendingMarketTransactions";
import { TradingConsentProvider } from "@/components/marketplace/TradingConsentProvider";
import { CollectionPage } from "@/pages/collection/page";
import { HomePage } from "@/pages/home/page";
import { CollectorPage } from "@/pages/collector/page";
import { DiscordCollectorCallbackPage } from "@/pages/settings/DiscordCollectorCallbackPage";
import { SettingsPage } from "@/pages/settings/page";
import { LeaderboardPage } from "@/pages/leaderboard/page";
import { PrivacyPage } from "@/pages/legal/PrivacyPage";
import { TermsPage } from "@/pages/legal/TermsPage";
import { OrderRecoveryPage } from "@/pages/orders/RecoveryPage";
import { OrdersPage } from "@/pages/orders/OrdersPage";
import { ActivityPage } from "@/pages/orders/ActivityPage";
import { BoosterPage, BoosterMonsterPage } from "@/pages/boosters/page";
import { BoosterSetupPage } from "@/pages/boosters/BoosterSetupPage";
import { AnalyticsConsentProvider } from "@/providers/AnalyticsConsentProvider";
const BrandkitPage = lazy(() =>
  import("@/pages/brandkit/page").then((module) => ({
    default: module.BrandkitPage
  }))
);
const PortalTransactionStatus = lazy(() =>
  import("@/pages/portals/PortalTransactionStatus").then((module) => ({
    default: module.PortalTransactionStatus
  }))
);
const AdventurePage = lazy(() =>
  import("@/pages/adventures/AdventurePage").then((module) => ({
    default: module.AdventurePage
  }))
);

const GradingGiftPage = lazy(() =>
  import("@/pages/portals/GradingGiftPage").then((module) => ({
    default: module.GradingGiftPage
  }))
);
const PortalCompetitionEntriesPage = lazy(() =>
  import("@/pages/portals/PortalCompetitionEntriesPage").then((module) => ({
    default: module.PortalCompetitionEntriesPage
  }))
);
const PortalPage = lazy(() =>
  import("@/pages/portals/PortalPage").then((module) => ({
    default: module.PortalPage
  }))
);
const PortalAdminPage = lazy(() =>
  import("@/pages/portals/PortalAdminPage").then((module) => ({
    default: module.PortalAdminPage
  }))
);
const PortalAirdropPage = lazy(() =>
  import("@/pages/portals/PortalAirdropPage").then((module) => ({
    default: module.PortalAirdropPage
  }))
);
const PortalOwnerPage = lazy(() =>
  import("@/pages/portals/PortalOwnerPage").then((module) => ({
    default: module.PortalOwnerPage
  }))
);
const PortalTokenPage = lazy(() =>
  import("@/pages/portals/PortalTokenPage").then((module) => ({
    default: module.PortalTokenPage
  }))
);
const PortalCardHistory = lazy(() =>
  import("@/pages/portals/PortalCardHistory").then((module) => ({
    default: module.PortalCardHistory
  }))
);
const ContractsPage = lazy(() =>
  import("@/pages/contracts/page").then((module) => ({
    default: module.ContractsPage
  }))
);
const ProposalsPage = lazy(() =>
  import("@/pages/proposals/page").then((module) => ({
    default: module.ProposalsPage
  }))
);
const ProposalPage = lazy(() =>
  import("@/pages/proposals/ProposalPage").then((module) => ({
    default: module.ProposalPage
  }))
);
const BoosterPhilosophyPage = lazy(() =>
  import("@/pages/boosters/BoosterPhilosophyPage").then((module) => ({
    default: module.BoosterPhilosophyPage
  }))
);
const BoosterBatchSetupPage = lazy(() =>
  import("@/pages/boosters/BoosterBatchSetupPage").then((module) => ({
    default: module.BoosterBatchSetupPage
  }))
);
const BoosterPermitSetupPage = lazy(() =>
  import("@/pages/boosters/BoosterPermitSetupPage").then((module) => ({
    default: module.BoosterPermitSetupPage
  }))
);
const BoosterMetadataSetupPage = lazy(() =>
  import("@/pages/boosters/BoosterMetadataSetupPage").then((module) => ({
    default: module.BoosterMetadataSetupPage
  }))
);
const BoosterYpalSetupPage = lazy(() =>
  import("@/pages/boosters/BoosterYpalSetupPage").then((module) => ({
    default: module.BoosterYpalSetupPage
  }))
);
const YpalWrapPage = lazy(() =>
  import("@/pages/wrap/page").then((module) => ({
    default: module.YpalWrapPage
  }))
);
const freshYpalLaunch = environment.boosterLaunchId === "base-ypal-v1";
const LiveArenaPage = lazy(() =>
  import("@/pages/arena/live/LiveArenaPage").then((module) => ({
    default: module.LiveArenaPage
  }))
);
const ArenaQueuePage = lazy(() =>
  import("@/pages/arena/live/ArenaQueuePage").then((m) => ({
    default: m.ArenaQueuePage
  }))
);
const ArenaRewardsPage = lazy(() =>
  import("@/pages/arena/live/ArenaRewardsPage").then((m) => ({
    default: m.ArenaRewardsPage
  }))
);
const ArenaDashboard = lazy(() =>
  import("@/pages/arena/live/ArenaDashboard").then((module) => ({
    default: module.ArenaDashboard
  }))
);
const ArenaRulesPage = lazy(() =>
  import("@/pages/arena/live/ArenaRulesPage").then((module) => ({
    default: module.ArenaRulesPage
  }))
);

const ExomonCollectorPage = lazy(() =>
  import("@/pages/exomon/ExomonCollectorPage").then((module) => ({
    default: module.ExomonCollectorPage
  }))
);
const ExomonDetailPage = lazy(() =>
  import("@/pages/exomon/ExomonDetailPage").then((module) => ({
    default: module.ExomonDetailPage
  }))
);

function ScrollManager() {
  const { hash, pathname } = useLocation();

  useEffect(() => {
    if (hash) {
      window.requestAnimationFrame(() => {
        const target =
          collectionViewFromPath(pathname) &&
          ["#marketplaces", "#ethereum-collection"].includes(hash)
            ? "collection"
            : hash.slice(1);
        document.getElementById(target)?.scrollIntoView();
      });
      return;
    }

    window.scrollTo({ top: 0 });
  }, [hash, pathname]);

  return null;
}

function GradingRedirect() {
  const { pathname, search, hash } = useLocation();
  return (
    <Navigate
      to={`/grading${pathname.slice("/portals".length)}${search}${hash}`}
      replace
    />
  );
}

/** The collection used to live at `/`: its old links still lead there. */
function HomeRoute() {
  const { search, hash } = useLocation();
  if (isOldCollectionLink(search, hash))
    return <Navigate to={oldCollectionLinkTarget(search, hash)} replace />;
  return <HomePage />;
}

function ExomonCollectionRedirect() {
  const { search, hash } = useLocation();
  return <Navigate to={`${exomonCollectionRedirect(search)}${hash}`} replace />;
}

function AppContent() {
  const { pathname, search } = useLocation();
  const exomonView =
    environment.exomonEnabled &&
    (pathname === "/exomon" ||
      collectionViewFromPath(pathname) === "exomon" ||
      pathname.startsWith("/collection/solana/") ||
      pathname.startsWith("/collector/solana/") ||
      (pathname === "/leaderboard" &&
        new URLSearchParams(search).get("chain") === "solana"));
  return (
    <div className="min-h-screen bg-white">
      <RouteMetadata />
      <ScrollManager />
      <Nav />
      {environment.fixtures && (
        <p
          role="status"
          className="bg-amber-100 px-4 py-3 text-center text-sm text-amber-900"
        >
          Sample collection — fictional ownership and rankings. Wallet
          connections and trading are disabled.
        </p>
      )}
      <Suspense
        fallback={
          <main
            role="status"
            className="mx-auto min-h-[65vh] max-w-6xl px-4 py-12 text-sm font-semibold text-muted"
          >
            Loading page…
          </main>
        }
      >
        {(pathname === "/grading" || pathname.startsWith("/grading/")) && (
          <PortalTransactionStatus />
        )}
        <Routes>
          <Route path="/" element={<HomeRoute />} />
          <Route path="/adventures" element={<AdventurePage />} />
          <Route
            path="/adventures/cards/:tokenId"
            element={<AdventurePage />}
          />
          <Route path="/boosters" element={<BoosterPage />} />
          <Route
            path="/boosters/why-packs"
            element={<BoosterPhilosophyPage />}
          />
          <Route path="/wrap" element={<YpalWrapPage />} />
          <Route
            path="/boosters/setup/ypal"
            element={<BoosterYpalSetupPage />}
          />
          <Route
            path="/boosters/setup"
            element={
              freshYpalLaunch ? (
                <Navigate to="/boosters/setup/ypal" replace />
              ) : (
                <BoosterSetupPage key="smoke" />
              )
            }
          />
          <Route
            path="/boosters/setup/standard"
            element={
              freshYpalLaunch ? (
                <Navigate to="/boosters/setup/ypal" replace />
              ) : (
                <BoosterSetupPage key="standard" kind="standard" />
              )
            }
          />
          <Route
            path="/boosters/setup/batch"
            element={
              freshYpalLaunch ? (
                <Navigate to="/boosters/setup/ypal" replace />
              ) : (
                <BoosterBatchSetupPage />
              )
            }
          />
          <Route
            path="/boosters/setup/permit"
            element={
              freshYpalLaunch ? (
                <Navigate to="/boosters/setup/ypal" replace />
              ) : (
                <BoosterPermitSetupPage />
              )
            }
          />
          <Route
            path="/boosters/setup/metadata"
            element={
              freshYpalLaunch ? (
                <Navigate to="/boosters/setup/ypal" replace />
              ) : (
                <BoosterMetadataSetupPage />
              )
            }
          />
          <Route
            path="/monsters/:collection/:tokenId"
            element={<BoosterMonsterPage />}
          />
          <Route path="/arena" element={<ArenaQueuePage />} />
          <Route path="/arena/me" element={<ArenaDashboard role="entrant" />} />
          <Route
            path="/arena/me/comics"
            element={<ArenaComicsCollection mine />}
          />
          <Route path="/arena/rewards" element={<ArenaRewardsPage />} />
          <Route path="/arena/rules" element={<ArenaRulesPage />} />
          <Route path="/arena/comics" element={<ArenaComicsCollection />} />
          <Route path="/arena/comics/:id" element={<ArenaComicPage />} />
          <Route path="/arena/:id" element={<LiveArenaPage />} />
          {environment.exomonEnabled && (
            <Route path="/exomon" element={<ExomonCollectionRedirect />} />
          )}
          <Route path="/collection" element={<CollectionPage />} />
          <Route path="/collection/og-base" element={<CollectionPage />} />
          <Route path="/collection/tcg" element={<CollectionPage />} />
          <Route path="/collection/islands" element={<CollectionPage />} />
          <Route
            path="/collection/exomon"
            element={
              environment.exomonEnabled ? (
                <CollectionPage />
              ) : (
                <Navigate to="/collection" replace />
              )
            }
          />
          {environment.exomonEnabled && (
            <Route
              path="/collection/solana/:tokenId"
              element={<ExomonDetailPage />}
            />
          )}
          <Route
            path="/collection/:chain/:tokenId"
            element={<CollectionPage />}
          />
          <Route path="/collection/:tokenId" element={<CollectionPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/proposals" element={<ProposalsPage />} />
          <Route path="/proposals/:slug" element={<ProposalPage />} />
          <Route path="/brandkit" element={<BrandkitPage />} />
          <Route path="/portals/*" element={<GradingRedirect />} />
          <Route path="/grading/gifts" element={<GradingGiftPage />} />
          <Route path="/grading/gifts/:giftId" element={<GradingGiftPage />} />
          <Route path="/grading" element={<PortalPage />} />
          <Route
            path="/grading/competitions/:id"
            element={<PortalCompetitionEntriesPage />}
          />
          <Route path="/grading/mine" element={<PortalOwnerPage />} />
          <Route
            path="/grading/tokens/:portalId"
            element={<PortalTokenPage />}
          />
          <Route path="/grading/admin" element={<PortalAdminPage />} />
          <Route path="/grading/airdrop" element={<PortalAirdropPage />} />
          <Route
            path="/grading/cards/:tokenId"
            element={<PortalCardHistory />}
          />
          <Route path="/contracts" element={<ContractsPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/collector/:address" element={<CollectorPage />} />
          {environment.discordCollectorEnabled && (
            <Route path="/settings" element={<SettingsPage />} />
          )}
          {environment.discordCollectorEnabled && (
            <Route
              path="/discord/callback"
              element={<DiscordCollectorCallbackPage />}
            />
          )}
          {environment.exomonEnabled && (
            <Route
              path="/collector/solana/:address"
              element={<ExomonCollectorPage />}
            />
          )}
          <Route path="/orders/recovery" element={<OrderRecoveryPage />} />
          <Route path="/orders/activity" element={<ActivityPage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <Footer exomonView={exomonView} />
      {!exomonView && <PendingMarketTransactions />}
    </div>
  );
}

export function App() {
  return (
    <AnalyticsConsentProvider>
      <TradingConsentProvider>
        <AppContent />
      </TradingConsentProvider>
    </AnalyticsConsentProvider>
  );
}
