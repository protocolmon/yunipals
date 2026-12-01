export type PortalAssignment = readonly [
  bigint,
  bigint,
  bigint,
  boolean,
  boolean
];

/** Reuse pending/ready draws, including after a cancelled review or reload. */
export async function ensureRandomPortal({
  read,
  now,
  request,
  wait,
  guard,
  onWaiting
}: {
  read: () => Promise<PortalAssignment>;
  now: () => Promise<bigint>;
  request: () => Promise<void>;
  wait: () => Promise<void>;
  guard: () => void;
  onWaiting: () => void;
}) {
  let assignment = await read();
  guard();
  if (assignment[4]) return;
  const timestamp = await now();
  guard();
  if (assignment[0] === 0n || assignment[2] <= timestamp || assignment[3]) {
    await request();
    guard();
  }
  onWaiting();
  for (let attempt = 0; attempt < 30; attempt++) {
    await wait();
    guard();
    assignment = await read();
    guard();
    if (assignment[4]) return;
    if (assignment[3])
      throw new Error(
        "This portal draw is no longer available. Review again to prepare a new draw."
      );
  }
  throw new Error(
    "Your random portal is still being prepared. Your spell is unchanged; review again shortly to continue with the same draw."
  );
}
