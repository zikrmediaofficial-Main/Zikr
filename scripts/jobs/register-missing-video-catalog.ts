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
import { execFileSync } from "node:child_process";
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { measuredRequestDurationSeconds } from "../../src/features/videos/services/video-render-contract";
import { installQueueBackend } from "../lib/install-queue-backend";
import {
  catalogBackfillDecision,
  catalogBackfillDuration,
  catalogBackfillPublishes,
  type CatalogBackfillCandidate,
  type ExistingCatalogRow,
} from "../../src/features/videos/services/video-catalog-backfill-policy";
import {
  registerGeneratedVideoOnSite,
  renderedFactsFromCompletedRequest,
  type GeneratedRequest,
} from "./template-video-automation";

type RequestRow = GeneratedRequest & { id: string; status: string; video_url: string | null; content: Record<string, unknown> | null; film_hash?: string | null };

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
async function existingCatalogRows(request: RequestRow, siblingRequestIds: readonly string[] = []): Promise<ExistingCatalogRow[]> {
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
  // The row that holds this film under a different request. Without this read the hash rule can
  // never fire: the three identities above all point at this request, and the row that already
  // serves the film records the sibling's id, not this one.
  const siblings = siblingRequestIds.map((id) => String(id ?? "").trim()).filter(Boolean);
  if (siblings.length > 0) {
    collect(await supabaseServerAdminRequest<Array<{ id: string; metadata: Record<string, unknown> | null }>>(
      "/rest/v1/videos?metadata->>videoGenerationRequestId=in.(" + siblings.map(encodeURIComponent).join(",") + ")&select=id,metadata&limit=10",
    ));
  }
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

/**
 * Other requests that carry the same film.
 *
 * The catalog row records the request that registered it, not the hash, so a film registered under a
 * different request is invisible to a check that only compares request ids and media. The hash is the
 * identity the render path already uses to stop filming the same thing twice; here it answers "is this
 * film already in the catalog under another request".
 */
async function filmSiblingRequestIds(filmHash: string, selfId: string): Promise<string[]> {
  const hash = filmHash.trim();
  if (!hash) return [];
  const rows = await supabaseServerAdminRequest<Array<{ id: string }>>(
    `/rest/v1/video_generation_requests?film_hash=eq.${encodeURIComponent(hash)}&select=id&limit=50`,
  );
  return (rows ?? []).map((row) => String(row.id ?? "")).filter((id) => id.length > 0 && id !== selfId);
}

/**
 * Whether a platform has published this film: a queue row that went out carrying a remote id.
 *
 * A queued, processing or scheduled row is not a publication. Only a published (or partially
 * published) row whose platform results say ok with a remote id means the film is out there.
 */
async function publishedSomewhere(requestId: string): Promise<boolean> {
  const rows = await supabaseServerAdminRequest<Array<{ status: string | null; metadata: Record<string, unknown> | null }>>(
    `/rest/v1/social_publish_queue?content_id=eq.${encodeURIComponent(requestId)}&select=status,metadata&limit=20`,
  );
  for (const row of rows ?? []) {
    if (row.status !== "published" && row.status !== "partial") continue;
    // Stored as an array of { platform, ok, remoteId } or as an object keyed by platform, depending on
    // which publish path wrote it - normalizeSocialPlatformResults accepts both for that reason. Reading
    // only the array shape reported four published films as unpublished.
    const raw = row.metadata?.platformResults;
    const entries = Array.isArray(raw)
      ? raw
      : raw && typeof raw === "object"
        ? Object.values(raw as Record<string, unknown>)
        : [];
    if (entries.some((entry) => {
      const result = entry as { ok?: unknown; remoteId?: unknown };
      return result?.ok === true && typeof result.remoteId === "string" && result.remoteId.trim().length > 0;
    })) return true;
  }
  return false;
}

/**
 * Why the catalog cannot record this film's length, or null when it can.
 *
 * The discovery pass used to approve every candidate the policy allowed, and the apply then died on the
 * first one inside the catalog write: the render facts defaulted a missing duration to 0, and a class
 * whose envelope the catalog does not list was silently given 60 seconds. Both are refusals this pass
 * has to name before it writes anything - and the discovery pass has to name them too, or "would
 * register" keeps meaning "passes the policy", not "can be written".
 */
/**
 * The film's length, measured from the file itself.
 *
 * A request whose duration column is NULL and whose content carries no measurement still has a file, and
 * the file has a length. ffprobe reads it. A measurement that fails - unreachable file, unreadable format,
 * a non-zero exit - is a refusal with its reason, never a number filled in from somewhere else: the same
 * rule as the rest of this pass.
 */
function measureFilm(videoUrl: string): { seconds: number } | { reason: string } {
  const url = videoUrl.trim();
  if (!url) return { reason: "the request has no video_url, so there is no file to measure" };
  try {
    const out = execFileSync(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", url],
      { encoding: "utf8", timeout: 120_000 },
    );
    const text = String(out).trim();
    const seconds = Number(text);
    if (!Number.isFinite(seconds) || seconds <= 0) {
      return { reason: `ffprobe answered "${text}", which is not a duration` };
    }
    return { seconds };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { reason: `ffprobe could not measure the file: ${message.split("\n")[0]}` };
  }
}

async function main() {
  await installQueueBackend("[register-missing-video-catalog]");
  const { ids, apply, missing, limit } = readArgs(process.argv.slice(2));

  const targets = missing ? await findCandidates(limit) : ids.map((id) => ({ id }));
  console.log(`[catalog-backfill] ${targets.length} candidate(s)${apply ? "" : " (dry run: nothing will be written)"}`);

  const registered: string[] = [];
  const skipped: Array<{ id: string; reason: string }> = [];
  const failures: Array<{ id: string; reason: string }> = [];

  for (const target of targets) {
    const request = await loadRequest(target.id);
    if (!request) {
      skipped.push({ id: target.id, reason: "the request row does not exist" });
      continue;
    }
    const durationOf = (durationSeconds: number | null) => catalogBackfillDuration({
      id: request.id,
      status: request.status ?? null,
      video_url: request.video_url ?? null,
      content: request.content ?? null,
      durationSeconds,
      category: request.category ?? null,
    });
    let duration = durationOf(request.duration ?? null);
    if (!duration.ok && /no measured duration/.test(duration.reason)) {
      // No length anywhere: measure the file rather than refuse a film that plainly has one.
      const measured = measureFilm(String(request.video_url ?? ""));
      if ("seconds" in measured) {
        duration = durationOf(measured.seconds);
        if (duration.ok) duration = { ...duration, note: `${duration.note ? duration.note + "; " : ""}measured from the file with ffprobe: ${measured.seconds}s` };
      } else {
        duration = { ok: false, reason: measured.reason };
      }
    }
    if (!duration.ok) {
      skipped.push({ id: request.id, reason: duration.reason });
      console.log(`[catalog-backfill] SKIP ${request.id} «${request.title}» — ${duration.reason}`);
      continue;
    }
    const filmHash = String(request.film_hash ?? "").trim();
    const siblingRequestIds = await filmSiblingRequestIds(filmHash, request.id);
    const existing = await existingCatalogRows(request, siblingRequestIds);
    const candidate: CatalogBackfillCandidate = {
      id: request.id,
      status: request.status ?? null,
      video_url: request.video_url ?? null,
      content: request.content ?? null,
      filmHash: filmHash || null,
      durationSeconds: request.duration ?? null,
      category: request.category ?? null,
      // The version is on the request row when it was written there and in content.templateVersion when it
      // was not - the render writes the second, and it is what names a long-form template.
      templateVersion: (request as { template_version?: string | null }).template_version
        ?? (typeof (request.content as Record<string, unknown> | null | undefined)?.["templateVersion"] === "string"
          ? String((request.content as Record<string, unknown>)["templateVersion"])
          : null),
      siblingRequestIds,
      publishedSomewhere: await publishedSomewhere(request.id),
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
          `${publishes ? "queued for the site" : "registered unpublished"}${duration.note ? ` — ${duration.note}` : ""}${decision.note ? ` — ${decision.note}` : ""}`,
      );
      registered.push(request.id);
      continue;
    }
    // One row that cannot be written must not cost the others their run, and it must say which row it
    // was: a failure that stops the pass at the first candidate is a failure nobody can attribute.
    try {
      const result = await registerGeneratedVideoOnSite(request, renderedFactsFromCompletedRequest(request), { publish: publishes, durationEnvelopeSeconds: duration.envelopeSeconds });
      console.log(
        `[catalog-backfill] REGISTERED ${request.id} «${request.title}» → catalog row ${result.videoId || "(none)"}` +
          `${result.queued ? ", queued for the site" : ", not queued"}${duration.note ? ` — ${duration.note}` : ""}${decision.note ? ` — ${decision.note}` : ""}`,
      );
      registered.push(request.id);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      failures.push({ id: request.id, reason });
      console.log(`[catalog-backfill] FAILED ${request.id} «${request.title}» — ${reason}`);
    }
  }

  console.log(`[catalog-backfill] ${apply ? "registered" : "would register"}: ${registered.length}`);
  console.log(`[catalog-backfill] skipped: ${skipped.length}`);
  for (const row of skipped) console.log(`[catalog-backfill]   ${row.id} — ${row.reason}`);
  if (!apply) console.log("[catalog-backfill] dry run: re-run with --apply to write these rows.");
  if (failures.length > 0) {
    console.log(`[catalog-backfill] failed: ${failures.length}`);
    for (const row of failures) console.log(`[catalog-backfill]   ${row.id} — ${row.reason}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("[catalog-backfill] failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
