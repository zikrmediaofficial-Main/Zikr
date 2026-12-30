/**
 * Register finished films that never got a public catalog row.
 *
 * The catalog row is written by the render path (`registerGeneratedVideoOnSite`) and the social queue
 * does not require it, so a film can be published to YouTube and Facebook while the site that owns it
 * has no page. On 30 December 2026 that was twenty-four completed requests, including the first
 * studio episode, which was due to publish on Saturday 2 January at 18:00 Cairo.
 *
 * This script is the missing path, not a second implementation: it rebuilds the render facts from the
 * request row and calls the same registration function the render path calls, so the row it writes is
 * the row the worker would have written. It never renders, never generates and never publishes to a
 * social platform. What it does publish is the site's own record, which is the thing that was missing.
 *
 * Usage:
 *   tsx scripts/jobs/register-missing-video-catalog.ts --missing [--limit N] [--apply]
 *   tsx scripts/jobs/register-missing-video-catalog.ts --ids <id>[,<id>...] [--apply]
 *
 * Without --apply it prints what it would do and writes nothing.
 */
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { installQueueBackend } from "../lib/install-queue-backend";
import {
  catalogBackfillDecision,
  catalogBackfillPublishes,
  type CatalogBackfillCandidate,
  type ExistingCatalogRow,
} from "../../src/features/videos/services/video-catalog-backfill-policy";
import {
  registerGeneratedVideoOnSite,
  renderedFactsFromCompletedRequest,
  type GeneratedRequest,
} from "./template-video-automation";

type RequestRow = GeneratedRequest & { id: string; status: string; video_url: string | null; content: Record<string, unknown> | null };

function readArgs(argv: string[]) {
  const ids: string[] = [];
  let apply = false;
  let missing = false;
  let limit = 100;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") apply = true;
    else if (arg === "--missing") missing = true;
    else if (arg === "--limit") limit = Math.max(1, Math.min(500, Number(argv[++i] ?? 100) || 100));
    else if (arg === "--ids") ids.push(...String(argv[++i] ?? "").split(",").map((value) => value.trim()).filter(Boolean));
    else if (!arg.startsWith("--")) ids.push(arg);
  }
  if (ids.length === 0 && !missing) {
    throw new Error("Pass --ids with one or more video_generation_requests ids, or --missing to discover them.");
  }
  return { ids: [...new Set(ids)], apply, missing, limit };
}

async function loadRequest(id: string): Promise<RequestRow | null> {
  const rows = await supabaseServerAdminRequest<RequestRow[]>(
    `/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(id)}&select=*&limit=1`,
  );
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

/**
 * Every catalog row that may already describe this film.
 *
 * Three reads, because a film can be present under any of three identities: the slug the render path
 * derives from the request id, the request id recorded in the row's metadata, or the media URL the row
 * serves. The third is what catches a re-render: the film is registered, under an earlier request, and
 * registering this one again would mint a second page for it.
 */
async function existingCatalogRows(request: RequestRow): Promise<ExistingCatalogRow[]> {
  const slug = "zikr-" + request.id.toLowerCase().replace(/[^a-z0-9-]/g, "");
  const found = new Map<string, ExistingCatalogRow>();
  const collect = (rows: Array<{ id: string; metadata: Record<string, unknown> | null }> | null) => {
    for (const row of rows ?? []) {
      const metadata = row.metadata ?? {};
      found.set(row.id, {
        id: row.id,
        requestId: typeof metadata.videoGenerationRequestId === "string" ? metadata.videoGenerationRequestId : null,
        videoUrl: typeof metadata.generatedVideoUrl === "string"
          ? metadata.generatedVideoUrl
          : typeof metadata.videoUrl === "string" ? metadata.videoUrl : null,
      });
    }
  };
  collect(await supabaseServerAdminRequest<Array<{ id: string; metadata: Record<string, unknown> | null }>>(
    `/rest/v1/videos?slug=eq.${encodeURIComponent(slug)}&select=id,metadata&limit=5`,
  ));
  collect(await supabaseServerAdminRequest<Array<{ id: string; metadata: Record<string, unknown> | null }>>(
    "/rest/v1/videos?metadata->>videoGenerationRequestId=eq." + encodeURIComponent(request.id) + "&select=id,metadata&limit=5",
  ));
  const videoUrl = (request.video_url ?? "").trim();
  if (videoUrl) {
    collect(await supabaseServerAdminRequest<Array<{ id: string; metadata: Record<string, unknown> | null }>>(
      "/rest/v1/videos?metadata->>generatedVideoUrl=eq." + encodeURIComponent(videoUrl) + "&select=id,metadata&limit=5",
    ));
  }
  return [...found.values()];
}

/** Completed films that carry a file. The catalog check is per candidate: PostgREST cannot join. */
async function findCandidates(limit: number): Promise<Array<{ id: string }>> {
  const rows = await supabaseServerAdminRequest<Array<{ id: string }>>(
    "/rest/v1/video_generation_requests?status=eq.completed&video_url=not.is.null" +
      `&select=id&order=updated_at.desc&limit=${limit}`,
  );
  return Array.isArray(rows) ? rows.map((row) => ({ id: String(row.id) })) : [];
}

async function main() {
  await installQueueBackend("[register-missing-video-catalog]");
  const { ids, apply, missing, limit } = readArgs(process.argv.slice(2));

  const targets = missing ? await findCandidates(limit) : ids.map((id) => ({ id }));
  console.log(`[catalog-backfill] ${targets.length} candidate(s)${apply ? "" : " (dry run: nothing will be written)"}`);

  const registered: string[] = [];
  const skipped: Array<{ id: string; reason: string }> = [];

  for (const target of targets) {
    const request = await loadRequest(target.id);
    if (!request) {
      skipped.push({ id: target.id, reason: "the request row does not exist" });
      continue;
    }
    const existing = await existingCatalogRows(request);
    const candidate: CatalogBackfillCandidate = {
      id: request.id,
      status: request.status ?? null,
      video_url: request.video_url ?? null,
      content: request.content ?? null,
    };
    const decision = catalogBackfillDecision(candidate, existing);
    if (decision.action === "skip") {
      skipped.push({ id: request.id, reason: decision.reason });
      console.log(`[catalog-backfill] SKIP ${request.id} «${request.title}» — ${decision.reason}`);
      continue;
    }
    const publishes = catalogBackfillPublishes(candidate);
    if (!apply) {
      console.log(
        `[catalog-backfill] WOULD REGISTER ${request.id} «${request.title}» (${request.category}) — ` +
          `${publishes ? "queued for the site" : "registered unpublished"}${decision.note ? ` — ${decision.note}` : ""}`,
      );
      registered.push(request.id);
      continue;
    }
    const result = await registerGeneratedVideoOnSite(request, renderedFactsFromCompletedRequest(request), {});
    console.log(
      `[catalog-backfill] REGISTERED ${request.id} «${request.title}» → catalog row ${result.videoId || "(none)"}` +
        `${result.queued ? ", queued for the site" : ", not queued"}${decision.note ? ` — ${decision.note}` : ""}`,
    );
    registered.push(request.id);
  }

  console.log(`[catalog-backfill] ${apply ? "registered" : "would register"}: ${registered.length}`);
  console.log(`[catalog-backfill] skipped: ${skipped.length}`);
  for (const row of skipped) console.log(`[catalog-backfill]   ${row.id} — ${row.reason}`);
  if (!apply) console.log("[catalog-backfill] dry run: re-run with --apply to write these rows.");
}

main().catch((error) => {
  console.error("[catalog-backfill] failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
