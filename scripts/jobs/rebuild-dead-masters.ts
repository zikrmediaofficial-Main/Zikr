/**
 * Flip completed requests whose master is dead back to pending, so the worker rebuilds them.
 *
 * Nothing else in the pipeline will do it. The worker claims `status=in.(pending,retry_wait)` only, and
 * the seeder treats a completed row as a live film, so a completed row with a dead master sits there
 * looking fine until a slot draws it - which is how the 08:00 slot went empty on 31 December.
 *
 * WHAT IT DOES, per row: reads the request, probes its current video_url with a range request, and -
 * only if the probe proves the master is dead - writes status pending with the master, thumbnail,
 * error and the render record cleared, filtered on the row still being completed with that same URL.
 * The worker then claims it and rebuilds from the row's own source; the film hash does not change, so
 * the seeder still sees a live film.
 *
 * WHAT IT REFUSES: a row that is not completed, a row with no URL to prove, a row whose master still
 * resolves (which is every row already restored from the release archive), and a row whose master it
 * could not prove dead - a timeout or a 5xx is not evidence of absence, and rebuilding on it would
 * throw away a working master for a bad minute of network.
 *
 * The decisions live in src/features/videos/services/dead-master-rebuild-policy.ts so they are tested
 * without a database or a network. This file reads, probes, prints and writes.
 *
 * Usage:
 *   tsx scripts/jobs/rebuild-dead-masters.ts --ids <uuid>[,<uuid>...]
 *   tsx scripts/jobs/rebuild-dead-masters.ts --ids <uuid> --apply --confirmation "REBUILD_DEAD_MASTERS 1 ntflviervzcsrxndbpuk"
 *
 * Without --apply it prints, per id, the status, the category, the URL, the probe result and what it
 * would write. A dry run is a report, not a failure; an apply that rebuilt nothing exits non-zero.
 */
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { installQueueBackend } from "../lib/install-queue-backend";
import {
  buildRebuildMarker,
  parseRebuildArgs,
  rebuildPatch,
  rebuildRefusal,
  stampRefusal,
  type MasterProbe,
  type RebuildableRow,
} from "../../src/features/videos/services/dead-master-rebuild-policy";

const PROJECT_REF = "ntflviervzcsrxndbpuk";

/**
 * Fetch the first kilobyte of the master and say what that proved.
 *
 * 200 and 206 mean the master is there. 404 and 410 mean it is gone. A hostname that does not resolve
 * means the same - the row points at a project that no longer exists, which is one of the dead rows in
 * this sweep. Everything else (timeout, 5xx, connection reset) is "unknown": the guard refuses rather
 * than guessing, because guessing here deletes a working film's record.
 */
export type ProbeResult = {
  verdict: MasterProbe;
  /** What kind of answer produced it, and the status, so the marker can carry the evidence. */
  outcome: "http" | "dns";
  status: number | null;
};

export async function probeMaster(url: string): Promise<ProbeResult> {
  try {
    const response = await fetch(url, {
      headers: { Range: "bytes=0-1023" },
      redirect: "follow",
      signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 200 || response.status === 206) return { verdict: "live", outcome: "http", status: response.status };
    if (response.status === 404 || response.status === 410) return { verdict: "dead", outcome: "http", status: response.status };
    return { verdict: "unknown", outcome: "http", status: response.status };
  } catch (error) {
    const cause = (error as { cause?: { code?: string } })?.cause;
    // ENOTFOUND only. EAI_AGAIN is "temporary failure in name resolution" - a resolver blip, not a host
    // that has gone - and this function's whole job is to refuse what it cannot prove. Treating a
    // temporary DNS failure as death would clear the master of every row in a batch at once, on the same
    // bad minute of network, which is the failure this tool exists to prevent.
    if (cause?.code === "ENOTFOUND") return { verdict: "dead", outcome: "dns", status: null };
    return { verdict: "unknown", outcome: "dns", status: null };
  }
}

/**
 * Record the probe on a row a previous run already flipped, without touching its status or its master.
 *
 * See stampRefusal for what it refuses. The write is filtered on the row still being in the state the
 * decision was made in - waiting on a claim, with no master - so a row that moved while this ran matches
 * nothing and is reported rather than overwritten.
 */
async function stampMarkers(ids: string[], url: string, apply: boolean) {
  const probed = await probeMaster(url);
  console.log(`mode=stamp-marker url=${url} probe=${probed.verdict}${probed.status === null ? "" : ` (http ${probed.status})`}`);
  let stamped = 0;
  const refused: Array<{ id: string; reason: string }> = [];
  for (const id of ids) {
    const row = await loadRow(id);
    if (!row) {
      refused.push({ id, reason: "no such request" });
      continue;
    }
    console.log(`${id}: status=${row.status ?? "null"} category=${row.category ?? "null"} video_url=${row.video_url ? "present" : "(none)"}`);
    const refusal = stampRefusal(row, probed.verdict);
    if (refusal) {
      refused.push({ id, reason: refusal });
      console.log(`  refused: ${refusal}`);
      continue;
    }
    if (!apply) {
      console.log("  would stamp content.rebuildPending with this probe; status and master untouched");
      continue;
    }
    const marker = buildRebuildMarker({ url, outcome: probed.outcome, status: probed.status, now: new Date() });
    const content = { ...(row.content ?? {}), rebuildPending: marker };
    const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
      `/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(id)}` +
        `&status=eq.${encodeURIComponent(row.status ?? "")}&video_url=is.null`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ content, updated_at: new Date().toISOString() }),
      },
    );
    if (!updated?.[0]?.id) {
      refused.push({ id, reason: "the row changed before the write; nothing stamped" });
      console.log("  refused: the row changed before the write; nothing stamped");
      continue;
    }
    stamped += 1;
    console.log("  stamped content.rebuildPending; status and master untouched");
  }
  for (const item of refused) console.log(`refused ${item.id}: ${item.reason}`);
  console.log(`${apply ? "stamped" : "would stamp"} ${apply ? stamped : ids.length - refused.length}; refused ${refused.length}`);
  if (apply && stamped === 0) process.exitCode = 1;
}

async function loadRow(id: string): Promise<RebuildableRow | null> {
  const rows = await supabaseServerAdminRequest<RebuildableRow[]>(
    `/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(id)}` +
      "&select=id,status,video_url,category,content&limit=1",
  );
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function main() {
  const { ids, apply, confirmation, stampUrl } = parseRebuildArgs(process.argv.slice(2), PROJECT_REF);
  await installQueueBackend("[rebuild-dead-masters]");
  if (apply) console.log(`mode=apply ids=${ids.length} confirmation=${confirmation}`);
  if (stampUrl) {
    await stampMarkers(ids, stampUrl, apply);
    return;
  }

  let rebuilt = 0;
  const refused: Array<{ id: string; reason: string }> = [];

  for (const id of ids) {
    const row = await loadRow(id);
    if (!row) {
      refused.push({ id, reason: "no such request" });
      continue;
    }
    const probed = row.video_url ? await probeMaster(row.video_url) : { verdict: "unknown" as MasterProbe, outcome: "dns" as const, status: null };
    const probe = probed.verdict;
    console.log(`${id}: status=${row.status ?? "null"} category=${row.category ?? "null"} probe=${probe}${probed.status === null ? "" : ` (http ${probed.status})`}`);
    console.log(`  url: ${row.video_url ?? "(none)"}`);

    const refusal = rebuildRefusal(row, probe);
    if (refusal) {
      refused.push({ id, reason: refusal });
      console.log(`  refused: ${refusal}`);
      continue;
    }
    if (!apply) {
      console.log("  would flip to pending, clear video_url/thumbnail/error and drop content.render and content.mediaStorage");
      continue;
    }

    // The marker carries the probe that justified the flip: which URL, how it answered, when. The claim
    // guard reads it to tell a published film that is watchable from one whose master is gone.
    const now = new Date();
    const patch = rebuildPatch(
      row,
      now,
      buildRebuildMarker({ url: row.video_url as string, outcome: probed.outcome, status: probed.status, now }),
    );
    // Filtered on the row still being completed with the same URL: if it moved while this ran, the
    // write matches nothing and is reported as a refusal rather than as a rebuild.
    const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
      "/rest/v1/video_generation_requests?id=eq." + encodeURIComponent(id) +
        "&status=eq.completed&video_url=eq." + encodeURIComponent(row.video_url as string),
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify(patch),
      },
    );
    if (!updated?.[0]?.id) {
      refused.push({ id, reason: "the row changed before the write; nothing was rebuilt" });
      console.log("  refused: the row changed before the write; nothing was rebuilt");
      continue;
    }
    rebuilt += 1;
    console.log("  flipped to pending; the worker will claim it and rebuild from the row");
  }

  for (const item of refused) console.log(`refused ${item.id}: ${item.reason}`);
  console.log(`${apply ? "rebuilt" : "would rebuild"} ${apply ? rebuilt : ids.length - refused.length}; refused ${refused.length}`);
  if (apply && rebuilt === 0) process.exitCode = 1;
}

main().catch((error) => { console.error(String(error instanceof Error ? error.message : error)); process.exitCode = 1; });
