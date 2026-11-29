import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { Link } from "react-router-dom";
import {
  crewSlotMatches,
  isCrewNewborn
} from "@protopals/yunipals-market-core/serums";

import { environment } from "@/environment";
import {
  crewCardUnavailable,
  dailyCrewLabels,
  dailyCrewImages,
  fetchDailyCrew
} from "@/lib/dailyCrew";
import type { AdventureCard } from "@/lib/evolution";
import { cn } from "@/lib/utils";
import { adventureButton } from "./AdventureCards";

const slots = [0, 1, 2];

export function AdventureCrewRequirements({
  card,
  owned,
  open,
  busy
}: {
  card: AdventureCard;
  owned: boolean;
  open: boolean | undefined;
  busy: boolean;
}) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const timer = setInterval(
      () => setNow(Math.floor(Date.now() / 1000)),
      1000
    );
    return () => clearInterval(timer);
  }, []);
  const daily = useQuery({
    queryKey: ["evolution", "daily-crew"],
    queryFn: ({ signal }) => fetchDailyCrew(signal),
    enabled: environment.evolutionEnabled,
    refetchInterval: 15000
  });
  const rules = daily.data;
  const current = rules?.day === Math.floor(now / 86400);
  const ready = Boolean(
    rules?.enabled && rules.ready && current && !daily.isError
  );
  const matches = rules
    ? slots.map((_, slot) => crewSlotMatches(card, slot, rules))
    : [];
  const unavailable = crewCardUnavailable(
    card,
    Math.min(now, rules?.timestamp ?? now)
  );
  const reason = daily.isError
    ? "Today's crew requirements are unavailable. Please retry."
    : !rules
      ? "Loading today's crew requirements…"
      : !current
        ? "The UTC day has changed. Waiting for today's crew requirements…"
        : !rules.enabled
          ? "Crew adventures are being prepared."
          : !rules.ready
            ? "Today's crew requirements have not been revealed yet."
            : !matches.some(Boolean)
              ? "This Yunipal does not match any of today's crew slots."
              : unavailable
                ? unavailable
                : !owned
                  ? "Connect the owning wallet to build a crew with this Yunipal."
                  : open !== true
                    ? open === false
                      ? "Adventures are currently paused."
                      : "Checking adventure availability…"
                    : busy
                      ? "Finish the current action before building a crew."
                      : null;

  return (
    <div className="mt-4" aria-label="Today's crew requirements">
      {ready && rules && (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-bold">Today's crew</h3>
            <p className="text-xs text-muted">
              Required traits · one companion per slot
            </p>
          </div>
          <ul className="mt-3 grid gap-3 sm:grid-cols-3">
            {dailyCrewLabels(rules).map((label, slot) => {
              return (
                <li
                  key={slot}
                  className={cn(
                    "relative flex overflow-hidden rounded-2xl border border-line bg-white text-sm sm:flex-col",
                    matches[slot] && "border-grape/30 bg-lavender/20"
                  )}
                >
                  <img
                    src={dailyCrewImages(rules)[slot]}
                    alt={`${label} trait illustration`}
                    width={400}
                    height={400}
                    loading="lazy"
                    className="aspect-square w-24 shrink-0 object-cover sm:w-full"
                  />
                  <div className="min-w-0 flex-1 self-center p-3 sm:self-auto">
                    <p className="font-bold">{label}</p>
                    <p className="text-xs text-muted">
                      {matches[slot]
                        ? "Matches this Yunipal"
                        : "Needs another companion"}
                    </p>
                  </div>
                  {matches[slot] && (
                    <Check
                      size={26}
                      className="absolute right-2 top-2 rounded-full bg-white p-1 text-grape"
                      aria-hidden="true"
                    />
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-xs text-muted">
            Three different monsters, one per slot. At least one must be born
            today (UTC).
            {isCrewNewborn(card, rules.day) &&
              " This Yunipal meets the born-today requirement."}{" "}
            Requirements change at 00:00 UTC.
          </p>
        </>
      )}
      {reason && (
        <p
          id="crew-detail-status"
          role={daily.isError ? "alert" : "status"}
          className="mt-3 text-sm text-muted"
        >
          {reason}{" "}
          {(daily.isError || (rules && !current)) && (
            <button
              className="font-bold underline"
              onClick={() => void daily.refetch()}
            >
              Retry
            </button>
          )}
        </p>
      )}
      {reason ? (
        <button
          className={cn(adventureButton, "mt-4")}
          disabled
          aria-describedby="crew-detail-status"
        >
          Build today's crew
        </button>
      ) : (
        <Link
          className={cn(adventureButton, "mt-4 inline-flex")}
          to={`/adventures?crewCard=${card.tokenId}#daily-crew`}
        >
          Build today's crew
        </Link>
      )}
    </div>
  );
}
