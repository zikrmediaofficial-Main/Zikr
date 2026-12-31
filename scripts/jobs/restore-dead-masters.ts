/**
 * Restore a film's master from the release archive when the Cloudinary copy has decayed.
 *
 * 2026-12-31: 79 of 139 completed requests had no live master. 32 have an archive twin whose manifest
 * sha256 begins with the digest the public_id ends in. This script writes those 32 back, one row at a
 * time, and refuses every row it cannot prove.
 *
 * WHAT IT DOES: PATCHes video_generation_requests.video_url from the dead URL to the archive URL, one
 * row per statement, filtered on the dead URL it read in the dry run. It does not touch the catalog,
 * and it does not requeue anything: restoring a master and putting a film in a slot are different
 * decisions.
 *
 * WHAT IT REFUSES: a row whose digest is not in its own public_id, a row whose digest does not match
 * the archive manifest, a row with no byte size, a row that no longer points at the dead master, and a
 * write that returns no row. Any refusal is reported and the run exits non-zero; nothing is widened to
 * get past it.
 *
 * The decisions live in src/features/videos/services/dead-master-restore-policy.ts so they are tested
 * without a database. This file only reads, prints and writes.
 *
 * Usage:
 *   tsx scripts/jobs/restore-dead-masters.ts                      # dry run over the committed list
 *   tsx scripts/jobs/restore-dead-masters.ts --only <uuid>        # one row, dry run
 *   tsx scripts/jobs/restore-dead-masters.ts --only <uuid> --apply \
 *     --confirmation "RESTORE_DEAD_MASTERS 1 ntflviervzcsrxndbpuk"
 */
import { readFileSync } from "node:fs";
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { installQueueBackend } from "../lib/install-queue-backend";
import {
  confirmationString,
  applyRefusal,
  parseRestoreArgs,
  planRestore,
  type DeadMasterRow,
} from "../../src/features/videos/services/dead-master-restore-policy";

const PROJECT_REF = "ntflviervzcsrxndbpuk";
const DEFAULT_FILE = "scripts/data/dead-master-restore-2026-12-31.json";

type Manifest = { releaseTag?: string; sweptAt?: string; rows: DeadMasterRow[] };

async function loadCurrent(id: string): Promise<{ id: string; video_url: string | null; status: string | null } | null> {
  const rows = await supabaseServerAdminRequest<Array<{ id: string; video_url: string | null; status: string | null }>>(
    "/rest/v1/video_generation_requests?id=eq." + encodeURIComponent(id) + "&select=id,video_url,status&limit=1",
  );
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function main() {
  await installQueueBackend("[restore-dead-masters]");
  const args = parseRestoreArgs(process.argv.slice(2), PROJECT_REF, DEFAULT_FILE);
  const manifest = JSON.parse(readFileSync(args.file, "utf8")) as Manifest;
  const tag = typeof manifest.releaseTag === "string" && manifest.releaseTag.trim() ? manifest.releaseTag.trim() : undefined;
  const all = Array.isArray(manifest.rows) ? manifest.rows : [];
  const scoped = args.only.length > 0 ? all.filter((row) => args.only.includes(row.id)) : all;
  const missing = args.only.filter((id) => !all.some((row) => row.id === id));
  if (missing.length > 0) {
    console.error("[restore-dead-masters] refused: ids not in the committed list: " + missing.join(", "));
    process.exitCode = 1;
    return;
  }

  const plan = planRestore(scoped, tag);
  console.log("[restore-dead-masters] file=" + args.file + " rows=" + scoped.length + " restorable=" + plan.restores.length + " refused=" + plan.refused.length);
  for (const row of plan.restores) {
    console.log(
      "[restore-dead-masters] " + (args.apply ? "RESTORE" : "WOULD RESTORE") +
        " id=" + row.id + " category=" + String(row.category ?? "") + " bytes=" + String(row.bytes) +
        " digest=" + row.digest + "\n    from " + row.deadUrl + "\n    to   " + row.restoreUrl,
    );
  }
  for (const refusal of plan.refused) {
    console.error("[restore-dead-masters] REFUSED id=" + refusal.id + ": " + refusal.reason);
  }
  if (plan.refused.length > 0) {
    console.error("[restore-dead-masters] refusing the whole run: a list with an unprovable row is not a plan");
    process.exitCode = 1;
    return;
  }
  if (!args.apply) {
    console.log("[restore-dead-masters] dry run: nothing written. To write, pass --apply with --confirmation \"" + confirmationString(plan.restores.length, PROJECT_REF) + "\"");
    return;
  }
  if (args.confirmation !== confirmationString(plan.restores.length, PROJECT_REF)) {
    console.error("[restore-dead-masters] refused: --confirmation must be exactly \"" + confirmationString(plan.restores.length, PROJECT_REF) + "\"");
    process.exitCode = 1;
    return;
  }

  let restored = 0;
  const failures: Array<{ id: string; reason: string }> = [];
  for (const row of plan.restores) {
    const current = await loadCurrent(row.id);
    const refusal = applyRefusal(current, row.deadUrl);
    if (refusal) {
      failures.push({ id: row.id, reason: refusal });
      continue;
    }
    const updated = await supabaseServerAdminRequest<Array<{ id: string; video_url: string | null }>>(
      "/rest/v1/video_generation_requests?id=eq." + encodeURIComponent(row.id) + "&video_url=eq." + encodeURIComponent(row.deadUrl),
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ video_url: row.restoreUrl, updated_at: new Date().toISOString() }),
      },
    );
    const written = Array.isArray(updated) ? updated.find((item) => item.id === row.id) : null;
    if (!written || written.video_url !== row.restoreUrl) {
      failures.push({ id: row.id, reason: "the write returned no row pointing at the archive URL" });
      continue;
    }
    restored += 1;
    console.log("[restore-dead-masters] RESTORED id=" + row.id + " video_url=" + written.video_url);
  }
  console.log("[restore-dead-masters] restored=" + restored + " failed=" + failures.length);
  for (const failure of failures) console.error("[restore-dead-masters] FAILED id=" + failure.id + ": " + failure.reason);
  if (failures.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("[restore-dead-masters] fatal: " + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
});
