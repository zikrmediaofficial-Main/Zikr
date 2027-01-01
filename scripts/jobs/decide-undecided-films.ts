#!/usr/bin/env node
/**
 * Decide the finished films that nobody decided.
 *
 * The render path decides the rows it renders, but a film that was placed rather than rendered - or one
 * whose render ran while VIDEO_AUTO_APPROVAL was off - is never decided by anything. It sits at
 * `awaiting_human_review` or `awaiting_automated_review`, the publisher refuses it because nothing approved
 * it, and the only way out is a person pressing approve on the admin screen. That is the owner's complaint:
 * generation stopping for his review.
 *
 * WHAT IT DOES, per row: reads the request, decides it with the same predicate the render path uses
 * (`decideUndecidedFilm`), prints the decision with the gate and the measurement behind it, and - only with
 * --apply and the confirmation - writes it with a compare-and-set on the row version it read. A refused film
 * is written `qa_failed` with the gate named, which is a state the generation retry can pick up and a person
 * can read; an approved film is written approved, and the publisher's next tick picks up its queue row.
 *
 * WHAT IT REFUSES: a row that is not completed, a row with no file, a row whose approval is already decided,
 * a row that moved while this ran, and - without --force - every row at all when the deployment has switched
 * the gates off, because a deployment that says a person decides is not one this job should overrule.
 *
 * It never renders, never publishes and never writes a queue row. An approved film with no queue row is
 * reported with its id, because the row that publishes it has an owner already (enqueue-approved-video.ts)
 * and two writers of the same row is how this repository has produced the same defect twice.
 *
 * Usage:
 *   tsx scripts/jobs/decide-undecided-films.ts [--limit 25]
 *   tsx scripts/jobs/decide-undecided-films.ts --apply --confirmation "DECIDE_UNDECIDED 3 ntflviervzcsrxndbpuk"
 *
 * Without --apply it prints, per row, what it would write and why. A dry run is a report, not a failure.
 */
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { installQueueBackend } from "../lib/install-queue-backend";
import { buildNextRowVersionUpdatedAt } from "../../src/lib/supabase/row-version";
import { videoAutoApprovalEnabled } from "../../src/features/videos/services/video-auto-approval-wiring";
import {
  decideUndecidedFilm,
  needsQueueRow,
  type UndecidedFilmRow,
} from "../../src/features/videos/services/undecided-film-decision";

const PROJECT_REF = "ntflviervzcsrxndbpuk";
const UNDECIDED = ["awaiting_human_review", "awaiting_automated_review"] as const;

type Args = { limit: number; apply: boolean; confirmation: string; force: boolean };

function readArgs(argv: string[]): Args {
  let limit = 25;
  let apply = false;
  let confirmation = "";
  let force = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") apply = true;
    else if (arg === "--force") force = true;
    else if (arg === "--limit") limit = Math.max(1, Math.min(200, Number(argv[++i] ?? 25) || 25));
    else if (arg === "--confirmation") confirmation = String(argv[++i] ?? "").trim();
  }
  return { limit, apply, confirmation, force };
}

function confirmationFor(count: number): string {
  return `DECIDE_UNDECIDED ${count} ${PROJECT_REF}`;
}

async function undecidedRows(limit: number): Promise<UndecidedFilmRow[]> {
  const rows = await supabaseServerAdminRequest<UndecidedFilmRow[]>(
    "/rest/v1/video_generation_requests?status=eq.completed&video_url=not.is.null" +
      `&content->>approvalStatus=in.(${UNDECIDED.join(",")})` +
      "&select=id,status,category,title,description,video_url,template_version,content,updated_at" +
      "&order=updated_at.asc" +
      `&limit=${limit}`,
  );
  return Array.isArray(rows) ? rows : [];
}

async function queueRowsFor(contentId: string): Promise<Array<{ status: string | null }>> {
  const rows = await supabaseServerAdminRequest<Array<{ status: string | null }>>(
    `/rest/v1/social_publish_queue?content_id=eq.${encodeURIComponent(contentId)}&select=status&limit=5`,
  );
  return Array.isArray(rows) ? rows : [];
}

async function main() {
  await installQueueBackend("[decide-undecided-films]");
  const { limit, apply, confirmation, force } = readArgs(process.argv.slice(2));
  const gatesOn = videoAutoApprovalEnabled();
  if (!gatesOn && !force) {
    console.log(
      "refused: VIDEO_AUTO_APPROVAL is explicitly off, so this deployment says a person decides. " +
        "Nothing written. Pass --force only if the switch is being turned on in the same change.",
    );
    return;
  }
  if (apply && !gatesOn && force) console.log("--force: the gates are off in this environment and this run decides anyway.");

  const rows = await undecidedRows(limit);
  console.log(`mode=${apply ? "apply" : "dry-run"} gates=${gatesOn ? "on" : "off"} candidates=${rows.length}`);
  if (rows.length === 0) {
    console.log("nothing undecided: every finished film on this page already carries a decision.");
    return;
  }
  // The count is part of the string on purpose: it makes the operator read how many rows the write will
  // touch, and it makes a run with a different page size refuse rather than write a page it did not see.
  if (apply && confirmation !== confirmationFor(rows.length)) {
    console.log(
      `refused: --apply needs --confirmation "${confirmationFor(rows.length)}" for ${rows.length} candidate row(s); ` +
        `got "${confirmation}". Nothing written.`,
    );
    process.exitCode = 1;
    return;
  }

  const now = new Date();
  const at = now.toISOString();
  let approved = 0;
  let refused = 0;
  let skipped = 0;
  let written = 0;
  const withoutQueueRow: string[] = [];
  const changed: string[] = [];

  for (const row of rows) {
    const verdict = decideUndecidedFilm(row, at);
    if (verdict.kind === "skip") {
      skipped += 1;
      console.log(`${row.id}: skipped - ${verdict.reason}`);
      continue;
    }
    if (verdict.approved) approved += 1;
    else refused += 1;
    console.log(`${row.id}: ${verdict.approved ? "approved" : "refused"} - ${verdict.sentence}`);
    if (verdict.approved) {
      try {
        if (needsQueueRow({ approved: true, queueRows: await queueRowsFor(row.id) })) {
          withoutQueueRow.push(row.id);
        }
      } catch (error) {
        console.log(`${row.id}: could not read its queue rows (${String(error instanceof Error ? error.message : error)}); reporting it as unknown rather than approved-and-queued`);
      }
    }
    if (!apply) continue;
    const version = typeof row.updated_at === "string" ? row.updated_at : "";
    if (!version) {
      console.log(`${row.id}: no row version to compare-and-set against; nothing written`);
      continue;
    }
    const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
      `/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(row.id)}&status=eq.completed&updated_at=eq.${encodeURIComponent(version)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({
          content: { ...(row.content ?? {}), ...verdict.write },
          updated_at: buildNextRowVersionUpdatedAt(version, now),
        }),
      },
    );
    if (!updated?.[0]?.id) {
      console.log(`${row.id}: the row changed before the write; nothing decided`);
      continue;
    }
    written += 1;
    changed.push(row.id);
    console.log(`  written: approvalStatus=${String(verdict.write.approvalStatus ?? "?")}`);
  }

  if (!apply) {
    const expected = confirmationFor(rows.length);
    console.log(
      `would decide ${approved + refused} of ${rows.length} (${approved} approved, ${refused} refused), skipped ${skipped}. ` +
        `To write them: --apply --confirmation "${expected}"`,
    );
  } else {
    console.log(`decided ${written} of ${rows.length}: ${approved} approved, ${refused} refused, ${skipped} skipped.`);
  }
  if (withoutQueueRow.length > 0) {
    console.log(
      `${withoutQueueRow.length} approved film(s) have no social queue row and nothing will publish them: ${withoutQueueRow.join(", ")}. ` +
        "Queue them with the enqueue-approved-video workflow (--missing discovers them).",
    );
  }
  if (changed.length > 0) console.log(`changed: ${changed.join(", ")}`);
}

main().catch((error) => {
  console.error(String(error instanceof Error ? error.message : error));
  process.exitCode = 1;
});
