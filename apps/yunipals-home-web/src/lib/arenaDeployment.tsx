import { useMemo } from "react";
import { environment } from "@/environment";
import { arenaRequestAt } from "@/lib/arenaLive";

const deployment = {
  kind: "comic" as const,
  shared: false,
  scope: "comic:v3",
  apiUrl: environment.arenaApiUrl,
  basePath: "/arena",
  entry: "2",
  champion: "6",
  label: "Arena"
};
export function useArenaDeployment() {
  return deployment;
}
export function useArenaRequest() {
  const { apiUrl } = useArenaDeployment();
  return useMemo(
    () =>
      <T,>(path: string, body?: unknown, signal?: AbortSignal) =>
        arenaRequestAt<T>(apiUrl, path, body, signal),
    [apiUrl]
  );
}
