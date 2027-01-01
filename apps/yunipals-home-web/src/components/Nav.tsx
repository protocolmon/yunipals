import {
  BadgeCheck,
  ChevronDown,
  ClipboardList,
  LayoutGrid,
  Menu,
  Settings,
  Swords,
  Trophy,
  WalletCards,
  X,
  type LucideIcon
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAccount } from "wagmi";

import {
  collectionPages,
  leaderboardPage,
  packsPage,
  playPages,
  proposalsPage,
  siteSection,
  type SitePage
} from "@/components/navigation/sitePages";
import { WalletCollectionButton } from "@/components/WalletCollectionButton";
import { environment } from "@/environment";
import { collectionViewFromPath } from "@/lib/collectionAddress";
import { personalCollectionHref } from "@/lib/collectorPreferences";
import { cn } from "@/lib/utils";

/*
 * The site menu. On a computer: Packs when they are on sale, then Collection
 * and Play, which open panels of described pages, then Leaderboard and the
 * wallet. On a phone: one button opens a
 * grid of every page.
 */

/* The header menus leave Exomon out; the footer and home page still list it. */
const menuCollectionPages = collectionPages.filter(
  (page) => page.key !== "exomon"
);

type Group = "collection" | "play";

const groups: Record<
  Group,
  { label: string; Icon: LucideIcon; pages: SitePage[]; tint: string }
> = {
  collection: {
    label: "Collection",
    Icon: LayoutGrid,
    pages: menuCollectionPages,
    tint: "bg-ethereum/10 text-ethereum"
  },
  play: {
    label: "Play",
    Icon: Swords,
    pages: playPages,
    tint: "bg-grape/10 text-grape"
  }
};

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-badge focus-visible:ring-offset-2";

type MenuLink = { to: string };

/* Every page the menus list. */
const menuPages: MenuLink[] = [
  ...(packsPage ? [packsPage] : []),
  ...menuCollectionPages,
  ...playPages,
  leaderboardPage,
  proposalsPage
];

/* The address part of a menu link, without its query or hash. */
const pathOf = (to: string) => to.split(/[?#]/)[0]!.toLowerCase();
function opens(to: string, pathname: string) {
  const path = pathOf(to);
  const here = pathname.toLowerCase();
  return here === path || here.startsWith(`${path}/`);
}

/**
 * The page an address shows, for aria-current. Of the pages a menu lists,
 * the most specific one wins: /arena/comics is Comics, not Arena too.
 */
function isCurrentPage(
  page: MenuLink,
  pathname: string,
  listed: MenuLink[] = menuPages
) {
  const view = collectionViewFromPath(page.to);
  if (view) return collectionViewFromPath(pathname) === view;
  if (!opens(page.to, pathname)) return false;
  const length = pathOf(page.to).length;
  return !listed.some(
    (other) => pathOf(other.to).length > length && opens(other.to, pathname)
  );
}

function isExomonAddress(pathname: string, search: string) {
  return (
    environment.exomonEnabled &&
    (pathname === "/exomon" ||
      collectionViewFromPath(pathname) === "exomon" ||
      pathname.startsWith("/collection/solana/") ||
      pathname.startsWith("/collector/solana/") ||
      (pathname === "/leaderboard" &&
        new URLSearchParams(search).get("chain") === "solana"))
  );
}

function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <Link
      to="/"
      className="inline-flex shrink-0 items-center gap-2.5 rounded-xl text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-badge focus-visible:ring-offset-4"
      aria-label="Yunipals home"
      onClick={onClick}
    >
      <img
        src="/images/yunipals-logo.webp"
        alt=""
        width={192}
        height={192}
        className="h-10 w-10"
      />
      <span className="display hidden text-xl min-[360px]:inline sm:text-2xl">
        Yunipals
      </span>
    </Link>
  );
}

function GroupPanel({
  group,
  id,
  pathname,
  onNavigate
}: {
  group: Group;
  id: string;
  pathname: string;
  onNavigate: () => void;
}) {
  const { pages, tint } = groups[group];
  const featured = pages[0];
  // Both panels open from the menu's left edge rather than under their own
  // button, so even the last one fits a 1024px window.
  return (
    <div
      id={id}
      className="absolute left-0 top-full mt-2 grid w-[44rem] grid-cols-[1fr_1fr_14rem] gap-1 rounded-3xl border border-line bg-white p-3 shadow-cardHover"
    >
      <ul className="col-span-2 grid grid-cols-2 content-start gap-1">
        {pages.map((page) => {
          const current = isCurrentPage(page, pathname);
          return (
            <li key={page.key}>
              <Link
                to={page.to}
                aria-current={current ? "page" : undefined}
                onClick={onNavigate}
                className={cn(
                  "flex items-start gap-3 rounded-2xl p-3 transition hover:bg-line/40",
                  FOCUS,
                  current && "bg-line/40"
                )}
              >
                <span
                  className={cn(
                    "grid h-10 w-10 shrink-0 place-items-center rounded-xl",
                    tint
                  )}
                >
                  <page.Icon aria-hidden="true" size={19} />
                </span>
                <span>
                  <span className="block text-sm font-extrabold text-ink">
                    {page.label}
                  </span>
                  <span className="block text-xs leading-snug text-muted">
                    {page.blurb}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Link
        to={featured.to}
        tabIndex={-1}
        aria-hidden="true"
        onClick={onNavigate}
        className="relative min-h-48 overflow-hidden rounded-2xl"
      >
        <img
          src={featured.art}
          alt=""
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <span className="absolute inset-0 bg-gradient-to-t from-ink/80 to-transparent" />
        <span className="absolute bottom-3 left-3 right-3 text-white">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-white/75">
            Featured
          </span>
          <span className="block text-sm font-extrabold">{featured.blurb}</span>
        </span>
      </Link>
    </div>
  );
}

function DesktopMenu({ pathname }: { pathname: string }) {
  const [open, setOpen] = useState<Group | null>(null);
  const container = useRef<HTMLElement>(null);
  const section = siteSection(pathname);

  useEffect(() => setOpen(null), [pathname]);

  useEffect(() => {
    if (!open) return;
    function dismissOnOutsidePointer(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !container.current?.contains(event.target)
      )
        setOpen(null);
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      container.current
        ?.querySelector<HTMLElement>(`[aria-controls="nav-${open}"]`)
        ?.focus();
      setOpen(null);
    }
    document.addEventListener("pointerdown", dismissOnOutsidePointer);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOnOutsidePointer);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [open]);

  const item = (active: boolean) =>
    cn(
      "flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-bold transition",
      FOCUS,
      active ? "bg-badge/10 text-badge" : "text-ink hover:bg-line/40"
    );

  return (
    <nav
      ref={container}
      aria-label="Primary navigation"
      onBlur={(event) => {
        // Keyboard focus moving on past the menu closes its panel.
        if (
          event.relatedTarget instanceof Node &&
          !container.current?.contains(event.relatedTarget)
        )
          setOpen(null);
      }}
      className="relative hidden items-center gap-1 lg:flex"
    >
      {packsPage && (
        <Link
          to={packsPage.to}
          aria-current={section === "packs" ? "page" : undefined}
          className={item(section === "packs")}
        >
          <packsPage.Icon aria-hidden="true" size={16} />
          {packsPage.label}
        </Link>
      )}
      {(Object.keys(groups) as Group[]).map((group) => {
        const { label, Icon } = groups[group];
        return (
          <div key={group}>
            <button
              type="button"
              aria-expanded={open === group}
              aria-controls={`nav-${group}`}
              aria-current={section === group ? "true" : undefined}
              onClick={() => setOpen(open === group ? null : group)}
              className={item(section === group)}
            >
              <Icon aria-hidden="true" size={16} />
              {label}
              <ChevronDown
                aria-hidden="true"
                size={14}
                className={cn(
                  "transition-transform motion-reduce:transition-none",
                  open === group && "rotate-180"
                )}
              />
            </button>
            {open === group && (
              <GroupPanel
                group={group}
                id={`nav-${group}`}
                pathname={pathname}
                onNavigate={() => setOpen(null)}
              />
            )}
          </div>
        );
      })}
      <Link
        to={leaderboardPage.to}
        aria-current={section === "leaderboard" ? "page" : undefined}
        className={item(section === "leaderboard")}
      >
        <Trophy aria-hidden="true" size={16} />
        Leaderboard
      </Link>
    </nav>
  );
}

type Tile = { key: string; label: string; to: string; Icon: LucideIcon };

function SectionTitle({ title, here }: { title: string; here?: boolean }) {
  return (
    <h2
      className={cn(
        "flex items-center gap-1.5 px-1 pb-2 pt-4 text-[11px] font-extrabold uppercase tracking-wider",
        here ? "text-ink" : "text-muted"
      )}
    >
      {title}
      {/* The part of the site you are in, as the desktop menu marks it. */}
      {here && (
        <>
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-badge"
          />
          <span className="sr-only">(you are here)</span>
        </>
      )}
    </h2>
  );
}

function TileGrid({
  title,
  tiles,
  tint,
  pathname,
  listed,
  here
}: {
  title: string;
  tiles: Tile[];
  tint: string;
  pathname: string;
  listed: MenuLink[];
  here?: boolean;
}) {
  return (
    <section>
      <SectionTitle title={title} here={here} />
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {tiles.map((tile) => {
          const current = isCurrentPage(tile, pathname, listed);
          return (
            <li key={tile.key}>
              <Link
                to={tile.to}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex h-full flex-col items-center gap-1.5 rounded-2xl border p-3 text-center",
                  FOCUS,
                  current ? "border-badge bg-badge/5" : "border-line"
                )}
              >
                <span
                  className={cn(
                    "grid h-11 w-11 place-items-center rounded-2xl",
                    tint
                  )}
                >
                  <tile.Icon aria-hidden="true" size={21} />
                </span>
                <span className="text-xs font-bold leading-tight text-ink">
                  {tile.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function PhoneMenu({
  pathname,
  onClose
}: {
  pathname: string;
  onClose: () => void;
}) {
  const { address } = useAccount();
  const menu = useRef<HTMLElement>(null);

  useEffect(() => {
    const toggle = document.querySelector<HTMLElement>(
      '[aria-controls="mobile-navigation"]'
    );
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        toggle?.focus();
        return;
      }
      if (event.key !== "Tab" || !menu.current || !toggle) return;
      // The page behind the menu is out of reach: Tab cycles through the
      // menu's button and links only.
      const stops = [
        toggle,
        ...menu.current.querySelectorAll<HTMLElement>("a[href]")
      ];
      const at = stops.indexOf(document.activeElement as HTMLElement);
      const next = event.shiftKey
        ? at <= 0
          ? stops.length - 1
          : at - 1
        : at === -1 || at === stops.length - 1
          ? 0
          : at + 1;
      event.preventDefault();
      stops[next].focus();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const me: Tile[] = address
    ? [
        {
          key: "me-collection",
          label: "My collection",
          to: personalCollectionHref(address.toLowerCase()),
          Icon: WalletCards
        },
        {
          key: "me-battles",
          label: "My Arena",
          to: "/arena/me",
          Icon: Swords
        },
        ...(environment.portalsEnabled
          ? [
              {
                key: "me-grading",
                label: "My graded cards",
                to: "/grading/mine",
                Icon: BadgeCheck
              }
            ]
          : []),
        {
          key: "me-orders",
          label: "My orders",
          to: "/orders",
          Icon: ClipboardList
        },
        ...(environment.discordCollectorEnabled
          ? [
              {
                key: "me-settings",
                label: "Settings",
                to: "/settings",
                Icon: Settings
              }
            ]
          : [])
      ]
    : [];
  const listed = [...menuPages, ...me];
  const section = siteSection(pathname);
  const community = [
    { ...leaderboardPage, tint: "bg-amber-100 text-amber-700" },
    { ...proposalsPage, tint: "bg-grape/10 text-grape" }
  ];
  return (
    <nav
      ref={menu}
      id="mobile-navigation"
      aria-label="Mobile navigation"
      onClick={(event) => {
        // Selecting the current page leaves the location unchanged.
        if (event.target instanceof Element && event.target.closest("a[href]"))
          onClose();
      }}
      className="fixed inset-x-0 bottom-0 top-16 z-40 overflow-y-auto overscroll-contain border-t border-line bg-white px-4 pb-10 lg:hidden"
    >
      {/* Lined up with the header; tablets fit a whole group in a row. */}
      <div className="mx-auto max-w-6xl">
        {packsPage && (
          <section>
            <SectionTitle title="Packs" here={section === "packs"} />
            <Link
              to={packsPage.to}
              aria-current={section === "packs" ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-2xl border p-3",
                FOCUS,
                section === "packs" ? "border-badge bg-badge/5" : "border-line"
              )}
            >
              <img
                src={packsPage.art}
                alt=""
                width={1024}
                height={1536}
                loading="lazy"
                className="h-14 w-auto shrink-0 drop-shadow-md"
              />
              <span className="min-w-0">
                <span className="block text-sm font-extrabold text-ink">
                  {packsPage.label}
                </span>
                <span className="block text-xs text-muted">
                  {packsPage.blurb}
                </span>
              </span>
            </Link>
          </section>
        )}
        <TileGrid
          title="Collection"
          tiles={menuCollectionPages}
          tint={groups.collection.tint}
          pathname={pathname}
          listed={listed}
          here={section === "collection"}
        />
        <TileGrid
          title="Play"
          tiles={playPages}
          tint={groups.play.tint}
          pathname={pathname}
          listed={listed}
          here={section === "play"}
        />
        <SectionTitle title="Community" />
        <ul className="grid gap-2 sm:grid-cols-2">
          {community.map((page) => {
            const current = isCurrentPage(page, pathname, listed);
            return (
              <li key={page.key}>
                <Link
                  to={page.to}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "flex h-full items-center gap-3 rounded-2xl border p-3",
                    FOCUS,
                    current ? "border-badge bg-badge/5" : "border-line"
                  )}
                >
                  <span
                    className={cn(
                      "grid h-11 w-11 shrink-0 place-items-center rounded-2xl",
                      page.tint
                    )}
                  >
                    <page.Icon aria-hidden="true" size={21} />
                  </span>
                  <span>
                    <span className="block text-sm font-bold text-ink">
                      {page.label}
                    </span>
                    <span className="block text-xs text-muted">
                      {page.blurb}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        {me.length > 0 && (
          <TileGrid
            title="Me"
            tiles={me}
            tint="bg-success/10 text-success"
            pathname={pathname}
            listed={listed}
          />
        )}
      </div>
    </nav>
  );
}

export function Nav() {
  const { pathname, search } = useLocation();
  const [phoneMenuOpen, setPhoneMenuOpen] = useState(false);
  const exomonView = isExomonAddress(pathname, search);

  const closePhoneMenu = useCallback(() => setPhoneMenuOpen(false), []);

  // A new page closes the phone menu, and so does a window growing wide
  // enough for the desktop menu, where the phone menu is hidden.
  useEffect(() => setPhoneMenuOpen(false), [pathname, search]);
  useEffect(() => {
    if (!phoneMenuOpen) return;
    const wide = window.matchMedia("(min-width: 1024px)");
    const close = () => wide.matches && setPhoneMenuOpen(false);
    close();
    wide.addEventListener("change", close);
    return () => wide.removeEventListener("change", close);
  }, [phoneMenuOpen]);

  // The page behind the open phone menu stays still.
  useEffect(() => {
    if (!phoneMenuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [phoneMenuOpen]);

  // The phone menu sits beside the header, not inside it: the header's blur
  // would otherwise hold a fixed menu inside the header's own box.
  return (
    <>
      <header className="sticky top-0 z-50 border-b border-line bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 lg:gap-6">
          <Logo onClick={() => setPhoneMenuOpen(false)} />
          <DesktopMenu pathname={pathname} />
          <div className="ml-auto flex items-center gap-2">
            {!exomonView && <WalletCollectionButton />}
            <button
              type="button"
              className={cn(
                "grid h-10 w-10 place-items-center rounded-full border border-line text-ink transition hover:bg-line/40 lg:hidden",
                FOCUS
              )}
              aria-label={phoneMenuOpen ? "Close menu" : "Open menu"}
              aria-controls="mobile-navigation"
              aria-expanded={phoneMenuOpen}
              onClick={() => setPhoneMenuOpen((open) => !open)}
            >
              {phoneMenuOpen ? (
                <X aria-hidden="true" size={19} />
              ) : (
                <Menu aria-hidden="true" size={19} />
              )}
            </button>
          </div>
        </div>
      </header>
      {phoneMenuOpen && (
        <PhoneMenu pathname={pathname} onClose={closePhoneMenu} />
      )}
    </>
  );
}
