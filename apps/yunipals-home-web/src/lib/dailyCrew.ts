import { z } from "zod";
import type { DailyCrewRequirements } from "@protopals/yunipals-market-core/serums";

import { tcgColors, tcgSpecies } from "@/lib/boosterCollectionGrid";
import { evolutionRequest, type AdventureCard } from "@/lib/evolution";

const dailyCrewSchema = z.object({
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

export function dailyCrewLabels(rules: DailyCrewRequirements) {
  return [
    `${tcgColors[rules.color - 1] ?? "Today's color"} monster`,
    "Diamond-horn monster",
    tcgSpecies[rules.monsterType - 1] ?? "Today's species"
  ];
}

// Approved collection portraits illustrate traits, not live crew selections.
const speciesPortraits = [
  "yuniair-black",
  "yunidonkey-red",
  "yunibranch-green",
  "yunidragon-blue",
  "yunicursed-red",
  "yunikles-green",
  "yuniturtle-blue",
  "yuniaqua-purple",
  "yunichick-yellow",
  "yunisheep-yellow",
  "yunifairy-purple"
];
const colorPortraits = [
  "yunichick-yellow",
  "yunibranch-green",
  "yunidragon-blue",
  "yunicursed-red",
  "yunifairy-purple",
  "yuniair-black"
];

export function dailyCrewImages(rules: DailyCrewRequirements) {
  return [
    colorPortraits[rules.color - 1],
    "yunikles-green", // This collection reference has a Diamond horn.
    speciesPortraits[rules.monsterType - 1]
  ].map((name) => (name ? `/images/adventure-crew/${name}.webp` : undefined));
}

export function crewCardUnavailable(card: AdventureCard, timestamp: number) {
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
