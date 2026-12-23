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
 *   tsx scripts/jobs/enqueue-approved-video.ts --missing [--limit N] [--apply]
 *
 * --missing is discovery: it finds completed requests that carry a video file and have no queue row
 * pointing at them, and feeds them through the same path --ids takes. It exists because a run that
 * wakes and claims nothing leaves the film rendered just before it queued nowhere - one film in seven
 * days needed a person with SQL access to notice it on 2026-12-23, and the next one would need the
 * same. The decision lives in video-queue-backfill-sweep.ts so it can be tested against an artefact
 * rather than against a live queue.
 *
 * Without --apply it prints what it would do and writes nothing.
 */
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { installQueueBackend } from "../lib/install-queue-backend";
import { backfillRefusalReason, duplicateQueueRefusal, slotTypeMismatch } from "../../src/features/social/services/video-queue-backfill-policy";
import { mergeSweepMarker, sweepMissingQueueRows, type SweepCandidate } from "../../src/features/social/services/video-queue-backfill-sweep";
import { queueSocialItems, type GeneratedRequest } from "./template-video-automation";

type Row = GeneratedRequest & { id: string; video_url: string | null; status: string; content: Record<string, unknown> };

function readArgs(argv: string[]) {
  const ids: string[] = [];
  let scheduledAt: string | undefined;
  let apply = false;
  let missing = false;
  let limit = 25;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") apply = true;
    else if (arg === "--missing") missing = true;
    else if (arg === "--limit") limit = Math.max(1, Math.min(200, Number(argv[++i] ?? 25) || 25));
    else if (arg === "--ids") ids.push(...String(argv[++i] ?? "").split(",").map((v) => v.trim()).filter(Boolean));
    else if (arg === "--scheduled-at") scheduledAt = String(argv[++i] ?? "").trim() || undefined;
    else if (!arg.startsWith("--")) ids.push(arg);
  }
  if (ids.length === 0 && !missing) throw new Error("Pass --ids with one or more video_generation_requests ids, or --missing to discover them.");
  if (scheduledAt && Number.isNaN(Date.parse(scheduledAt))) throw new Error(`--scheduled-at is not a date: ${scheduledAt}`);
  return { ids: [...new Set(ids)], scheduledAt, apply, missing, limit };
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

/**
 * Completed requests that carry a file. The queue check is not in this query: PostgREST cannot ask
 * "and no row exists in another table", so existence is asked per candidate by content_id, which is
 * also the key the duplicate refusal uses.
 */
async function findCandidates(limit: number): Promise<SweepCandidate[]> {
  const rows = await supabaseServerAdminRequest<Array<{ id: string; category: string | null }>>(
    "/rest/v1/video_generation_requests?status=eq.completed&video_url=not.is.null" +
      `&select=id,category&order=updated_at.desc&limit=${limit}`,
  );
  return Array.isArray(rows) ? rows.map((row) => ({ id: String(row.id), category: row.category ?? null })) : [];
}

/**
 * Mark the row the sweep just wrote. A queue row nobody can tell apart from one the factory claimed
 * is a row nobody can audit later, which is the same blindness that let the missing film go unseen.
 *
 * Read-merge-write because PostgREST replaces a jsonb column on PATCH: sending only the marker would
 * drop platformResults, reciter and the rest. Failure here is reported and does not undo the row -
 * the row is the thing that publishes, the marker is how a person finds it afterwards.
 */
async function stampSweepMarker(contentId: string): Promise<string> {
  const rows = await supabaseServerAdminRequest<Array<{ id: string; metadata: Record<string, unknown> | null }>>(
    `/rest/v1/social_publish_queue?content_id=eq.${encodeURIComponent(contentId)}&select=id,metadata&order=created_at.desc&limit=1`,
  );
  const row = Array.isArray(rows) ? rows[0] : undefined;
  if (!row) return "no row to mark";
  await supabaseServerAdminRequest(`/rest/v1/social_publish_queue?id=eq.${encodeURIComponent(row.id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ metadata: mergeSweepMarker(row.metadata, contentId, new Date().toISOString()) }),
  });
  return `marked row ${row.id}`;
}

async function main() {
  // The queue is read and written through supabaseServerAdminRequest, which routes on QUEUE_BACKEND.
  // While the gateway is restricted (402 exceed_egress_quota on every REST call) this script has to
  // take the same path the publisher takes, or it can read no request and write no row.
  await installQueueBackend("[enqueue-approved-video]");
  const { ids, scheduledAt, apply, missing, limit } = readArgs(process.argv.slice(2));

  if (missing) {
    // Discovery, then the same path --ids takes: same refusal policy, same enqueue function, same
    // row shape. Nothing here decides what a queue row looks like.
    const result = await sweepMissingQueueRows(
      {
        findCandidates,
        existingRows: async (contentId) => existingQueueRows(contentId),
        enqueue: async (candidate) => {
          const row = await loadRequest(candidate.id);
          if (!row) return { status: "refused", reason: "no such request" };
          const reason = backfillRefusalReason(row);
          if (reason) return { status: "refused", reason };
          const mismatch = scheduledAt ? slotTypeMismatch(row.category, scheduledAt) : null;
          if (mismatch) return { status: "refused", reason: mismatch };
          const outcome = await queueSocialItems(row, row.video_url as string, undefined, scheduledAt ? { scheduledAt } : undefined);
          // Only the rows this sweep wrote are marked. A row it found already there is reported and
          // left exactly as its own writer left it.
          if (outcome.status === "queued") {
            try {
              console.log(`${candidate.id}: ${await stampSweepMarker(candidate.id)}`);
            } catch (error) {
              console.log(`${candidate.id}: queued but not marked (${String(error instanceof Error ? error.message : error)})`);
            }
          }
          return outcome;
        },
        apply,
      },
      limit,
    );
    for (const item of result.found) {
      console.log(`already queued ${item.id} (row ${item.rowIds.join(", ")}); nothing written`);
    }
    for (const id of result.wouldQueue) console.log(`would queue ${id}`);
    for (const item of result.refused) console.log(`refused ${item.id}: ${item.reason}`);
    console.log(
      `swept ${result.considered}: ${apply ? "queued" : "would queue"} ${apply ? result.queued : result.wouldQueue.length}, ` +
        `already queued ${result.found.length}, refused ${result.refused.length}`,
    );
    return;
  }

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
