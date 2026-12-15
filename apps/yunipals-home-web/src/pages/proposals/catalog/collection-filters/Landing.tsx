import { useState } from "react";

import { updateCollectionChains } from "@/lib/collectionBrowserFilters";
import { cn } from "@/lib/utils";
import { FilterBar } from "@/components/collection-filters/FilterBar";
import {
  startFilters,
  type FilterState
} from "@/components/collection-filters/model";
import { FOCUS } from "@/components/collection-filters/parts";
import {
  OG_PROFILE,
  TCG_PROFILE,
  tcgStartFilters,
  type ProfileId
} from "@/components/collection-filters/profiles";
import { TcgFilterBar } from "@/components/collection-filters/TcgFilterBar";
import { DependencyMap } from "./DependencyMap";
import {
  ForSaleSwitch,
  ResultCount,
  Results,
  SortSelect,
  TcgResults
} from "./Preview";
import { useFacets } from "./usePreviewData";

const PROFILES = [OG_PROFILE, TCG_PROFILE];

const NEEDS = [
  {
    who: "Browsers",
    want: "See beautiful or rare Yunipals without knowing any trait names.",
    today: "The page opens on 17 closed sections and long lists of names."
  },
  {
    who: "Collectors with a target",
    want: "Find an exact combination, like a Gold Unidragon with a Diamond horn.",
    today:
      "Type has 127 values and Color 57; you scroll and search one list at a time."
  },
  {
    who: "Rarity hunters",
    want: "Narrow to the rarest levels and the rare extras.",
    today:
      "Rarity is two number boxes, with capped and raw scores ranging from 2 to 54 million."
  },
  {
    who: "Buyers",
    want: "See what is for sale, on the chain they can buy on.",
    today:
      "Sale filters and chains sit apart from the traits, in their own boxes."
  },
  {
    who: "Phone visitors",
    want: "Filter with a thumb and know what they will get before applying.",
    today: "The phone drawer repeats the long desktop list."
  }
];

const PROBLEMS = [
  "17 sections in one column, about 1,600 pixels tall, and only Type and Color are open.",
  "Special, First Edition and Airdrop are lists with a single “Yes” to tick, instead of switches.",
  "Chain appears three times: the chain buttons, Origin Chain and Opening Network.",
  "Rarity needs typed numbers; nothing shows what a good number is.",
  "Nothing above the cards shows which filters are in use or how to remove one.",
  "Values are plain names: no colour swatches, no shares, no sense of what is rare.",
  "The counts beside values never change as you filter, so combinations can end at zero.",
  "The sidebar takes a quarter of the width, so the cards shrink."
];

const HOW = [
  {
    title: "A bar over the cards",
    text: "Type, Color, Horn, Rarity, Extras and Chain, each one button that opens in place. Every value is listed with its count; choices apply at once and show as chips you can remove."
  },
  {
    title: "Deep dive when you want it",
    text: "\u201cDeep dive\u201d under a trait, or \u201cAll traits\u201d, opens the explorer: every trait, each value with its count and share of the collection, sorted by most, rarest or A\u2013Z."
  },
  {
    title: "Know before you apply",
    text: "Choices in the explorer wait for \u201cShow N Yunipals\u201d, which counts the matches first. Close it and nothing changes."
  }
];

export function Landing() {
  const [filters, setFilters] = useState(startFilters);
  const [width, setWidth] = useState<"desktop" | "phone">("desktop");
  const [profileId, setProfileId] = useState<ProfileId>("og");
  const profile = profileId === "og" ? OG_PROFILE : TCG_PROFILE;
  const [tcgFilters, setTcgFilters] = useState(tcgStartFilters);
  const tcgState: FilterState = {
    filters: tcgFilters,
    setFilters: setTcgFilters,
    facets: undefined
  };
  const { facets, error, retry } = useFacets(filters);
  const state: FilterState = {
    filters,
    setFilters: (next) =>
      setFilters((current) => updateCollectionChains(current, next)),
    facets
  };

  return (
    <>
      <section className="max-w-3xl space-y-3 text-muted">
        <p className="text-lg leading-relaxed">
          A new filter for the main page: a bar over the cards for everyday
          searches, and a trait explorer for a deeper look. It works on the real
          collection, so try it with what you would actually look for.
        </p>
        <p className="text-sm">
          The For sale switch is drawn but not connected here.
        </p>
      </section>

      <section aria-labelledby="needs" className="mt-8">
        <h2 id="needs" className="font-display text-2xl text-ink">
          Who filters, and what gets in their way
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {NEEDS.map((need) => (
            <div
              key={need.who}
              className="rounded-card border border-line bg-white p-4"
            >
              <p className="font-bold text-ink">{need.who}</p>
              <p className="mt-1 text-sm text-ink/80">{need.want}</p>
              <p className="mt-2 text-xs text-muted">
                <span className="font-bold">Today: </span>
                {need.today}
              </p>
            </div>
          ))}
        </div>
        <details className="mt-3 rounded-card border border-line bg-white p-4">
          <summary className={cn("cursor-pointer font-bold text-ink", FOCUS)}>
            What makes today&rsquo;s filter hard to use ({PROBLEMS.length})
          </summary>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-ink/80">
            {PROBLEMS.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </details>
      </section>

      <section aria-labelledby="how" className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="how" className="font-display text-2xl text-ink">
            How the new filter works
          </h2>
          <div role="group" aria-label="Width" className="hidden gap-1 md:flex">
            {(["desktop", "phone"] as const).map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={width === item}
                onClick={() => setWidth(item)}
                className={cn(
                  "h-8 rounded-full px-3 text-xs font-bold capitalize",
                  FOCUS,
                  width === item
                    ? "bg-ink text-white"
                    : "text-muted hover:bg-line/60"
                )}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
        <ol className="mt-3 grid gap-3 md:grid-cols-3">
          {HOW.map((step, index) => (
            <li
              key={step.title}
              className="rounded-card border border-line bg-white p-4"
            >
              <p className="text-xs font-bold tabular-nums text-grape">
                {index + 1}
              </p>
              <p className="mt-1 font-bold text-ink">{step.title}</p>
              <p className="mt-1 text-sm text-ink/80">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div
          role="group"
          aria-label="Collection"
          className="flex gap-1 rounded-full bg-line/50 p-1"
        >
          {PROFILES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={profileId === item.id}
              onClick={() => setProfileId(item.id)}
              className={cn(
                "h-8 rounded-full px-4 text-xs font-bold",
                FOCUS,
                profileId === item.id
                  ? "bg-white text-ink shadow"
                  : "text-muted hover:text-ink"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <p className="min-w-0 flex-1 basis-64 text-sm text-muted">
          {profile.description}
        </p>
      </div>

      {profileId === "og" && error && (
        <p role="alert" className="mt-4 text-sm text-muted">
          The trait lists could not be loaded.{" "}
          <button
            type="button"
            onClick={() => void retry()}
            className={cn("font-bold text-ink underline", FOCUS)}
          >
            Try again
          </button>
        </p>
      )}

      <section
        aria-label="Filter preview"
        className={cn(
          // The filter lays itself out by this box's width, so the Phone
          // preview is the real phone layout.
          "mt-4 rounded-[28px] border border-line bg-[#fbfbfe] p-4 [container-type:inline-size] sm:p-6",
          width === "phone" && "mx-auto max-w-[430px]"
        )}
      >
        {profileId === "og" ? (
          <FilterBar
            state={state}
            phone={width === "phone"}
            sale={<ForSaleSwitch />}
            sort={<SortSelect state={state} />}
            summary={<ResultCount filters={filters} />}
            results={<Results state={state} />}
          />
        ) : (
          <TcgFilterBar
            state={tcgState}
            phone={width === "phone"}
            results={<TcgResults state={tcgState} />}
          />
        )}
      </section>

      <DependencyMap />
    </>
  );
}
