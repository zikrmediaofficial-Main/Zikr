/**
 * Repairs the retired app link in every video on the channel, not only the ones a
 * queue row still points at.
 *
 * Why it exists: refresh-published-links.ts works row-first. It repairs a video
 * because a published queue row names it, which is the right shape while the row
 * is the caption source. But the channel holds far more videos than the queue
 * holds rows — on 13 December 2026 it was 1,172 videos against 278 with a row —
 * so 859 videos still linked a host that no longer serves the app after every
 * row-linked one was clean. This pass starts from the channel.
 *
 * Three rules it keeps:
 *  - most-watched first, so a pass that stops early has fixed the videos a
 *    visitor is most likely to land on;
 *  - uploads first: it reserves 1,600 units for every YouTube upload that can
 *    still spend quota before the current quota day ends, plus a margin, and
 *    refuses to spend into that reserve. Uploads scheduled past the reset belong
 *    to the next quota day and do not reserve today's (see
 *    upload-quota-reserve.ts for why this is a boundary and not a 24-hour window);
 *  - link lines only: a video whose description would change by anything else is
 *    skipped and listed rather than rewritten.
 *
 * It is idempotent and resumable: a repaired description no longer matches, so
 * the next run picks up the next most-watched ones.
 *
 * REPAIR_LINK_QUOTA_UNITS is what THIS RUN may spend, not the day's ceiling. The
 * job cannot see what earlier runs already spent, so the operator passes the
 * day's remaining allowance; the upload reserve is subtracted from it here.
 */
import { appendFileSync, writeFileSync } from "node:fs";
import { queueRequest, queueStoreMode, registerQueueBackend } from "../../src/lib/queue-d1/client";
import { getYouTubeUploadRefreshToken } from "../../src/features/social/services/youtube-oauth-credentials";
import { canonicalPublicOrigin } from "../../src/lib/site";
import { reserveForUploads, type QueuedUploadRow } from "../../src/features/social/services/upload-quota-reserve";
import { classifyDescriptionLinks, describeChange, repairPublishedDescription, RETIRED_PUBLIC_HOSTS } from "../../src/features/social/services/published-link-repair";
import { effectiveLimit, freeTierRegistry } from "../../src/features/ops/free-tier-budget";

const CHANNEL_ID = "UCIq_kU6XE1WuEmQXKaGF6ow";
const UPDATE_QUOTA_UNITS = 50;
/**
 * How many descriptions one run may edit, whatever the quota allows.
 *
 * Not a quota number: 172 edits is 172 API writes, and a run that dies at edit 100 leaves a hundred
 * changed videos behind a summary that says "failed". Forty a run is a bound a person can check, a
 * failure costs forty and the log names them, and the next tick resumes where this one stopped. At
 * forty a tick a backlog of hundreds clears in days of ticks rather than one heroic run - which is the
 * shape that can be watched while it happens.
 */
const REPAIR_EDITS_PER_RUN = 40;
const LIST_BATCH_SIZE = 50;
/**
 * Where the run writes down the description it is about to overwrite, one JSON line per edit.
 *
 * A before-text kept in a file someone made earlier is a guess about which videos a run will pick,
 * and the guess is wrong more often than it looks: candidates are ordered by CURRENT view count, so
 * the order moves between the capture and the run. On 2026-12-22 two runs in a row each rewrote two
 * descriptions nobody had a before-text for, and a description has no undo - the edit is reversible
 * in principle and not to the byte.
 *
 * So the capture is taken inside the run, from the candidate list this run actually selected, and
 * written BEFORE the update that overwrites it. That makes a recorded before-text a property of the
 * pass rather than of whoever prepared it. Unset means no file is written and the summary says so.
 */
const CAPTURE_PATH = (process.env.REPAIR_CAPTURE_PATH ?? "").trim();

type Video = {
  id: string;
  snippet?: { description?: string; title?: string; categoryId?: string; tags?: string[]; defaultLanguage?: string; defaultAudioLanguage?: string };
  statistics?: { viewCount?: string };
};

type Summary = {
  dryRun: boolean;
  canonicalOrigin: string;
  channelVideos: number;
  candidates: number;
  repaired: number;
  skippedNonLinkChange: Array<{ id: string; unexplained: number }>;
  refused: Array<{ id: string; status: number; reason: string }>;
  failed: Array<{ id: string; status: number; reason: string }>;
  remaining: number;
  quotaSpent: number;
  quotaBudget: number;
  /** The per-run edit ceiling, so the summary says which bound stopped the run. */
  editCap: number;
  reservedForUploads: number;
  /** Every queued YouTube row the queue returned, reserved or not. */
  pendingUploads: number;
  /** How many of those can still spend upload quota before the quota day ends. */
  uploadsReservingQuota: number;
  quotaDayEndsAt: string;
  uploadsNotReserved: Array<{ id: string; reason: string }>;
  /** In a rehearsal, the first twenty before/after pairs, so the words can be read before a bulk edit. */
  samples: Array<{ id: string; title: string; before: string; after: string }>;
  /**
   * The videos this run actually rewrote, in the order it rewrote them.
   *
   * A live run used to report a count and name only its failures, so the one question anyone asks
   * afterwards - which descriptions changed - could not be answered from the run at all. On
   * 2026-12-22 that cost an hour: the run said twelve, ten were visible on the channel, and the two
   * missing could not be identified because candidates are ordered by CURRENT view count and the
   * order moves between a rehearsal and a live pass. A run that cannot name what it did is a run
   * whose result has to be inferred from the outside.
   */
  repairedIds: string[];
  /**
   * The first five of those with their before and after text.
   *
   * The eye check on the first edits is the thing that gates raising the cap, and it needs the
   * words, not a count. Printing them from the run means the material exists even when the ids were
   * not known in advance.
   */
  repairedSamples: Array<{ id: string; title: string; before: string; after: string }>;
  /**
   * Where the before-text of each edit was written, and how many lines went into it.
   *
   * Empty path and a zero count mean this run kept no capture, which is worth seeing in the summary
   * rather than inferring from a file that is not there.
   */
  capturePath: string;
  captured: number;
  /** How many candidates would lose a URL they carry now. Not zero is a stop sign, not a statistic. */
  wouldLoseLinks: number;
  /** The first few of those, with the URLs that would disappear. */
  lostLinkSamples: Array<{ id: string; lost: string[] }>;
};

/**
 * The project's own daily ceiling for the shared YouTube pool, read from the registry.
 *
 * Not a constant here, and deliberately not a copy of the number: `config/free-tier-budget.json` is
 * where the project records that the API allows 10,000 units a day and that we hold ourselves to
 * 8,000. On 2026-12-22 this script carried its own default of 9,000 while the registry said 8,000,
 * and the script won because the script is the thing that runs - one number, two files, disagreeing.
 * A default that reads the registry cannot drift from it.
 *
 * A missing or unreadable entry is a stop, not a fallback. A quota ceiling nobody chose is how a
 * pass spends more than the project decided it would.
 */
function dailyQuotaCeiling(): number {
  const service = freeTierRegistry.services.find((entry) => entry.id === "youtube-quota-units");
  if (!service) {
    throw new Error(
      'config/free-tier-budget.json has no "youtube-quota-units" entry, so this run has no ceiling it can justify. ' +
        "Add the entry rather than passing a number the script would have to trust.",
    );
  }
  const ceiling = effectiveLimit(service);
  if (!Number.isFinite(ceiling) || ceiling <= 0) {
    throw new Error(
      `config/free-tier-budget.json gives "youtube-quota-units" a ceiling of ${String(ceiling)}, which is not a usable budget.`,
    );
  }
  return ceiling;
}

/**
 * What this run may spend: the operator's remaining allowance for the day, inside the registry ceiling.
 *
 * REPAIR_LINK_QUOTA_UNITS is what is LEFT of today, not the day's ceiling - the job cannot see what
 * earlier runs spent. Leaving it unset spends the registry ceiling, which is the most a first run of
 * the day can honestly claim. Asking for more than the ceiling is refused rather than quietly
 * trimmed: an operator asking for 9,000 when the project has capped itself at 8,000 is asking to
 * exceed a decision, and that should be a stop with both numbers in the message.
 */
function quotaBudgetForRun(): number {
  const ceiling = dailyQuotaCeiling();
  const requested = (process.env.REPAIR_LINK_QUOTA_UNITS ?? "").trim();
  if (requested === "") return ceiling;
  const budget = Number(requested);
  if (!Number.isFinite(budget) || budget < UPDATE_QUOTA_UNITS) {
    throw new Error(
      `REPAIR_LINK_QUOTA_UNITS=${requested} is not a budget: it must be a number of at least ${UPDATE_QUOTA_UNITS} units (one description edit).`,
    );
  }
  if (budget > ceiling) {
    throw new Error(
      `REPAIR_LINK_QUOTA_UNITS=${budget} is above the ceiling this project set for itself: ${ceiling} units a day ` +
        '(config/free-tier-budget.json, "youtube-quota-units"). Pass what is LEFT of today, not more than a day allows.',
    );
  }
  return budget;
}

function bounded(name: string, fallback: number, min: number, max: number) {
  // An unset variable must fall back, not read as zero: Number("") is 0, which
  // silently turned a missing budget into the smallest one allowed.
  const raw = (process.env[name] ?? "").trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

/**
 * Point the queue calls at Postgres instead of the REST gateway, when the run asks for it.
 *
 * On 2026-12-22 this job died at t+1s with `Supabase REST 402: ... exceed_egress_quota`, on the
 * first statement it makes (`queuedUploadRows`), before the OAuth token and long before any
 * description edit. The database was serving every other lane at that moment - the mirror, the
 * seeder and the row reads all went over the pooler - so the thing that was restricted was the REST
 * gateway, not the data. A pass whose first statement is a REST call cannot start while that is
 * true, whatever else is right about it.
 *
 * The runner can open the connection itself, which is the same shape scripts/run-background-jobs.ts
 * uses: the driver is imported here, where Node is the only runtime, and registered before the first
 * queue call. QUEUE_BACKEND decides, and it is set in the workflow so the cutover is a line somebody
 * can see and revert. With no flag nothing changes and the old path is used.
 */
async function installQueueBackend(): Promise<void> {
  if (queueStoreMode() !== "postgres") return;
  const { pgRequest, pgExactCount } = await import("../../src/lib/queue-pg/client");
  registerQueueBackend({ request: pgRequest, exactCount: pgExactCount });
  console.log("[repair-channel-links] Queue backend: postgres (direct connection, registered by the runner).");
}

/** Let the step exit once the pass is over instead of waiting on the pool's idle timer. */
async function closeQueueBackend(): Promise<void> {
  if (queueStoreMode() !== "postgres") return;
  const { closeQueuePool } = await import("../../src/lib/queue-pg/client");
  await closeQueuePool();
}

async function accessToken(): Promise<string> {
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim();
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim();
  const refreshToken = (await getYouTubeUploadRefreshToken())?.trim();
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Needs YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET and a stored YouTube refresh token.");
  }
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  const payload = (await response.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (!response.ok || !payload.access_token) {
    throw new Error("Google refused the stored YouTube refresh token (HTTP " + response.status + (payload.error ? ", " + payload.error : "") + ").");
  }
  return payload.access_token;
}

/**
 * The queue rows that could still spend upload quota, for the reserve calculation.
 *
 * Through the queue backend, not the REST gateway: this is the first statement the pass makes, and on
 * 2026-12-22 it was the one that died on a 402 before anything was read, let alone edited. Registering
 * a Postgres adapter and then calling the REST client here would have changed nothing - the fix and the
 * statement it was meant to fix have to be the same statement.
 */
async function queuedUploadRows(): Promise<QueuedUploadRow[]> {
  return queueRequest<QueuedUploadRow[]>(
    "/rest/v1/social_publish_queue?status=in.(queued,processing)&target_platforms=cs.%7Byoutube%7D&select=id,status,scheduled_at,published_at,metadata&limit=200",
  );
}

async function channelVideoIds(token: string): Promise<string[]> {
  const channel = (await (
    await fetch(`https://www.googleapis.com/youtube/v3/channels?part=contentDetails&id=${CHANNEL_ID}`, {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    })
  ).json()) as { items?: Array<{ contentDetails?: { relatedPlaylists?: { uploads?: string } } }> };
  const uploads = channel.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) throw new Error("The channel has no uploads playlist; is the stored grant still valid?");
  const ids: string[] = [];
  let pageToken = "";
  do {
    const url = new URL("https://www.googleapis.com/youtube/v3/playlistItems");
    url.searchParams.set("part", "contentDetails");
    url.searchParams.set("maxResults", String(LIST_BATCH_SIZE));
    url.searchParams.set("playlistId", uploads);
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const response = await fetch(url, { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
    const payload = (await response.json().catch(() => ({}))) as {
      items?: Array<{ contentDetails?: { videoId?: string } }>;
      nextPageToken?: string;
    };
    if (!response.ok) throw new Error("playlistItems failed (HTTP " + response.status + ")");
    for (const item of payload.items ?? []) if (item.contentDetails?.videoId) ids.push(item.contentDetails.videoId);
    pageToken = payload.nextPageToken ?? "";
  } while (pageToken);
  return ids;
}

async function videosByIds(token: string, ids: string[]): Promise<Video[]> {
  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "snippet,statistics");
  url.searchParams.set("id", ids.join(","));
  url.searchParams.set("maxResults", String(LIST_BATCH_SIZE));
  const response = await fetch(url, { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
  const payload = (await response.json().catch(() => ({}))) as { items?: Video[]; error?: unknown };
  if (!response.ok) throw new Error("videos.list failed (HTTP " + response.status + "): " + JSON.stringify(payload.error ?? {}).slice(0, 300));
  return Array.isArray(payload.items) ? payload.items : [];
}

/**
 * Records the description as it was read, before the call that overwrites it.
 *
 * Synchronous on purpose: an append that is still in flight when the update lands is not a record of
 * anything. If this throws, the edit has not happened yet and the run should stop rather than edit
 * something it cannot account for.
 */
function recordBeforeEdit(
  summary: Summary,
  entry: { id: string; title: string; before: string; after: string },
): void {
  if (!CAPTURE_PATH) return;
  appendFileSync(CAPTURE_PATH, `${JSON.stringify({ ...entry, at: new Date().toISOString() })}\n`);
  summary.captured += 1;
}

async function updateDescription(token: string, video: Video, description: string) {
  const snippet = video.snippet ?? {};
  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "snippet");
  const response = await fetch(url, {
    method: "PUT",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({
      id: video.id,
      // Everything but the description travels back unchanged. A videos.update
      // replaces the whole snippet, so dropping tags or the category here would
      // quietly strip them from 860 videos.
      snippet: {
        title: snippet.title,
        description,
        categoryId: (snippet as { categoryId?: string }).categoryId,
        ...(Array.isArray((snippet as { tags?: string[] }).tags) && (snippet as { tags?: string[] }).tags!.length > 0
          ? { tags: (snippet as { tags?: string[] }).tags }
          : {}),
        ...((snippet as { defaultLanguage?: string }).defaultLanguage
          ? { defaultLanguage: (snippet as { defaultLanguage?: string }).defaultLanguage }
          : {}),
        ...((snippet as { defaultAudioLanguage?: string }).defaultAudioLanguage
          ? { defaultAudioLanguage: (snippet as { defaultAudioLanguage?: string }).defaultAudioLanguage }
          : {}),
      },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  const payload = (await response.json().catch(() => ({}))) as { error?: { message?: string; errors?: Array<{ reason?: string; message?: string }> } };
  const reason = payload.error?.errors?.[0]?.reason ?? payload.error?.errors?.[0]?.message ?? payload.error?.message ?? "";
  return { ok: response.ok, status: response.status, reason: reason.slice(0, 160) };
}

async function main(): Promise<Summary> {
  await installQueueBackend();
  const canonicalOrigin = canonicalPublicOrigin();
  // The mode must be stated. It used to be an inverted flag - absence of REPAIR_LINK_DRY_RUN meant a
  // LIVE repair - so a forgotten variable spent real quota on the channel, and the wake prompt that
  // drove this job said "the real run with REPAIR_LINK_DRY_RUN=false" while the code read the absence
  // as live. A rehearsal must never be the thing you get by forgetting something.
  const legacyFlag = (process.env.REPAIR_LINK_DRY_RUN ?? "").trim();
  if (legacyFlag) {
    throw new Error(
      "REPAIR_LINK_DRY_RUN is retired and must not be set (it was ".concat(legacyFlag, "). Set REPAIR_LINK_MODE=dry for a rehearsal or REPAIR_LINK_MODE=live to repair."),
    );
  }
  const mode = (process.env.REPAIR_LINK_MODE ?? "").trim().toLowerCase();
  if (mode !== "dry" && mode !== "live") {
    throw new Error(
      'REPAIR_LINK_MODE must be stated as "dry" (rehearse, change nothing) or "live" (repair). ' +
        "It is required because the old flag read a missing variable as a live repair.",
    );
  }
  const dryRun = mode === "dry";
  const quotaBudget = quotaBudgetForRun();
  const pendingUploads = await queuedUploadRows();
  const reserve = reserveForUploads(pendingUploads, new Date());
  const reservedForUploads = reserve.reservedForUploads;
  const spendable = Math.max(0, quotaBudget - reservedForUploads);
  // Two independent bounds: what the quota allows, and what one run may touch. Whichever is smaller
  // stops the run, and the summary reports both so a short run can be read without guessing which.
  const maxUpdates = Math.min(Math.floor(spendable / UPDATE_QUOTA_UNITS), REPAIR_EDITS_PER_RUN);

  const summary: Summary = {
    dryRun,
    canonicalOrigin,
    channelVideos: 0,
    candidates: 0,
    repaired: 0,
    skippedNonLinkChange: [],
    refused: [],
    failed: [],
    remaining: 0,
    quotaSpent: 0,
    quotaBudget,
    editCap: REPAIR_EDITS_PER_RUN,
    reservedForUploads,
    pendingUploads: reserve.seen,
    uploadsReservingQuota: reserve.reserving,
    quotaDayEndsAt: reserve.quotaDayEndsAt,
    uploadsNotReserved: reserve.ignored,
    samples: [],
    repairedIds: [],
    repairedSamples: [],
    capturePath: CAPTURE_PATH,
    captured: 0,
    wouldLoseLinks: 0,
    lostLinkSamples: [],
  };

  if (maxUpdates === 0) {
    // Standing down used to return here, before the channel was listed, so the run printed
    // candidates: 0 and the backlog read as empty when it was 635. A pass that cannot spend must
    // still say what is waiting.
    console.log(
      "[repair-channel-links] No quota left after reserving uploads; measuring the backlog without repairing:",
      JSON.stringify({ reservedForUploads, quotaBudget }),
    );
  }

  // Truncated at the start, not appended to: a run must not inherit the previous run's lines and
  // read as having captured something it never saw.
  if (CAPTURE_PATH) writeFileSync(CAPTURE_PATH, "");

  const token = await accessToken();
  const ids = await channelVideoIds(token);
  summary.channelVideos = ids.length;

  const videos: Video[] = [];
  for (let offset = 0; offset < ids.length; offset += LIST_BATCH_SIZE) {
    const batch = ids.slice(offset, offset + LIST_BATCH_SIZE);
    videos.push(...(await videosByIds(token, batch)));
    summary.quotaSpent += 1;
  }

  const retired = RETIRED_PUBLIC_HOSTS[0];
  // A candidate is a description the repair WOULD CHANGE, not a description that mentions the origin
  // twice. The old filter counted the Android app-download line as a second canonical link, and the
  // repair then correctly declined to touch it, so on 2026-12-20 the backlog read 820 when 637 were
  // real and 181 were films with nothing to fix. Asking the repair itself removes that class by
  // construction and cannot drift from it again.
  const repairable = videos
    .map((video) => ({
      video,
      repair: repairPublishedDescription({ description: video.snippet?.description ?? "", canonicalOrigin }),
    }))
    // Changed is not enough: the repair also trims and collapses blank lines, so a description that
    // differs only in whitespace would count as work and cost 50 units to rewrite for nothing. A
    // candidate is a description where the repair replaced a retired host or removed a duplicate
    // link, which is what "broken caption" means.
    .filter((entry) => entry.repair.hostReplacements > 0 || entry.repair.duplicateLinksRemoved > 0);
  const candidates = repairable
    .map((entry) => entry.video)
    .sort((a, b) => Number(b.statistics?.viewCount ?? 0) - Number(a.statistics?.viewCount ?? 0));
  summary.candidates = candidates.length;
  summary.remaining = candidates.length;
  const retiredCandidates = candidates.filter((video) => (video.snippet?.description ?? "").includes(retired)).length;
  // The shape of the LIST, not only of the repairable part. A total has twice been unreadable here - 635
  // became 820 with fifteen new uploads and nobody could say what the other 183 were - so the rehearsal
  // counts every description it listed into the classes the rules have actually used. `appLinkOnly` is the
  // class the rejected per-origin rule called a candidate: more than one line carries our own origin and
  // nothing repeats, which is not a defect. A rehearsal that prints only a total is a number, not a finding.
  const classCounts = { listed: videos.length, flagged: 0, retiredHost: 0, exactDuplicate: 0, appLinkOnly: 0 };
  for (const video of videos) {
    const shape = classifyDescriptionLinks(video.snippet?.description ?? "", canonicalOrigin);
    if (shape.retiredHost) classCounts.retiredHost += 1;
    if (shape.exactDuplicate) classCounts.exactDuplicate += 1;
    if (!shape.retiredHost && !shape.exactDuplicate && shape.canonicalLines > 1) classCounts.appLinkOnly += 1;
    if (shape.retiredHost || shape.exactDuplicate || shape.canonicalLines > 1) classCounts.flagged += 1;
  }
  console.log(
    "[repair-channel-links] candidates by class: " +
      JSON.stringify({ ...classCounts, repairable: candidates.length, retiredHostRepairable: retiredCandidates, otherRepairable: candidates.length - retiredCandidates }),
  );

  for (const video of candidates) {
    // A rehearsal spends no update quota, so it reads every candidate and reports what a real run
    // would do. Only a live run is bounded by the budget it computed.
    if (!dryRun && summary.repaired >= maxUpdates) break;
    // The listing calls above spend units too, and they are not free: stop before the next edit would
    // take the run past its own budget, so the guard bounds what is actually spent rather than only
    // what is repaired. A rehearsal is exempt for the same reason as the line above.
    if (!dryRun && summary.quotaSpent + UPDATE_QUOTA_UNITS > quotaBudget) break;
    const current = video.snippet?.description ?? "";
    const repair = repairPublishedDescription({ description: current, canonicalOrigin });
    if (!repair.changed) continue;
    const change = describeChange({ before: current, after: repair.description, canonicalOrigin });
    if (!change.linkOnly) {
      summary.skippedNonLinkChange.push({ id: video.id, unexplained: change.unexplained.length });
      continue;
    }
    // Written before the branch, so a rehearsal records what it WOULD have overwritten and a live run
    // records what it is about to. Either way the line exists before the description changes.
    recordBeforeEdit(summary, {
      id: video.id,
      title: (video.snippet?.title ?? "").slice(0, 80),
      before: current,
      after: repair.description,
    });
    if (dryRun) {
      summary.repaired += 1;
      // A rehearsal is only worth reading if it shows the words. The first twenty are printed so a
      // person can check the before and after before six hundred videos are touched: there is no
      // undo for a bulk description edit.
      // A URL is lost only when its PATH is gone. A retired host being replaced by the canonical
      // one is the repair working, not a loss, and counting it would report 637 losses on a run
      // that removed nothing a reader needs.
      const pathOf = (u: string) => u.replace(/^https?:\/\/[^/]+/u, "");
      const beforeUrls = current.match(/https?:\/\/[^\s]+/gu) ?? [];
      const afterPaths = new Set((repair.description.match(/https?:\/\/[^\s]+/gu) ?? []).map(pathOf));
      const lost = beforeUrls.filter((u) => !afterPaths.has(pathOf(u)));
      if (lost.length > 0) {
        summary.wouldLoseLinks += 1;
        if (summary.lostLinkSamples.length < 5) summary.lostLinkSamples.push({ id: video.id, lost });
      }
      if (summary.samples.length < 20) {
        summary.samples.push({
          id: video.id,
          title: (video.snippet?.title ?? "").slice(0, 80),
          before: current,
          after: repair.description,
        });
      }
      continue;
    }
    const result = await updateDescription(token, video, repair.description);
    summary.quotaSpent += UPDATE_QUOTA_UNITS;
    if (result.ok) {
      summary.repaired += 1;
      summary.remaining -= 1;
      summary.repairedIds.push(video.id);
      if (summary.repairedSamples.length < 5) {
        summary.repairedSamples.push({
          id: video.id,
          title: (video.snippet?.title ?? "").slice(0, 80),
          before: current,
          after: repair.description,
        });
      }
      continue;
    }
    // 403/404 is the channel telling us it will not be edited: private, deleted,
    // or not ours to change. Counted, never silently skipped.
    if (result.status === 403 || result.status === 404) {
      summary.refused.push({ id: video.id, status: result.status, reason: result.reason });
    } else {
      summary.failed.push({ id: video.id, status: result.status, reason: result.reason });
    }
    summary.remaining -= 1;
  }

  console.log("[repair-channel-links]", JSON.stringify(summary));
  return summary;
}

main()
  .then(async (summary) => {
    await closeQueueBackend();
    return summary;
  })
  .catch(async (error) => {
    await closeQueueBackend();
    console.error("[repair-channel-links] Failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
