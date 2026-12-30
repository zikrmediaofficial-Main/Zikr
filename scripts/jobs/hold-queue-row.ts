/**
 * Hold a queued social publish row: stop it publishing, without deleting it.
 *
 * There was no way to do this. The queue has no `cancelled` status, no job or workflow sets a row to
 * `retired`, the admin API can only delete a row that is already `failed`, and the admin screen has
 * no control for it. So the only way to stop a queued duplicate was one UPDATE with the service key
 * in someone's hand, which is the shape of thing that goes wrong quietly at six in the morning.
 *
 * The case that produced this: row bc1732c1, «سورة الإخلاص — الآيات ١-٤», queued for 06:30 on
 * 2026-12-31 with film hash 3d3601bf..., where the same hash had already been published on
 * 23 December as NAAt4mB6wbs under the same title. Two requests a minute apart, two queue rows, one
 * film. The duplicate guard runs at request creation and the publisher never reads the hash, so
 * nothing stood between that row and the channel.
 *
 * WHAT IT DOES: sets one queued row to `retired` with an error_message that says what it is, which
 * film hash it carries and which row published the same film first. `retired` is the closest true
 * status - withdrawn, not published, not failed - and it is the one status the publisher never
 * selects (the claim reads status=eq.queued). It is not a delete: the evidence of the duplicate is
 * what the next person needs.
 *
 * WHAT IT REFUSES: any row that is not still `queued`, and any row whose updated_at no longer
 * matches the one the dry run read. A hold that lands on a row somebody else has already changed is
 * worse than no hold, so the write is filtered on both, and a zero-row response is reported as a
 * refusal rather than as success.
 *
 * The decisions live in src/features/social/services/social-queue-hold-policy.ts so they are tested
 * without a database. This file only reads, prints and writes.
 *
 * Usage:
 *   tsx scripts/jobs/hold-queue-row.ts --ids <uuid>[,<uuid>...] [--reason "text"]
 *   tsx scripts/jobs/hold-queue-row.ts --ids <uuid> --apply --confirmation "HOLD_SOCIAL_QUEUE 1 ntflviervzcsrxndbpuk"
 *
 * Without --apply it prints, per id, the current status, the content id, the film hash if it can
 * reach it, and whether that hash is already published - which is the decision this dry run exists to
 * support, not only the write.
 */
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { installQueueBackend } from "../lib/install-queue-backend";
import {
  LIVE_STATUSES,
  holdMessage,
  holdRefusal,
  parseHoldArgs,
} from "../../src/features/social/services/social-queue-hold-policy";

const PROJECT_REF = "ntflviervzcsrxndbpuk";

type QueueRow = {
  id: string;
  status: string | null;
  content_type: string | null;
  content_id: string | null;
  title: string | null;
  video_url: string | null;
  target_platforms: string[] | null;
  metadata: Record<string, unknown> | null;
  scheduled_at: string | null;
  updated_at: string | null;
  error_message: string | null;
};

type RequestRow = { id: string; title: string | null; status: string | null; film_hash: string | null };

type TwinRow = { id: string; status: string | null; published_at: string | null; target_platforms: string[] | null; content_id: string | null };

async function loadQueueRow(id: string): Promise<QueueRow | null> {
  const rows = await supabaseServerAdminRequest<QueueRow[]>(
    `/rest/v1/social_publish_queue?id=eq.${encodeURIComponent(id)}` +
      "&select=id,status,content_type,content_id,title,video_url,target_platforms,metadata,scheduled_at,updated_at,error_message&limit=1",
  );
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

/** The request this row was queued from. Its film_hash is the identity the publisher never reads. */
async function loadRequest(contentId: string | null): Promise<RequestRow | null> {
  if (!contentId) return null;
  const rows = await supabaseServerAdminRequest<RequestRow[]>(
    `/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(contentId)}&select=id,title,status,film_hash&limit=1`,
  );
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

/**
 * Queue rows that carry the same film and are already live.
 *
 * Two hops, because the queue row does not store the hash: the request ids that share this film_hash,
 * then the queue rows pointing at them. A row with no hash (every request created before the column
 * existed) answers an empty list rather than a guess - the dry run says so in words.
 */
async function liveTwins(filmHash: string, ownRequestId: string | null): Promise<Array<TwinRow & { title: string | null }>> {
  const requests = await supabaseServerAdminRequest<RequestRow[]>(
    `/rest/v1/video_generation_requests?film_hash=eq.${encodeURIComponent(filmHash)}&select=id,title,status,film_hash&limit=25`,
  );
  const others = (requests ?? []).filter((row) => row.id !== ownRequestId);
  if (others.length === 0) return [];
  const ids = others.map((row) => row.id);
  const rows = await supabaseServerAdminRequest<TwinRow[]>(
    "/rest/v1/social_publish_queue?content_id=in.(" + ids.map((id) => encodeURIComponent(id)).join(",") + ")" +
      "&status=in.(" + LIVE_STATUSES.join(",") + ")&select=id,status,published_at,target_platforms,content_id&limit=25",
  );
  const byRequest = new Map(others.map((row) => [row.id, row.title]));
  return (rows ?? []).map((row) => ({ ...row, title: row.content_id ? byRequest.get(row.content_id) ?? null : null }));
}

function describePlatforms(platforms: string[] | null | undefined): string {
  return (platforms ?? []).join(", ") || "no platform recorded";
}

async function main() {
  const { ids, apply, reason, confirmation } = parseHoldArgs(process.argv.slice(2), PROJECT_REF);
  await installQueueBackend("[hold-queue-row]");
  if (apply) console.log(`mode=apply ids=${ids.length} confirmation=${confirmation}`);

  let held = 0;
  const refused: Array<{ id: string; reason: string }> = [];

  for (const id of ids) {
    const row = await loadQueueRow(id);
    if (!row) {
      refused.push({ id, reason: "no such queue row" });
      continue;
    }
    const request = await loadRequest(row.content_id);
    const filmHash = request?.film_hash ?? null;
    const twins = filmHash ? await liveTwins(filmHash, request?.id ?? row.content_id) : [];

    // What the dry run is for: the row, its film, and whether that film is already out.
    console.log(
      `${id}: status=${row.status ?? "null"} content_type=${row.content_type ?? "null"} content_id=${row.content_id ?? "null"}` +
        ` scheduled_at=${row.scheduled_at ?? "null"} title=«${row.title ?? ""}»`,
    );
    console.log(
      `  film hash: ${filmHash ?? "NOT REACHABLE (no request row, or the request predates the column)"}` +
        ` | platforms: ${describePlatforms(row.target_platforms)}`,
    );
    console.log(
      twins.length
        ? `  already live: ${twins.map((twin) => `${twin.id} (${twin.status}, ${twin.published_at ?? "no publish time"}, ${describePlatforms(twin.target_platforms)})`).join("; ")}`
        : "  already live: none found for this film hash",
    );

    // Anything else - processing, published, retired, failed - is not this script's to touch. A hold
    // that overwrites a row another worker is mid-publish on is the race this check exists for.
    const refusal = holdRefusal(row);
    if (refusal) {
      refused.push({ id, reason: refusal });
      console.log(`  refused: ${refusal}`);
      continue;
    }

    const message = holdMessage({ filmHash, twins, reason });
    if (!apply) {
      console.log(`  would retire with: ${message}`);
      continue;
    }

    const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
      "/rest/v1/social_publish_queue?id=eq." + encodeURIComponent(id) +
        "&status=eq.queued&updated_at=eq." + encodeURIComponent(row.updated_at as string),
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ status: "retired", updated_at: new Date().toISOString(), error_message: message }),
      },
    );
    if (!updated?.[0]?.id) {
      // The filter matched nothing: the row changed between the read and the write. Reported as a
      // refusal, never as a hold, because a hold that did not land is the one outcome that must not
      // read as success.
      refused.push({ id, reason: "the row changed before the write; nothing was held" });
      console.log("  refused: the row changed before the write; nothing was held");
      continue;
    }
    held += 1;
    console.log(`  retired: ${message}`);
  }

  for (const item of refused) console.log(`refused ${item.id}: ${item.reason}`);
  console.log(`${apply ? "held" : "would hold"} ${apply ? held : ids.length - refused.length}; refused ${refused.length}`);
  // A dry run is a report, not a failure. An apply that held nothing is.
  if (apply && held === 0) process.exitCode = 1;
}

main().catch((error) => { console.error(String(error instanceof Error ? error.message : error)); process.exitCode = 1; });
