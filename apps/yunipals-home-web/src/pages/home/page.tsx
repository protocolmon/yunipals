import { ArrowRight, Check, Search } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent
} from "react";
import { Link, useNavigate } from "react-router-dom";

import type { SitePage } from "@/components/navigation/sitePages";
import { collectorHref } from "@/lib/collectionEdition";
import { isOwnerInput } from "@/lib/yunipalsIndexer";
import { cn } from "@/lib/utils";

import { homeSteps, stories, type HomeStep } from "./content";

/*
 * The home page: a welcome with the two main ways in, then one step per
 * thing to do on the site. Each step switches between the pages inside it,
 * with a picture on one side and what the page offers on the other.
 */

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-badge focus-visible:ring-offset-2";
const BUTTON =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-sm font-extrabold transition";
const FADE = "motion-safe:animate-fade-in";

/** Portrait cut-outs, shown whole on a soft backdrop instead of cropped. */
const CUT_OUTS = new Set(["tcg", "packs"]);

function PageArt({ page, className }: { page: SitePage; className?: string }) {
  return (
    <span
      className={cn("relative block overflow-hidden bg-lavender/40", className)}
    >
      {page.key === "comics" ? (
        // The comics picture is a cut-out fighter: put it in the Arena.
        <>
          <img
            src="/images/arena/anime-background.webp"
            alt=""
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <img
            src="/images/arena/anime-chick.webp"
            alt=""
            loading="lazy"
            className="absolute bottom-[18%] left-[14%] h-[45%] w-auto"
          />
          <img
            src="/images/arena/anime-turtle.webp"
            alt=""
            loading="lazy"
            className="absolute bottom-[18%] right-[12%] h-[40%] w-auto -scale-x-100"
          />
        </>
      ) : CUT_OUTS.has(page.key) ? (
        <>
          <span className="absolute inset-0 bg-gradient-to-br from-grape/80 via-badge/60 to-lavender" />
          <img
            src={page.art}
            alt=""
            loading="lazy"
            className="absolute inset-0 h-full w-full object-contain p-4 drop-shadow-xl"
          />
        </>
      ) : (
        // The whole picture, never cropped: the room it leaves is filled
        // by a soft blur of the same picture (one download, used twice).
        <>
          <img
            src={page.art}
            alt=""
            loading="lazy"
            className="absolute inset-0 h-full w-full scale-125 object-cover blur-2xl"
          />
          <span className="absolute inset-0 bg-ink/25" />
          <span className="absolute inset-0 flex items-center justify-center">
            <img
              src={page.art}
              alt=""
              loading="lazy"
              className="fade-edges max-h-full max-w-full"
            />
          </span>
        </>
      )}
    </span>
  );
}

function CollectorSearch() {
  const navigate = useNavigate();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = value.trim();
    if (!isOwnerInput(input)) {
      setError("Enter a wallet address or an ENS name such as name.eth.");
      return;
    }
    setError("");
    navigate(collectorHref(input, "og"));
  }

  return (
    <form onSubmit={submit} className="mt-10 max-w-md" noValidate>
      <label
        htmlFor="home-collector-search"
        className="mb-2 block text-sm font-semibold text-white/80"
      >
        Find a collector
      </label>
      <div className="flex items-center gap-2 rounded-full border border-line bg-white p-1.5 shadow-sm">
        <Search
          aria-hidden="true"
          size={17}
          className="ml-3 shrink-0 text-muted"
        />
        <input
          id="home-collector-search"
          type="search"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Wallet or name.eth"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "home-search-error" : undefined}
          className="h-10 min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted"
        />
        <button
          type="submit"
          className={cn(
            "h-10 shrink-0 rounded-full bg-ink px-5 text-sm font-extrabold text-white",
            FOCUS
          )}
        >
          Find
        </button>
      </div>
      {error && (
        <p
          id="home-search-error"
          role="alert"
          className="mt-2 px-4 text-sm font-semibold text-white"
        >
          {error}
        </p>
      )}
    </form>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden">
      <img
        src="/images/yunipals-ethereum-banner.webp"
        alt="Yunipals gathered in a moonlit meadow"
        width={1920}
        height={823}
        loading="eager"
        // React 18 drops the camelCase fetchPriority with a warning; it
        // passes the lowercase attribute on to the page as written.
        {...{ fetchpriority: "high" }}
        className="absolute inset-0 h-full w-full object-cover"
      />
      {/* On a phone the text spans the picture, so the whole picture is
          darkened; on a wide screen only the side under the text is. */}
      <div className="absolute inset-0 bg-gradient-to-b from-ink/75 via-ink/60 to-ink/80 lg:bg-gradient-to-r lg:from-ink/90 lg:via-ink/60 lg:to-transparent" />
      <div className="relative mx-auto max-w-6xl px-4 py-16 lg:py-24">
        <p className="text-xs font-extrabold uppercase tracking-wider text-lavender">
          The world of Yunipals
        </p>
        <h1 className="display mt-2 max-w-xl text-4xl text-white lg:text-6xl">
          Collect, battle and explore with Yunipals
        </h1>
        <p className="mt-4 max-w-md leading-relaxed text-white/85 lg:max-w-lg lg:text-lg">
          Browse the collection on Ethereum, Polygon, BNB Chain and Base, send
          your Yunipals into battle and explore the world they live in.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link
            to="/collection"
            className={cn(
              BUTTON,
              "bg-grape text-white hover:bg-grape/90",
              FOCUS
            )}
          >
            Browse the collection
          </Link>
          <Link
            to="/arena"
            className={cn(
              BUTTON,
              "border border-white/40 text-white hover:bg-white/10",
              FOCUS
            )}
          >
            Join a battle
          </Link>
        </div>
        <CollectorSearch />
      </div>
    </section>
  );
}

const STEP_KEYS: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1
};

function Step({ step, index }: { step: HomeStep; index: number }) {
  const [picked, setPicked] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const [mark, setMark] = useState({ left: 0, width: 0 });
  const page = step.pages[picked];
  const story = stories[page.key];
  const single = step.pages.length === 1;
  const id = `home-${step.key}`;

  // The white marker slides under the picked page, and stays there when
  // the switch changes size.
  const place = useCallback(() => {
    const tab =
      track.current?.querySelectorAll<HTMLElement>('[role="tab"]')[picked];
    if (tab) setMark({ left: tab.offsetLeft, width: tab.offsetWidth });
  }, [picked]);
  useLayoutEffect(place, [place]);
  useEffect(() => {
    if (!track.current) return;
    const observer = new ResizeObserver(place);
    observer.observe(track.current);
    return () => observer.disconnect();
  }, [place]);

  function pick(tab: number, focus = false) {
    setPicked(tab);
    const element =
      track.current?.querySelectorAll<HTMLElement>('[role="tab"]')[tab];
    element?.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (focus) element?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const count = step.pages.length;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? count - 1
          : STEP_KEYS[event.key] === undefined
            ? -1
            : (picked + STEP_KEYS[event.key] + count) % count;
    if (next < 0) return;
    event.preventDefault();
    pick(next, true);
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className={cn("py-14 lg:py-20", index % 2 === 1 && "bg-line/40")}
    >
      <div className="mx-auto max-w-6xl px-4">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-extrabold uppercase tracking-wider text-badge">
            {String(index + 1).padStart(2, "0")}
          </p>
          <h2
            id={`${id}-title`}
            className="display mt-2 text-3xl text-ink lg:text-5xl"
          >
            {step.title}
          </h2>
          <p className="mx-auto mt-3 text-muted lg:text-lg">{step.text}</p>
        </div>

        {!single && (
          <div className="mt-8 flex justify-center">
            <div
              ref={track}
              role="tablist"
              aria-label={`${step.title}: pages`}
              onKeyDown={onKeyDown}
              className="relative flex max-w-full overflow-x-auto rounded-full bg-line p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <span
                aria-hidden="true"
                className="absolute bottom-1 top-1 rounded-full bg-white shadow-sm transition-[left,width] duration-300 ease-out motion-reduce:transition-none"
                style={{ left: mark.left, width: mark.width }}
              />
              {step.pages.map((item, tab) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  id={`${id}-tab-${tab}`}
                  aria-selected={tab === picked}
                  aria-controls={`${id}-panel`}
                  tabIndex={tab === picked ? 0 : -1}
                  onClick={() => pick(tab)}
                  className={cn(
                    "relative z-10 inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-1.5 text-xs font-bold transition-colors min-[360px]:px-2 min-[360px]:text-[13px] sm:px-4 sm:text-sm",
                    FOCUS,
                    tab === picked ? "text-ink" : "text-muted hover:text-ink"
                  )}
                >
                  <item.Icon
                    aria-hidden="true"
                    size={16}
                    className="hidden sm:block"
                  />
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div
          id={`${id}-panel`}
          role={single ? undefined : "tabpanel"}
          aria-labelledby={single ? undefined : `${id}-tab-${picked}`}
          className="mt-8 grid gap-6 sm:gap-8 lg:mt-10 lg:grid-cols-[1.15fr_1fr] lg:items-stretch lg:gap-14"
        >
          {/* The button below opens the page; the picture is a second,
              pointer-only way in. */}
          <Link
            to={page.to}
            tabIndex={-1}
            aria-hidden="true"
            className={cn(
              "group relative block overflow-hidden rounded-3xl bg-ink shadow-cardHover lg:h-full lg:rounded-[2rem]",
              index % 2 === 1 && "lg:order-2"
            )}
          >
            <PageArt
              key={page.key}
              page={page}
              className={cn(
                "aspect-[16/10] w-full transition duration-700 group-hover:scale-[1.03] motion-reduce:transition-none lg:aspect-auto lg:h-full lg:min-h-[26rem]",
                FADE
              )}
            />
          </Link>

          <div
            key={page.key}
            className={cn("min-w-0 px-1 lg:self-center lg:py-2", FADE)}
          >
            <h3 className="display text-2xl text-ink lg:text-3xl">
              {page.label}
            </h3>
            <p className="mt-3 text-lg font-semibold text-ink">
              {story.tagline}
            </p>
            <p className="mt-2 max-w-xl leading-relaxed text-muted">
              {story.about}
            </p>
            {story.chains && (
              <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Chains">
                {story.chains.map((chain) => (
                  <li
                    key={chain}
                    className="rounded-full bg-line/70 px-2.5 py-1 text-xs font-bold text-ink"
                  >
                    {chain}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-6 border-t border-line pt-5">
              <p className="mb-3 text-xs font-extrabold uppercase tracking-wider text-muted">
                What you can do
              </p>
              <ul className="space-y-2">
                {story.does.map((line) => (
                  <li key={line} className="flex items-start gap-2.5 text-sm">
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-success/15 text-success">
                      <Check aria-hidden="true" size={13} strokeWidth={3} />
                    </span>
                    <span className="text-ink">{line}</span>
                  </li>
                ))}
              </ul>
            </div>
            <Link
              to={page.to}
              className={cn(
                BUTTON,
                "mt-7 bg-grape text-white hover:bg-grape/90",
                FOCUS
              )}
            >
              {story.cta}
              <ArrowRight aria-hidden="true" size={16} />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function Invitation({ afterTinted }: { afterTinted: boolean }) {
  // After a white step the two sections share one gap, not two.
  return (
    <section
      aria-labelledby="home-invitation-title"
      className={cn("pb-14 lg:pb-20", afterTinted ? "pt-14 lg:pt-20" : "pt-0")}
    >
      <div className="mx-auto max-w-6xl px-4">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-grape via-badge to-ethereum px-6 pb-44 pt-10 text-white shadow-cardHover sm:px-10 md:pb-52 md:pt-12 lg:rounded-[2rem] lg:px-14 lg:py-16">
          <div className="relative z-10 max-w-md">
            <h2
              id="home-invitation-title"
              className="display text-3xl lg:text-5xl"
            >
              Your Yunipals are waiting
            </h2>
            <p className="mt-4 leading-relaxed text-white/85 lg:text-lg">
              Start with the collection, or send a Yunipal you own into the
              Arena and read the battle comic.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                to="/collection"
                className={cn(
                  BUTTON,
                  "bg-white text-ink hover:bg-white/90",
                  FOCUS
                )}
              >
                Browse the collection
              </Link>
              <Link
                to="/arena"
                className={cn(
                  BUTTON,
                  "border border-white/50 text-white hover:bg-white/10",
                  FOCUS
                )}
              >
                Join a battle
              </Link>
            </div>
          </div>
          {/* Two Arena fighters: under the text up to tablets, beside it
              from 1024px, where the text column leaves them room. */}
          <img
            src="/images/arena/anime-chick.webp"
            alt=""
            width={456}
            height={600}
            loading="lazy"
            className="pointer-events-none absolute bottom-0 right-[38%] h-36 w-auto drop-shadow-xl md:right-60 md:h-48 lg:right-72 lg:h-56 xl:right-80 xl:h-64"
          />
          <img
            src="/images/arena/anime-turtle.webp"
            alt=""
            width={666}
            height={600}
            loading="lazy"
            className="pointer-events-none absolute bottom-0 right-4 h-32 w-auto -scale-x-100 drop-shadow-xl md:right-10 md:h-44 lg:right-14 lg:h-60"
          />
        </div>
      </div>
    </section>
  );
}

export function HomePage() {
  // The title and description come from the route's metadata, as the
  // server renders them.
  return (
    <main>
      <Hero />
      {homeSteps.map((step, index) => (
        <Step key={step.key} step={step} index={index} />
      ))}
      <Invitation afterTinted={(homeSteps.length - 1) % 2 === 1} />
    </main>
  );
}
