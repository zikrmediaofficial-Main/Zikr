/**
 * Put a refused site-publication row back in the queue, one row at a time, with today's gate printed.
 *
 * The publisher claims only `queued` rows and writes a refusal as `failed`, then never looks at that row
 * again. So a film whose refusal has since been fixed stays invisible: on 31 December the stall guard
 * counted 11 failed content rows, four of them films whose slot had come and gone, after the gate that
 * refused them had been replaced by one that accepts a placement's approval.
 *
 * WHAT IT DOES, per row: reads the queue row, prints it with the refusal it carries, judges the film
 * with the gate AS IT STANDS TODAY (not the sentence the old gate wrote on the row), probes the film's
 * master with a range request, and - only when the gate passes today and the master resolves - writes
 * status=queued with scheduled_at=now and the old refusal cleared, filtered on the row still being
 * failed with the version that was judged.
 *
 * WHAT IT REFUSES: a row that is not failed, a row outside `videos`, a film today's gate still refuses,
 * a film whose master does not resolve (a timeout is not proof of a master, and a requeue that fails
 * again costs a slot), and a row that moved while this ran.
 *
 * Usage:
 *   tsx scripts/jobs/requeue-failed-content.ts --ids <queue-row-uuid>[,<uuid>...]
 *   tsx scripts/jobs/requeue-failed-content.ts --ids <uuid> --apply --confirmation "REQUEUE_CONTENT 1 ntflviervzcsrxndbpuk"
 *
 * Without --apply it prints, per id, the row, today's verdict and the master probe, and what it would
 * write. A dry run is a report, not a failure; an apply that requeued nothing exits non-zero.
 */
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { installQueueBackend } from "../lib/install-queue-backend";
import { buildNextRowVersionUpdatedAt } from "../../src/lib/supabase/row-version";
import { probeMaster } from "../../src/features/videos/services/master-probe";
import { judgeInternalVideoForPublication } from "./content-publishing";
import {
  REQUEUE_TABLES,
  closePatch,
  closeRefusal,
  parseCloseArgs,
  parseRequeueArgs,
  requeueBlockedByVerdict,
  requeuePatch,
  requeueRefusal,
  type FailedContentRow,
} from "../../src/features/social/services/failed-content-requeue";

const PROJECT_REF = "ntflviervzcsrxndbpuk";

async function loadRow(id: string): Promise<FailedContentRow | null> {
  const rows = await supabaseServerAdminRequest<FailedContentRow[]>(
    `/rest/v1/content_publish_queue?id=eq.${encodeURIComponent(id)}` +
      "&select=id,content_table,content_id,status,scheduled_at,updated_at,error_message&limit=1",
  );
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

/**
 * Close rows that describe work that does not exist: a failed publish for a film already on the site.
 *
 * The check that makes this safe is the film's own state, not the row's sentence: a row is only closed
 * when the catalog row it names is published. Anything else is a real failure and stays where it is.
 */
async function closeStaleRows(argv: string[]) {
  const { ids, apply, confirmation, note } = parseCloseArgs(argv, PROJECT_REF);
  await installQueueBackend("[requeue-failed-content]");
  if (apply) console.log(`mode=close ids=${ids.length} confirmation=${confirmation}`);
  const now = new Date();
  let closed = 0;
  const refused: Array<{ id: string; reason: string }> = [];
  for (const id of ids) {
    const row = await loadRow(id);
    const refusal = closeRefusal(row);
    if (!row || refusal) {
      refused.push({ id, reason: refusal ?? "no such row" });
      console.log(`${id}: refused: ${refusal ?? "no such row"}`);
      continue;
    }
    const catalog = await supabaseServerAdminRequest<Array<{ id: string; published: boolean | null }>>(
      "/rest/v1/videos?id=eq." + encodeURIComponent(String(row.content_id)) + "&select=id,published&limit=1",
    );
    const published = catalog?.[0]?.published === true;
    console.log(`${id}: table=${row.content_table} content=${row.content_id} status=${row.status} catalog published=${published}`);
    if (!published) {
      const reason = "the film is not published; this row describes work that is still outstanding";
      refused.push({ id, reason });
      console.log(`  refused: ${reason}`);
      continue;
    }
    if (!apply) {
      console.log("  would close: status cancelled, the note recorded, nothing deleted");
      continue;
    }
    const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
      `/rest/v1/content_publish_queue?id=eq.${encodeURIComponent(id)}` +
        `&status=eq.failed&updated_at=eq.${encodeURIComponent(String(row.updated_at ?? ""))}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ ...closePatch(note, now), updated_at: buildNextRowVersionUpdatedAt(row.updated_at ?? null, now) }),
      },
    );
    if (!updated?.[0]?.id) {
      refused.push({ id, reason: "the row changed before the write; nothing closed" });
      console.log("  refused: the row changed before the write; nothing closed");
      continue;
    }
    closed += 1;
    console.log("  closed with the note; the row is kept, not deleted");
  }
  for (const item of refused) console.log(`refused ${item.id}: ${item.reason}`);
  console.log(`${apply ? "closed" : "would close"} ${apply ? closed : ids.length - refused.length}; refused ${refused.length}`);
  if (apply && closed === 0) process.exitCode = 1;
}

async function main() {
  if (process.argv.includes("--note")) {
    await closeStaleRows(process.argv.slice(2));
    return;
  }
  const { ids, apply, confirmation } = parseRequeueArgs(process.argv.slice(2), PROJECT_REF);
  await installQueueBackend("[requeue-failed-content]");
  if (apply) console.log(`mode=apply ids=${ids.length} confirmation=${confirmation}`);

  const now = new Date();
  let requeued = 0;
  const refused: Array<{ id: string; reason: string }> = [];

  for (const id of ids) {
    const row = await loadRow(id);
    if (!row) {
      refused.push({ id, reason: "no such content_publish_queue row" });
      console.log(`${id}: no such content_publish_queue row`);
      continue;
    }
    console.log(
      `${id}: table=${row.content_table ?? "null"} content=${row.content_id ?? "null"} status=${row.status ?? "null"}` +
        ` scheduled_at=${row.scheduled_at ?? "null"}`,
    );
    console.log(`  the refusal on the row: ${row.error_message?.trim() || "(none recorded)"}`);

    const refusal = requeueRefusal(row, REQUEUE_TABLES);
    if (refusal) {
      refused.push({ id, reason: refusal });
      console.log(`  refused: ${refusal}`);
      continue;
    }

    // Today's gate, not the stale sentence on the row: the rules changed, and a row is judged by the
    // rules that are running, not by the ones that refused it.
    const verdict = await judgeInternalVideoForPublication(String(row.content_id));
    console.log(
      verdict.failures.length === 0
        ? "  today's gate: passes" + (verdict.approvalRoute ? ` (route: ${verdict.approvalRoute})` : "")
        : "  today's gate: refuses - " + verdict.failures.join("; "),
    );

    const masterUrl = verdict.mediaUrl || verdict.requestVideoUrl;
    const probed = masterUrl ? await probeMaster(masterUrl) : null;
    console.log(
      `  master: ${masterUrl ?? "(none)"} probe=${probed?.verdict ?? "none"}${probed?.status == null ? "" : ` (http ${probed.status})`}`,
    );

    const blocked = requeueBlockedByVerdict({
      failures: verdict.failures,
      masterUrl,
      masterProbe: probed?.verdict ?? null,
    });
    if (blocked) {
      refused.push({ id, reason: blocked });
      console.log(`  refused: ${blocked}`);
      continue;
    }

    if (!apply) {
      console.log("  would requeue: status queued, scheduled_at now, the old refusal cleared");
      continue;
    }

    const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
      `/rest/v1/content_publish_queue?id=eq.${encodeURIComponent(id)}` +
        `&status=eq.failed&updated_at=eq.${encodeURIComponent(String(row.updated_at ?? ""))}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ ...requeuePatch(now), updated_at: buildNextRowVersionUpdatedAt(row.updated_at ?? null, now) }),
      },
    );
    if (!updated?.[0]?.id) {
      refused.push({ id, reason: "the row changed before the write; nothing requeued" });
      console.log("  refused: the row changed before the write; nothing requeued");
      continue;
    }
    requeued += 1;
    console.log("  requeued; the next publisher run will claim it");
  }

  for (const item of refused) console.log(`refused ${item.id}: ${item.reason}`);
  console.log(`${apply ? "requeued" : "would requeue"} ${apply ? requeued : ids.length - refused.length}; refused ${refused.length}`);
  if (apply && requeued === 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(String(error instanceof Error ? error.message : error));
  process.exitCode = 1;
});
