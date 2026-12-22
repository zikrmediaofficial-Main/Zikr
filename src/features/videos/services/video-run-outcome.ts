/**
 * What a stopped item means for the run that stopped it.
 *
 * On 2026-12-21 one twelve-day-old quran row with no bundled recitation was claimed at 09:23Z,
 * refused with "verified human recitation audio is unavailable", and counted as a failure - which
 * ended the whole run with "Background jobs completed with 1 fatal failure(s)" after it had already
 * done its other work. Nothing about the pipeline was wrong: the row asked for a source the
 * repository does not hold, and it will ask the same thing every time it is claimed.
 *
 * A source gap is not a failure of the run. It is a row parked in `needs_source` for a person, and
 * the run records it as a skip. The distinction is here rather than inline so it can be read and
 * tested without the worker's two thousand lines around it, and so that a later change cannot quietly
 * turn the skip back into a failure.
 */

/** Whether a stopped item counts against the run. A source gap does not. */
export function countsAsRunFailure(terminalStatus: string | null | undefined): boolean {
  return terminalStatus !== "needs_source";
}

/**
 * Whether a stopped item's slot gets its one re-arm.
 *
 * A row with no source is never re-armed: re-arming resets its attempt count and re-runs the same
 * deterministic refusal, which is a repeat rather than a retry. It waits for a person.
 */
export function shouldRearmSlot(terminalStatus: string | null | undefined): boolean {
  return terminalStatus !== "retry_wait" && terminalStatus !== "needs_source";
}
