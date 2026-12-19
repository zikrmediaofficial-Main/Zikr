/**
 * Which kids episode comes next.
 *
 * The seeder used to compute the number from a plan: days since launch times slots per day. That
 * makes an episode number a function of a capacity setting, so changing the setting renumbers a
 * series a reader is following - episode twelve becomes episode seven, and two different stories
 * can claim the same number. The record is the only thing that knows what has been published, so
 * the next number comes from it, the same way the Layl programme already does it.
 */
export function nextKidsEpisodeSequence(highestInRecord: number | null | undefined, plannedSeed: number): number {
  const highest = Number(highestInRecord);
  if (Number.isInteger(highest) && highest > 0) return highest + 1;
  // Nothing published yet: the plan is the only seed there is.
  const seed = Math.max(1, Math.trunc(Number(plannedSeed) || 1));
  return seed;
}

/** The highest kids episode number any row carries, ignoring rows that carry none. */
export function highestKidsEpisodeSequence(rows: readonly unknown[]): number | null {
  let highest: number | null = null;
  for (const row of rows ?? []) {
    const content = (row as { content?: unknown } | null)?.content;
    if (!content || typeof content !== "object" || Array.isArray(content)) continue;
    const sequence = Number((content as Record<string, unknown>).factorySequence);
    if (!Number.isInteger(sequence) || sequence <= 0) continue;
    if (highest === null || sequence > highest) highest = sequence;
  }
  return highest;
}
