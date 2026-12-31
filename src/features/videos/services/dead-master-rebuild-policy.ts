/**
 * Deciding whether a completed request's master is dead enough to rebuild.
 *
 * The problem this serves: 45 completed requests point at a master that no longer resolves. Nothing in
 * the pipeline will ever rebuild them, because the worker claims `status=in.(pending,retry_wait)` only
 * (template-video-automation.ts:9346) and the seeder treats a completed row as a live film
 * (film-seed-guard.ts:41 - isLiveFilmStatus is !isRetryableStatus). A completed row with a dead master
 * is invisible to every repair path: the seeder skips it, the worker never claims it, and the queue
 * only finds out when it draws the row, which is how the 08:00 slot went empty on 31 December.
 *
 * So the rebuild is an explicit flip: completed -> pending with the dead master cleared, after which
 * the worker claims the row and rebuilds it from the row's own source. The film hash does not change,
 * so the seeder still sees a live film - which is correct, because the film will exist again.
 *
 * THE GUARD THAT MAKES THIS SAFE TO RUN TWICE: it probes the current URL first and refuses to touch a
 * row whose master still resolves. That is also what keeps it away from the 32 rows restored from the
 * release archive - their URLs now answer, so they are refused as live rather than rebuilt over.
 *
 * And it refuses when it cannot prove the master is dead. A timeout or a 5xx is not evidence of
 * absence, and rebuilding on that evidence would throw away a working master for a bad minute of
 * network.
 */

/** How a probe of the current master came out. */
export type MasterProbe = "live" | "dead" | "unknown";

export type RebuildableRow = {
  id: string;
  status: string | null;
  video_url: string | null;
  category: string | null;
  content: Record<string, unknown> | null;
};

/**
 * Whether this row may be flipped back to pending, or the reason it may not.
 *
 * Every refusal names the fact it read, because the caller prints them and a person has to be able to
 * tell "already live" from "could not tell".
 */
export function rebuildRefusal(row: RebuildableRow, probe: MasterProbe): string | null {
  if (row.status !== "completed") return `status is ${row.status ?? "null"}, not completed`;
  if (!row.video_url || !row.video_url.trim()) return "no video_url to prove dead";
  if (probe === "live") return "the master still resolves; nothing to rebuild";
  if (probe === "unknown") return "could not prove the master is dead (timeout or server error); not rebuilt";
  return null;
}

/**
 * The document the rebuild writes.
 *
 * `render` and `mediaStorage` describe the film that no longer exists - its card text, its composition,
 * its bytes and their hash - so they are removed rather than left to describe a master nobody can
 * fetch. Everything else stays: the source, the words, the verses and the hashes are what the rebuild
 * renders from, and clearing them would turn a rebuild into a re-authoring.
 */
export function rebuildPatch(row: RebuildableRow, now: Date, marker: RebuildMarker): Record<string, unknown> {
  const content = { ...(row.content ?? {}) };
  delete content.render;
  delete content.mediaStorage;
  // The evidence the claim guard reads. Written here and nowhere else, and only after a probe proved death.
  content.rebuildPending = marker;
  return {
    status: "pending",
    video_url: null,
    thumbnail_url: null,
    error_message: null,
    content,
    updated_at: now.toISOString(),
  };
}

/**
 * The evidence a rebuild leaves behind, so the claim guard can tell a film that is published and
 * WATCHABLE from one that is published with a master that is gone.
 *
 * The guard that stops a published film being re-rendered is right: a row whose film a reader is already
 * watching must not be rendered again. But 45 completed rows are published on the site with a master that
 * returns 404, and for those the guard is the only thing standing between a dead page and a rebuild. So the
 * rebuild writes this marker after it has PROVED the master dead, and the guard honours it for exactly
 * that shape and nothing else.
 *
 * It carries the probe, not a boolean: which URL was probed, how it answered, and when. A marker without
 * evidence is not evidence, and a boolean would let any writer assert death without looking.
 */
export type RebuildMarker = {
  probedUrl: string;
  /** "http" for a status code, "dns" for a hostname that no longer resolves. */
  probeOutcome: "http" | "dns";
  /** The HTTP status, or null for the dns outcome. */
  probeStatus: number | null;
  probedAt: string;
};

export function buildRebuildMarker(input: {
  url: string;
  outcome: "http" | "dns";
  status: number | null;
  now: Date;
}): RebuildMarker {
  return { probedUrl: input.url, probeOutcome: input.outcome, probeStatus: input.status, probedAt: input.now.toISOString() };
}

function markerRecord(content: unknown): Record<string, unknown> | null {
  if (!content || typeof content !== "object" || Array.isArray(content)) return null;
  const marker = (content as Record<string, unknown>).rebuildPending;
  return marker && typeof marker === "object" && !Array.isArray(marker) ? (marker as Record<string, unknown>) : null;
}

/**
 * Whether this row is a published film waiting on a rebuild, or something else entirely.
 *
 * Two conditions beyond the marker itself, and both are structural rather than a promise:
 * - the row must be waiting on a claim (pending or retry_wait), so a completed row is never affected;
 * - the row must have no master, because a row that points at a file is not waiting on a rebuild. That
 *   bound is what makes "cleared when the rebuild completes" true without a write in the completion path:
 *   the moment the worker writes a new video_url, this returns false, marker or no marker.
 */
export function hasDeadProbeRebuildMarker(row: {
  status?: string | null;
  video_url?: string | null;
  content?: unknown;
}): boolean {
  if (row.status !== "pending" && row.status !== "retry_wait") return false;
  if (typeof row.video_url === "string" && row.video_url.trim()) return false;
  const marker = markerRecord(row.content);
  if (!marker) return false;
  if (typeof marker.probedUrl !== "string" || !marker.probedUrl.trim()) return false;
  if (typeof marker.probedAt !== "string" || !Number.isFinite(Date.parse(marker.probedAt))) return false;
  if (marker.probeOutcome === "http") return marker.probeStatus === 404 || marker.probeStatus === 410;
  if (marker.probeOutcome === "dns") return marker.probeStatus === null;
  return false;
}

/** The marker is rewritten on every flip and removed when the tool sees the master come back. */
export function clearRebuildMarker(content: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const next = { ...(content ?? {}) };
  delete next.rebuildPending;
  return next;
}

export type RebuildArgs = { ids: string[]; apply: boolean; confirmation: string; stampUrl: string | null };

export function parseRebuildArgs(argv: string[], projectRef: string): RebuildArgs {
  const ids: string[] = [];
  let apply = false;
  let confirmation = "";
  let stampUrl: string | null = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") apply = true;
    else if (arg === "--stamp-marker") stampUrl = String(argv[++i] ?? "").trim() || null;
    else if (arg === "--ids") ids.push(...String(argv[++i] ?? "").split(",").map((value) => value.trim()).filter(Boolean));
    else if (arg === "--confirmation") confirmation = String(argv[++i] ?? "").trim();
    else if (!arg.startsWith("--")) ids.push(arg);
  }
  const unique = [...new Set(ids)];
  if (unique.length === 0) throw new Error("Pass --ids with one or more video_generation_requests ids.");
  for (const id of unique) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new Error(`Not a request id: ${id}`);
    }
  }
  if (apply) {
    const expected = `REBUILD_DEAD_MASTERS ${unique.length} ${projectRef}`;
    if (confirmation !== expected) {
      throw new Error(`Refusing to write without the exact confirmation. Type: ${expected}`);
    }
  }
  if (stampUrl !== null && !/^https?:\/\//i.test(stampUrl)) {
    throw new Error("--stamp-marker takes the URL that was probed, not a path: " + JSON.stringify(stampUrl));
  }
  return { ids: unique, apply, confirmation, stampUrl };
}

/**
 * Whether the marker may be stamped onto a row a previous run already flipped.
 *
 * This exists because the rebuild and the marker did not land in the same commit: b6cbb6dd was flipped to
 * pending on 2026-12-31 before the marker existed, so it sits pending with no master and no evidence, and
 * the claim guard correctly refuses it. Stamping is not a second way to rebuild - it writes no status and
 * no master. It only records the probe that a row already flipped is entitled to carry, and only for a row
 * that is already waiting on a claim with no master of its own.
 */
export function stampRefusal(row: RebuildableRow, probe: MasterProbe): string | null {
  if (row.status !== "pending" && row.status !== "retry_wait") {
    return `status is ${row.status ?? "null"}; only a row already waiting on a claim can be stamped`;
  }
  if (typeof row.video_url === "string" && row.video_url.trim()) {
    return "the row still names a master; stamping is for a row a previous run already cleared";
  }
  if (probe === "live") return "the probed master still resolves; there is nothing dead to record";
  if (probe === "unknown") return "could not prove the master is dead (timeout or server error); nothing stamped";
  return null;
}
