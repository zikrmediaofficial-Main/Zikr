/**
 * The sentence a failed run owes whoever opens it.
 *
 * A verdict thrown from main() used to reach the runner through console.error alone. That is
 * the log, and the log is the one place nobody opens: on 2026-12-18 eight runs died at a
 * verdict and every one of their annotations said nothing but "Process completed with exit
 * code 1", so naming the cause took a code read. The sentence was there the whole time.
 *
 * GitHub turns a `::error::` line into an annotation, and that command is one line by
 * contract, so the message is escaped rather than pasted: %25, %0D and %0A are the documented
 * escapes. The full stack still goes to the log through console.error.
 */
const ANNOTATION_LIMIT = 6000;

export function formatRunFailureAnnotation(error: unknown): string {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const escaped = raw.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
  return `::error::[background-jobs] Run failed: ${escaped}`.slice(0, ANNOTATION_LIMIT);
}

export type FailedVideoItem = {
  id: string;
  reason?: string;
  /**
   * True when the gate refused this film for something a re-render cannot change - a length outside
   * the envelope is the case. It is still a failure on the row, but it is not the run's verdict: the
   * gate did its job, and a red run for a correct refusal is an alarm nobody can act on.
   */
  permanent?: boolean;
};

/**
 * The items a fatal verdict names, not just how many there were.
 *
 * "Background jobs completed with 2 fatal failure(s)" is true and useless: on 2026-12-18 it took
 * a log read and a wrong theory about four seeding candidates to learn that the two were a story
 * row with no source and a Friday film over the size cap. Both were already explained elsewhere.
 * A verdict that names them ends the investigation at the run page.
 */
export function describeFatalFailures(items: FailedVideoItem[], total: number, limit = 8): string {
  const ids: string[] = [];
  for (const item of items ?? []) {
    const id = typeof item?.id === "string" ? item.id.trim() : "";
    if (id && !ids.includes(id)) ids.push(id);
  }
  const shown = ids.slice(0, Math.max(1, Math.floor(limit)));
  if (shown.length === 0) return "";
  const remaining = Math.max(0, Math.floor(total) - shown.length);
  return shown.join(", ") + (remaining > 0 ? ` (+${remaining} more)` : "");
}

export function formatFatalFailureVerdict(total: number, items: FailedVideoItem[], limit = 8): string {
  const count = Math.max(0, Math.floor(total));
  const named = describeFatalFailures(items, count, limit);
  return named
    ? `Background jobs completed with ${count} fatal failure(s): ${named}; per-item video failures remain recorded in the run audit.`
    : `Background jobs completed with ${count} fatal failure(s); per-item video failures remain recorded in the run audit.`;
}
