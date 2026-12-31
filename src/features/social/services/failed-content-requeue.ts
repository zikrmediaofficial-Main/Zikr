/**
 * Put a refused site-publication row back in the queue, deliberately and one row at a time.
 *
 * Why this exists: the internal site publisher claims only `content_publish_queue` rows that are
 * `queued`, and a refusal writes the row `failed` with its reason and never looks at it again. So when
 * the rule that refused a film is fixed, the film does not come back on its own - nothing re-queues a
 * failed row, and nothing says so. On 31 December the publish stall guard counted 11 failed rows, four
 * of them films whose slot had come and gone, and the gate that refused them had already been replaced
 * by one that accepts a placement's approval.
 *
 * So this is the missing half of that repair: it takes queue row ids, judges each row with the gate as
 * it stands TODAY rather than trusting the sentence the old gate wrote on it, probes the film's master,
 * and only then puts the row back to `queued`.
 *
 * The decisions live here so they are tested without a database or a network. The job reads, prints and
 * writes; it does not decide.
 */
import type { MasterProbe } from "../../videos/services/dead-master-rebuild-policy";

/** The columns of content_publish_queue this job reads. */
export type FailedContentRow = {
  id: string;
  content_table?: string | null;
  content_id?: string | null;
  status?: string | null;
  scheduled_at?: string | null;
  updated_at?: string | null;
  error_message?: string | null;
};

/**
 * The tables this job will requeue. `videos` only, on purpose: the four stranded films are films, and
 * a tool that can put any refused row back into any publisher is a tool that can undo a refusal nobody
 * has explained. Widening it is an edit with a reason, not a flag.
 */
export const REQUEUE_TABLES = ["videos"] as const;

/**
 * Whether this row may be requeued at all, before the gate is consulted.
 *
 * Only a refused row. A row that is already queued needs nothing, a published row is not a refusal, and
 * a processing row belongs to a run that is still holding it - requeueing any of them would fight the
 * publisher rather than repair it.
 */
export function requeueRefusal(row: FailedContentRow | null, tables: readonly string[] = REQUEUE_TABLES): string | null {
  if (!row) return "no such content_publish_queue row";
  if (row.status !== "failed") return `status is ${row.status ?? "null"}; only a refused row is requeued`;
  if (!row.content_table || !tables.includes(row.content_table)) {
    return `table ${row.content_table ?? "(none)"} is not one this tool requeues (${tables.join(", ")})`;
  }
  if (!row.content_id) return "the row names no content to publish";
  return null;
}

/**
 * Whether today's gate or the film's own master stops the requeue.
 *
 * Two separate reasons, kept separate in the sentence because they need different people:
 * - the gate refuses it: the film is not approvable as it stands, and queuing it would only write the
 *   same refusal again under a newer fingerprint;
 * - the master does not resolve: the film cannot be watched, so it needs its film back before anything
 *   else is decided about it. `unknown` counts as not resolvable here - a timeout is not proof that a
 *   master is there, and a requeue is cheap to redo and expensive to explain.
 */
export function requeueBlockedByVerdict(input: {
  failures: string[];
  masterUrl: string | null;
  masterProbe: MasterProbe | null;
}): string | null {
  if (input.failures.length > 0) return "today's gate refuses this film: " + input.failures.join("; ");
  if (!input.masterUrl) return "the film names no master to probe";
  if (input.masterProbe !== "live") {
    return `the master does not resolve (probe ${input.masterProbe ?? "none"}); requeueing it would fail the same way`;
  }
  return null;
}

/**
 * The write. Status back to queued, due now, and the old refusal cleared: a row carrying a reason it
 * no longer has is the same defect as a verdict from a gate that no longer exists.
 */
export function requeuePatch(now: Date): { status: "queued"; scheduled_at: string; error_message: null } {
  return { status: "queued", scheduled_at: now.toISOString(), error_message: null };
}

/**
 * The arguments this job accepts, checked before anything reads the database.
 *
 * The confirmation is the count of ids actually given, so a list that was edited on the way into the
 * dispatch box cannot be applied under a confirmation that described a different list.
 */
/**
 * Closing a stale row, and what makes a row stale.
 *
 * A failed row for a film that is already published is a queue that lies about work to do: the film is
 * live, the row says a publish failed, and every reader of the queue counts it as outstanding. It is
 * closed with a note rather than deleted - the record of the refusal is evidence, and deleting it would
 * leave the next person unable to see that it ever happened.
 */
export function closeRefusal(row: FailedContentRow | null, tables: readonly string[] = REQUEUE_TABLES): string | null {
  if (!row) return "no such content_publish_queue row";
  if (row.status !== "failed") return `status is ${row.status ?? "null"}; only a refused row is closed`;
  if (!row.content_table || !tables.includes(row.content_table)) {
    return `table ${row.content_table ?? "(none)"} is not one this tool closes (${tables.join(", ")})`;
  }
  return null;
}

/** The write: cancelled, with the reason a reader needs. Never a delete. */
export function closePatch(note: string, now: Date): { status: "cancelled"; error_message: string } {
  const trimmed = note.trim();
  if (!trimmed) throw new Error("Closing a row needs a note saying why.");
  return { status: "cancelled", error_message: trimmed };
}

export type CloseArgs = { ids: string[]; apply: boolean; confirmation: string; note: string };

export function parseCloseArgs(argv: string[], projectRef: string): CloseArgs {
  const ids: string[] = [];
  let apply = false;
  let confirmation = "";
  let note = "";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") apply = true;
    else if (arg === "--ids") ids.push(...String(argv[++i] ?? "").split(",").map((value) => value.trim()).filter(Boolean));
    else if (arg === "--confirmation") confirmation = String(argv[++i] ?? "").trim();
    else if (arg === "--note") note = String(argv[++i] ?? "").trim();
    else if (!arg.startsWith("--")) ids.push(arg);
  }
  const unique = [...new Set(ids)];
  if (unique.length === 0) throw new Error("Pass --ids with one or more content_publish_queue row ids.");
  for (const id of unique) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new Error(`Not a content_publish_queue row id: ${id}`);
    }
  }
  if (!note.trim()) throw new Error("Pass --note saying why these rows are being closed.");
  if (apply) {
    const expected = `CLOSE_STALE_CONTENT ${unique.length} ${projectRef}`;
    if (confirmation !== expected) {
      throw new Error(`Refusing to write without the exact confirmation. Type: ${expected}`);
    }
  }
  return { ids: unique, apply, confirmation, note: note.trim() };
}

export type RequeueArgs = { ids: string[]; apply: boolean; confirmation: string };

export function parseRequeueArgs(argv: string[], projectRef: string): RequeueArgs {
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
  if (unique.length === 0) throw new Error("Pass --ids with one or more content_publish_queue row ids.");
  for (const id of unique) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new Error(`Not a content_publish_queue row id: ${id}`);
    }
  }
  if (apply) {
    const expected = `REQUEUE_CONTENT ${unique.length} ${projectRef}`;
    if (confirmation !== expected) {
      throw new Error(`Refusing to write without the exact confirmation. Type: ${expected}`);
    }
  }
  return { ids: unique, apply, confirmation };
}
