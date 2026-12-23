/**
 * Queue approved video requests that never got a queue row.
 *
 * A queue row is normally written by `queueSocialItems` right after a film is rendered, so an
 * approved request that never went through that path can never be published by anything. This
 * script is the missing path: it calls the same function with the request's own id and video_url,
 * so the row it writes is the row the worker would have written.
 *
 * It never generates, never renders and never publishes. It writes at most one queue row per
 * request, refuses anything the publisher would refuse, and prints the reason for every refusal.
 *
 * Usage:
 *   tsx scripts/jobs/enqueue-approved-video.ts --ids <id>[,<id>...] [--scheduled-at <iso>] [--apply]
 *
 * Without --apply it prints what it would do and writes nothing.
 */
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { installQueueBackend } from "../lib/install-queue-backend";
import { backfillRefusalReason, duplicateQueueRefusal, slotTypeMismatch } from "../../src/features/social/services/video-queue-backfill-policy";
import { queueSocialItems, type GeneratedRequest } from "./template-video-automation";

type Row = GeneratedRequest & { id: string; video_url: string | null; status: string; content: Record<string, unknown> };

function readArgs(argv: string[]) {
  const ids: string[] = [];
  let scheduledAt: string | undefined;
  let apply = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") apply = true;
    else if (arg === "--ids") ids.push(...String(argv[++i] ?? "").split(",").map((v) => v.trim()).filter(Boolean));
    else if (arg === "--scheduled-at") scheduledAt = String(argv[++i] ?? "").trim() || undefined;
    else if (!arg.startsWith("--")) ids.push(arg);
  }
  if (ids.length === 0) throw new Error("Pass --ids with one or more video_generation_requests ids.");
  if (scheduledAt && Number.isNaN(Date.parse(scheduledAt))) throw new Error(`--scheduled-at is not a date: ${scheduledAt}`);
  return { ids: [...new Set(ids)], scheduledAt, apply };
}

async function loadRequest(id: string): Promise<Row | null> {
  const rows = await supabaseServerAdminRequest<Row[]>(
    `/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(id)}&select=*&limit=1`,
  );
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

/**
 * Every queue row that already points at this film.
 *
 * Read by content_id rather than by the automation key, because the automation key is a property of the
 * run that wrote the row and content_id is a property of the film. limit=5 so the refusal can say "and N
 * more" instead of implying there is only ever one.
 */
async function existingQueueRows(contentId: string): Promise<Array<{ id: string; status: string | null }>> {
  const rows = await supabaseServerAdminRequest<Array<{ id: string; status: string | null }>>(
    `/rest/v1/social_publish_queue?content_id=eq.${encodeURIComponent(contentId)}&select=id,status&limit=5`,
  );
  return Array.isArray(rows) ? rows : [];
}

async function main() {
  // The queue is read and written through supabaseServerAdminRequest, which routes on QUEUE_BACKEND.
  // While the gateway is restricted (402 exceed_egress_quota on every REST call) this script has to
  // take the same path the publisher takes, or it can read no request and write no row.
  await installQueueBackend("[enqueue-approved-video]");
  const { ids, scheduledAt, apply } = readArgs(process.argv.slice(2));
  let queued = 0;
  const refused: Array<{ id: string; reason: string }> = [];
  for (const id of ids) {
    const row = await loadRequest(id);
    if (!row) { refused.push({ id, reason: "no such request" }); continue; }
    const reason = backfillRefusalReason(row);
    if (reason) { refused.push({ id, reason }); continue; }
    // Before the slot rule and before anything is written: a film that already has a row must not get a
    // second one. This is checked in dry-run too, because a dry run that says "would queue" about a film
    // that is already published is the report lying.
    const duplicate = duplicateQueueRefusal(await existingQueueRows(row.id));
    if (duplicate) { refused.push({ id, reason: duplicate }); continue; }
    if (scheduledAt) {
      const mismatch = slotTypeMismatch(row.category, scheduledAt);
      if (mismatch) { refused.push({ id, reason: mismatch }); continue; }
    }
    if (!apply) { console.log(`would queue ${id} (${row.category}) for ${scheduledAt ?? "the next safe slot"}`); continue; }
    const outcome = await queueSocialItems(row, row.video_url as string, undefined, scheduledAt ? { scheduledAt } : undefined);
    if (outcome.status === "queued") {
      queued += 1;
      console.log(`queued ${id} (${row.category})`);
      continue;
    }
    // not_required is the worker's own gate refusing the request, and it logs why. Counting it as
    // neither queued nor refused would report a clean run that wrote nothing.
    refused.push({ id, reason: outcome.reason });
    console.log(`declined ${id} (${row.category})`);
  }
  for (const item of refused) console.log(`refused ${item.id}: ${item.reason}`);
  console.log(`${apply ? "queued" : "would queue"} ${apply ? queued : ids.length - refused.length}; refused ${refused.length}`);
}

main().catch((error) => { console.error(String(error instanceof Error ? error.message : error)); process.exitCode = 1; });
