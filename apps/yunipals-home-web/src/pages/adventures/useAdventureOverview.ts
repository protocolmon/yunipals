import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import {
  sponsoredFusionLimit,
  sponsoredSerumLimit
} from "@protopals/yunipals-market-core/serums";

import { environment } from "@/environment";
import { dailyCrewSchema } from "@/lib/dailyCrew";
import { evolutionRequest } from "@/lib/evolution";

const overviewSchema = z.object({
  adventurePaused: z.boolean(),
  evolutionPaused: z.boolean(),
  serumRemaining: z.number().int().min(0).max(sponsoredSerumLimit),
  fusionRemaining: z.number().int().min(0).max(sponsoredFusionLimit),
  crew: dailyCrewSchema
});

export function useAdventureOverview() {
  return useQuery({
    queryKey: ["evolution", "overview"],
    queryFn: async ({ signal }) =>
      overviewSchema.parse(await evolutionRequest("/overview", signal)),
    enabled: environment.evolutionEnabled,
    staleTime: 10000,
    refetchInterval: 15000,
    retry: 1
  });
}
