/**
 * The record a revalidation leaves when it refuses a film that is already public.
 *
 * The 19 December audit could not find three revalidation failures anywhere: they existed only as
 * console.warn lines in a workflow log, while the publish-time `automatedVideoQa` on the same films
 * said passed. Two QA systems disagreed and only the one that said passed was recorded, which makes
 * the disagreement invisible exactly when it matters.
 *
 * So a verdict is written back to the film's own row. This module holds the two pure pieces - reading
 * the structured report out of the failure message, and appending to the film's history - so the shape
 * of the record is asserted by a test rather than by whatever the next edit happens to produce.
 */

export type P08RevalidationEntry = {
  at: string;
  verdict: "kept-published";
  /** The rule that refused the file, when the report names one. */
  rule: string | null;
  /** What was measured, when the report carries facts. */
  facts: unknown;
  /** The message as the check produced it, trimmed. Always present: a record with no reason is not a record. */
  reason: string;
  /** Where the revalidation ran, so a reader knows which pass refused it. */
  stage: string | null;
};

const REPORT_MARKER = "p08-report:";

/**
 * Read the structured report the checks append to their own message.
 *
 * The marker is what the emitter writes, and the JSON after it is the whole report. Anything else -
 * a plain message, a truncated body, a report that is not JSON - yields null rather than a guess, and
 * the entry then carries the message alone.
 */
export function parseP08Report(message: string): { stage: string | null; reasons: string[]; facts: unknown } | null {
  if (typeof message !== "string") return null;
  const at = message.indexOf(REPORT_MARKER);
  if (at < 0) return null;
  const json = message.slice(at + REPORT_MARKER.length).trim();
  try {
    const parsed = JSON.parse(json) as { stage?: unknown; reasons?: unknown; facts?: unknown };
    const reasons = Array.isArray(parsed.reasons) ? parsed.reasons.filter((r): r is string => typeof r === "string") : [];
    return {
      stage: typeof parsed.stage === "string" ? parsed.stage : null,
      reasons,
      facts: parsed.facts ?? null,
    };
  } catch {
    return null;
  }
}

/** Build the entry a refused published film gets. */
export function revalidationEntry(message: string, at: string): P08RevalidationEntry {
  const report = parseP08Report(message);
  return {
    at,
    verdict: "kept-published",
    rule: report?.reasons[0] ?? null,
    facts: report?.facts ?? null,
    reason: message.slice(0, 2000),
    stage: report?.stage ?? null,
  };
}

/**
 * Append to a film's history, newest last, bounded.
 *
 * A repeated verdict with the same rule and the same reason is not appended again: the revalidation
 * runs on every queue pass, so without this the history of one bad film becomes a hundred identical
 * lines and the reader cannot see when it started. A different rule or a different message is a
 * different verdict and is kept.
 */
export function appendRevalidationEntry(
  existing: unknown,
  entry: P08RevalidationEntry,
  limit = 10,
): P08RevalidationEntry[] {
  const history = Array.isArray(existing)
    ? existing.filter((e): e is P08RevalidationEntry => !!e && typeof e === "object" && typeof (e as P08RevalidationEntry).at === "string")
    : [];
  const last = history[history.length - 1];
  if (last && last.verdict === entry.verdict && last.rule === entry.rule && last.reason === entry.reason) {
    return history;
  }
  return [...history, entry].slice(-limit);
}
