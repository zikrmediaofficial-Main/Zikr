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
export function rebuildPatch(row: RebuildableRow, now: Date): Record<string, unknown> {
  const content = { ...(row.content ?? {}) };
  delete content.render;
  delete content.mediaStorage;
  return {
    status: "pending",
    video_url: null,
    thumbnail_url: null,
    error_message: null,
    content,
    updated_at: now.toISOString(),
  };
}

export type RebuildArgs = { ids: string[]; apply: boolean; confirmation: string };

export function parseRebuildArgs(argv: string[], projectRef: string): RebuildArgs {
  const ids: string[] = [];
  let apply = false;
  let confirmation = "";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") apply = true;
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
  return { ids: unique, apply, confirmation };
}
