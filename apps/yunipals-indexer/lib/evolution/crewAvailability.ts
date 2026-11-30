import {
  crewSlotMatches,
  isCrewNewborn,
  type DailyCrewRequirements,
  type FusionCandidate
} from "@protopals/yunipals-market-core/serums";

/** Sixteen assignment states suffice: three slot bits and a newborn bit.
 * A snapshot of the states per card prevents one card occupying several slots. */
export function crewAvailability(rules: DailyCrewRequirements) {
  const states = new Set([0]);
  const seen = new Set<string>();
  const slots = [false, false, false];
  let newborn = false;
  return {
    add(card: FusionCandidate) {
      if (seen.has(card.tokenId)) return;
      seen.add(card.tokenId);
      const matches = slots.map((_, slot) =>
        crewSlotMatches(card, slot, rules)
      );
      const fresh = isCrewNewborn(card, rules.day);
      newborn ||= fresh && matches.some(Boolean);
      const previous = [...states];
      matches.forEach((matches, slot) => {
        if (!matches) return;
        slots[slot] = true;
        for (const state of previous)
          if (!(state & (1 << slot)))
            states.add(state | (1 << slot) | (fresh ? 8 : 0));
      });
    },
    result() {
      return {
        canFormCrew: states.has(15),
        missingSlots: slots.flatMap((available, slot) =>
          available ? [] : [slot]
        ),
        needsNewborn: !newborn,
        needsDistinct: !states.has(7) && !states.has(15)
      };
    }
  };
}
