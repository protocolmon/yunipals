import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Compass,
  Crown,
  Gift,
  Images,
  Orbit,
  RectangleVertical,
  Receipt,
  Settings,
  Sparkles,
  Swords,
  TreePalm,
  Trophy,
  type LucideIcon
} from "lucide-react";
import { Link } from "react-router-dom";

import { cn } from "@/lib/utils";

/*
 * The accepted navigation: the menu map, the home page design and the
 * new addresses. Everything here describes the site as it now works,
 * except the section marked as the next round.
 */

type Entry = { label: string; Icon: LucideIcon; note?: string };

const MENU: {
  title: string;
  text: string;
  tint: string;
  entries: Entry[];
}[] = [
  {
    title: "Collection",
    text: "Every collection, each at its own address.",
    tint: "bg-ethereum/10 text-ethereum",
    entries: [
      { label: "OG", Icon: Sparkles },
      { label: "OG Base", Icon: Crown },
      { label: "TCG", Icon: RectangleVertical },
      { label: "Islands", Icon: TreePalm }
    ]
  },
  {
    title: "Play",
    text: "Everything you can do with your Yunipals.",
    tint: "bg-grape/10 text-grape",
    entries: [
      { label: "Arena", Icon: Swords },
      { label: "Comics", Icon: BookOpen },
      { label: "Adventures", Icon: Compass },
      { label: "Grading", Icon: BadgeCheck, note: "when portals are open" }
    ]
  },
  {
    title: "Me",
    text: "Your wallet's menu, once it is connected.",
    tint: "bg-success/10 text-success",
    entries: [
      { label: "My collection", Icon: Images },
      { label: "My Arena", Icon: Swords },
      {
        label: "My graded cards",
        Icon: BadgeCheck,
        note: "when portals are open"
      },
      { label: "My orders", Icon: Receipt },
      { label: "Settings", Icon: Settings }
    ]
  }
];

const STEPS: {
  title: string;
  pages: string;
  art: string;
  /** Show the whole picture instead of filling the frame. */
  whole?: boolean;
}[] = [
  {
    title: "Open packs",
    pages: "Packs",
    art: "/images/boosters/yunipals-pack-v1.webp",
    whole: true
  },
  {
    title: "Collect",
    pages: "OG · OG Base · TCG · Exomon",
    art: "/images/yunipals-ethereum-banner.webp"
  },
  {
    title: "Battle",
    pages: "Arena",
    art: "/images/arena/anime-background.webp"
  },
  {
    title: "Go on adventures",
    pages: "Adventures",
    art: "/images/monster-actions/adventures-v1.webp"
  },
  {
    title: "Compete",
    pages: "Leaderboard",
    art: "/images/adventure-crew/yunidragon-blue.webp"
  },
  {
    title: "Grade",
    pages: "Grading",
    art: "/images/monster-actions/grading-v1.webp"
  },
  {
    title: "Explore",
    pages: "Islands · Comics",
    art: "/images/yunipals-islands-square.webp"
  }
];

const ADDRESSES: [string, string][] = [
  ["/", "/collection"],
  ["/?edition=airdrop", "/collection/og-base"],
  ["/?edition=tcg", "/collection/tcg"],
  ["/?collection=islands", "/collection/islands"],
  ["/?chain=solana or /exomon", "/collection/exomon"]
];

const NEXT = [
  "Comics at /comics and packs at /packs, with the old addresses still working.",
  "Your own pages gathered under /me.",
  "Retire the racing page, which nothing links to."
];

const HEADING = "font-display text-2xl text-ink sm:text-3xl";

export function Landing() {
  return (
    <div className="space-y-14">
      <div className="flex max-w-3xl flex-wrap items-center gap-4 rounded-2xl bg-grape/10 px-5 py-4 text-ink">
        <p className="min-w-0 flex-1">
          <span className="font-extrabold">Accepted.</span> The new home page
          and menu are on the site. Every old collection link still works and
          leads to the new address.
        </p>
        <Link
          to="/"
          className="inline-flex h-10 items-center gap-2 rounded-full bg-grape px-5 text-sm font-extrabold text-white transition hover:bg-grape/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-badge focus-visible:ring-offset-2"
        >
          Open the home page
          <ArrowRight aria-hidden="true" size={16} />
        </Link>
      </div>

      <section className="max-w-3xl space-y-4 text-lg leading-relaxed text-muted">
        <h2 className={HEADING}>Why change it</h2>
        <p>
          The collection used to be the front door. Anyone arriving at
          yunipals.com landed in a grid of cards, and the Arena, packs, grading
          and the comics were a row of links nobody had a reason to open. The
          collection&rsquo;s editions also shared one address, told apart only
          by a query such as <code>?edition=tcg</code>.
        </p>
        <p>
          Now the home page shows what you can do with Yunipals, the menu groups
          the pages by what they are for, and each collection has an address you
          can read and share.
        </p>
      </section>

      <section className="space-y-5">
        <div className="max-w-3xl">
          <h2 className={HEADING}>The menu</h2>
          <p className="mt-1 text-muted">
            Packs comes first, on its own, while packs are on sale. Collection
            and Play open a panel with a short line about each page. Leaderboard
            sits beside them, and the wallet button holds your own pages. On a
            phone, one button opens every page as a grid of icons, with Packs at
            the top. The menus always mark the one page you are on.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {MENU.map((group) => (
            <article
              key={group.title}
              className="rounded-3xl border border-line bg-white p-5"
            >
              <h3 className="text-lg font-extrabold text-ink">{group.title}</h3>
              <p className="text-sm text-muted">{group.text}</p>
              <ul className="mt-4 space-y-2">
                {group.entries.map((entry) => (
                  <li key={entry.label} className="flex items-center gap-3">
                    <span
                      className={cn(
                        "grid h-9 w-9 shrink-0 place-items-center rounded-xl",
                        group.tint
                      )}
                    >
                      <entry.Icon aria-hidden="true" size={17} />
                    </span>
                    <span className="text-sm font-bold text-ink">
                      {entry.label}
                      {entry.note && (
                        <span className="block text-xs font-normal text-muted">
                          {entry.note}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
        <ul className="space-y-2 text-sm text-muted">
          <li className="flex items-center gap-2">
            <Gift aria-hidden="true" size={16} className="text-ink" />
            Packs and Leaderboard stay one click away, outside the panels.
          </li>
          <li className="flex items-center gap-2">
            <Trophy aria-hidden="true" size={16} className="text-ink" />
            The collection, Leaderboard and Arena pages share one style of tabs.
            The Arena&rsquo;s tabs are Battles, Comics and My Arena.
          </li>
          <li className="flex items-center gap-2">
            <Orbit aria-hidden="true" size={16} className="text-ink" />
            Exomon left the top menus; the footer and the home page still list
            it.
          </li>
        </ul>
      </section>

      <section className="space-y-5">
        <div className="max-w-3xl">
          <h2 className={HEADING}>The home page</h2>
          <p className="mt-1 text-muted">
            A welcome with two ways in, Browse the collection and Join a battle,
            and a search for any collector by wallet or ENS name. Below it, one
            step per thing to do, starting with Open packs. A step with several
            pages switches between them: a picture on one side, shown whole on a
            soft glow, and on the other what the page offers and a button to
            open it. The picture swaps sides from step to step. Open packs and
            Grade appear only while those features are on.
          </p>
        </div>
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, index) => (
            <li
              key={step.title}
              className="overflow-hidden rounded-3xl border border-line bg-white"
            >
              <img
                src={step.art}
                alt=""
                loading="lazy"
                width={320}
                height={200}
                className={cn(
                  "aspect-[16/10] w-full bg-lavender/40",
                  step.whole ? "object-contain p-2" : "object-cover"
                )}
              />
              <div className="p-4">
                <p className="text-xs font-extrabold uppercase tracking-wider text-badge">
                  {String(index + 1).padStart(2, "0")}
                </p>
                <h3 className="font-extrabold text-ink">{step.title}</h3>
                <p className="text-xs text-muted">{step.pages}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="max-w-3xl text-sm text-muted">
          Ten menu designs and more than a dozen home page designs were tried
          before these two were picked: the menu with icons and descriptions,
          and the home page with a switch and a wide stage.
        </p>
      </section>

      <section className="max-w-3xl space-y-4">
        <h2 className={HEADING}>New addresses</h2>
        <p className="text-muted">
          The old links keep working: they lead to the new address, with their
          filters and sorting kept.
        </p>
        <div className="overflow-hidden rounded-2xl border border-line">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#f7f7fb] text-xs uppercase tracking-wider text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-extrabold">
                  Was
                </th>
                <th scope="col" className="px-4 py-3 font-extrabold">
                  Now
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ADDRESSES.map(([was, now]) => (
                <tr key={now}>
                  <td className="px-4 py-3 font-mono text-muted">{was}</td>
                  <td className="px-4 py-3 font-mono font-bold text-ink">
                    {now}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-muted">
          The Comics tab left the collection: comics are in the Play menu and on
          the home page.
        </p>
      </section>

      <section className="max-w-3xl space-y-3">
        <h2 className={HEADING}>Next round</h2>
        <p className="text-muted">Planned, not yet part of the site:</p>
        <ul className="space-y-2 text-muted">
          {NEXT.map((line) => (
            <li key={line} className="flex gap-2">
              <span
                aria-hidden="true"
                className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-grape"
              />
              {line}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
