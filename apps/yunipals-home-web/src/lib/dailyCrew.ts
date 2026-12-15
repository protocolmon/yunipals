import { z } from "zod";
import { crewAvailability } from "@protopals/yunipals-market-core/crewAvailability";
import type { DailyCrewRequirements } from "@protopals/yunipals-market-core/serums";

import { tcgColors, tcgSpecies } from "@/lib/boosterCollectionGrid";
import {
  evolutionRequest,
  fetchAdventureCards,
  type AdventureView
} from "@/lib/evolution";

export const dailyCrewSchema = z.object({
  enabled: z.boolean(),
  day: z.number().int().positive(),
  timestamp: z.number().int(),
  requestId: z.string().regex(/^\d+$/),
  ready: z.boolean(),
  color: z.number().int().min(0).max(6),
  monsterType: z.number().int().min(0).max(11)
});

export async function fetchDailyCrew(signal?: AbortSignal) {
  return dailyCrewSchema.parse(await evolutionRequest("/crew", signal));
}

const crewAvailabilitySchema = z.object({
  day: z.number().int().positive(),
  timestamp: z.number().int(),
  canFormCrew: z.boolean(),
  missingSlots: z.array(z.number().int().min(0).max(2)),
  needsNewborn: z.boolean(),
  needsDistinct: z.boolean()
});

export async function fetchCrewAvailability(
  owner: string,
  rules: DailyCrewRequirements & { timestamp: number },
  signal?: AbortSignal
) {
  const day = rules.day;
  let response: unknown;
  try {
    response = await evolutionRequest(
      `/crew/availability?${new URLSearchParams({ owner, day: String(day) })}`,
      signal
    );
  } catch (error) {
    if (signal?.aborted) throw error;
    // Older deployments may lack the fast endpoint. Finish the check through
    // the paginated owner API before showing any cards or claiming no matches.
    const availability = crewAvailability(rules);
    let after: string | null = null;
    const cursors = new Set<string>();
    do {
      signal?.throwIfAborted();
      const page = await fetchAdventureCards(owner, after, undefined, signal);
      for (const card of page.cards) {
        if (
          card.owner.toLowerCase() === owner.toLowerCase() &&
          !crewCardUnavailable(card, rules.timestamp)
        )
          availability.add(card);
      }
      if (availability.result().canFormCrew) break;
      after = page.nextAfter;
      if (after && cursors.has(after))
        throw new Error(
          "Could not finish checking your collection. Please retry."
        );
      if (after) cursors.add(after);
    } while (after);
    return { ...availability.result(), day, timestamp: rules.timestamp };
  }
  const result = crewAvailabilitySchema.parse(response);
  if (result.day !== day)
    throw new Error("Today's crew requirements changed. Please refresh.");
  return result;
}

export function dailyCrewLabels(rules: DailyCrewRequirements) {
  return [
    `${tcgColors[rules.color - 1] ?? "Today's color"} monster`,
    "Diamond-horn monster",
    tcgSpecies[rules.monsterType - 1] ?? "Today's species"
  ];
}

// Generated trait emblems describe requirements without suggesting sample NFTs.
export function dailyCrewImages(rules: DailyCrewRequirements) {
  const color = tcgColors[rules.color - 1]?.toLowerCase();
  const species = tcgSpecies[rules.monsterType - 1]?.toLowerCase();
  return [
    color ? `/images/adventure-traits/color-${color}-v1.webp` : undefined,
    "/images/adventure-traits/horn-diamond-v1.webp",
    species ? `/images/adventure-traits/species-${species}-v1.webp` : undefined
  ];
}

export function crewCardUnavailable(card: AdventureView, timestamp: number) {
  if (card.graded) return "Graded monsters cannot join an adventure.";
  if (
    card.reservedBy ||
    card.pendingGrade ||
    card.pendingAdventure ||
    card.pendingEvolution ||
    card.transferLocked
  )
    return "This monster has a pending action or is locked.";
  if (card.nextAdventureAt > timestamp)
    return "This monster must finish its adventure cooldown before joining.";
  return null;
}
