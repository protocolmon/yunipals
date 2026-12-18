// Offline comparison only. Uses the same validated snapshot as the v3 replay.
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

import { readBaseScores, v3Scores } from "./preview-base-score-v3.js";

export async function previewBaseScoreV31(
  lines: AsyncIterable<string> | Iterable<string>,
  cap?: number
) {
  const rows = await readBaseScores(lines, cap);
  const previous = new Map(v3Scores(rows).map((row) => [row.owner, row]));
  return rows.map((row) => {
    const v3 = previous.get(row.owner)!;
    return { ...row, v3Rank: v3.rank, v3Score: v3.score };
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const rows = await previewBaseScoreV31(
    createInterface({ input: process.stdin, crlfDelay: Infinity }),
    process.argv[2] === undefined ? undefined : Number(process.argv[2])
  );
  console.log(JSON.stringify(rows));
}
