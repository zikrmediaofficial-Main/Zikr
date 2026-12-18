/**
 * Puts the Quran Foundation attribution into descriptions that were published without it.
 *
 * The licence asks for the attribution wherever Quran Foundation content is shared outside
 * the app, and a published video is exactly that. Measured on 2026-12-13: 51 of 65 readable
 * published Quran videos carried no "Quran data provided by Quran Foundation" at all, and 46
 * carried no reciter line in any form. The caption builder is fixed for new rows (#386); this
 * job repairs the ones already on the platform.
 *
 * It is dry-run by default. `--apply` writes. Every write records the previous description in
 * the row's metadata.creditRepair so a revert is a data change rather than a guess, and the
 * job is idempotent: a repaired description already carries the sentence, so the next run
 * skips it.
 *
 * YouTube charges 50 quota units per videos.update, so the run is bounded and stops cleanly on
 * quotaExceeded, the same way refresh-published-links.ts does.
 */
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { getYouTubeUploadRefreshToken } from "../../src/features/social/services/youtube-oauth-credentials";
import { quranReciterArabicNameForCode } from "../../src/features/videos/services/quran-reciter";
import { reciterCodeFromAudioUrl } from "../../src/features/social/services/quran-credit";
import { quranTextCreditAr } from "../../src/features/social/services/quran-text-credit";
import { BUNDLED_QURAN_RECITER, bundledQuranCaptionCredit } from "../../src/features/videos/services/bundled-quran-audio";
import { QURAN_CREDIT_TERMS_URL, verseCaptionCredit } from "../../src/features/social/services/verse-caption";


type QueueRow = {
  id: string;
  title: string | null;
  metadata: Record<string, unknown> | null;
  content_id: string | null;
};

type YouTubeSnippet = { title?: string; description?: string; categoryId?: string; tags?: string[] };
type YouTubeVideo = { id: string; snippet?: YouTubeSnippet };

type Summary = {
  dryRun: boolean;
  rowsScanned: number;
  videosRead: number;
  alreadyCompliant: number;
  wouldUpdate: number;
  updated: number;
  /** Rows this run would write a credit for that names the reciter. */
  namedCount: number;
  /** Rows it would write a credit for that names nobody, because no field can supply a name. */
  unnamedCount: number;
  /** Carries the old false text credit («النص والتلاوة: Quran data provided by Quran Foundation»). */
  carriesFoundationTextCredit: number;
  /** Carries no text credit at all and no false one either: a state nobody has described. */
  carriesNeitherCredit: number;
  unreadable: Array<{ id: string; reason: string }>;
  failed: Array<{ id: string; reason: string }>;
  quotaExceeded: boolean;
};

/**
 * The reciter for a published row, in the order of evidence the caption composer uses.
 *
 * The old code read one field, `metadata.reciter`, and no published row has it - so every
 * repair wrote a credit with no name on it while the answer sat in the row's own audio URL.
 * The order is: what the row declares, then the code recorded when the audio was fetched, then
 * the code the row's own audio URL names. Null only when none of the three can answer, and the
 * caller counts those separately rather than treating them as success.
 */
export function reciterCodeForRow(
  row: Pick<QueueRow, "metadata">,
  content: Record<string, unknown> | null | undefined,
): string | null {
  const declared = typeof row.metadata?.reciter === "string" ? row.metadata.reciter.trim() : "";
  if (declared) return declared;
  const recorded = typeof content?.reciterAudioCode === "string" ? content.reciterAudioCode.trim() : "";
  if (recorded) return recorded;
  const audioUrl = typeof content?.audioUrl === "string" ? content.audioUrl : null;
  return reciterCodeFromAudioUrl(audioUrl);
}

const LIST_BATCH_SIZE = 50;

function boundedNumber(name: string, fallback: number, min: number, max: number) {
  const raw = (process.env[name] ?? "").trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function remoteYouTubeId(row: QueueRow): string | null {
  const results = row.metadata?.platformResults;
  if (!results || typeof results !== "object") return null;
  const youtube = (results as Record<string, unknown>).youtube;
  if (!youtube || typeof youtube !== "object") return null;
  const remoteId = (youtube as Record<string, unknown>).remoteId;
  return typeof remoteId === "string" && remoteId.trim() ? remoteId.trim() : null;
}

/**
 * The block this job appends.
 *
 * The recitation credit depends on whose recording the film plays. A bundled CC0 chapter owes the
 * reciter's own line, not the Quran Foundation one - crediting a party that supplied nothing is the same
 * defect as crediting the text to the wrong party, and a repair that wrote it would put a second false
 * attribution on a video while fixing the first.
 */
export function quranCreditBlock(reciterCode: string | null): string {
  const bundled = reciterCode === BUNDLED_QURAN_RECITER.code;
  const recitation = bundled
    ? bundledQuranCaptionCredit()
    : verseCaptionCredit(quranReciterArabicNameForCode(reciterCode));
  return [recitation, "Terms: " + QURAN_CREDIT_TERMS_URL].join("\n");
}

/**
 * A description needs repair when it does not credit the TEXT, which is the obligation that was missing.
 * Keying this on the Quran Foundation sentence made every bundled film look unrepaired, so a run would
 * have appended a block to all of them and credited their recitation to a party that supplied nothing.
 */
export function descriptionNeedsCredit(description: string | null | undefined): boolean {
  return !(description ?? "").includes(quranTextCreditAr());
}

/**
 * Lines that are a credit or a source citation rather than the video's own words. They are removed before
 * the correct block is written, because this job appends: appending to a description that already carries
 * «النص والتلاوة: Quran data provided by Quran Foundation» would leave the false text attribution in place
 * and add a true one under it, and the video would still credit the text to the wrong party.
 */
const CREDIT_LINE = /^(?:النص والتلاوة|التلاوة|النص من|النص القرآني|النص|تلاوة|المصدر|القارئ|Terms)\s*[:：]/u;

export function withQuranCredit(description: string | null | undefined, reciterCode: string | null): string {
  const kept = (description ?? "")
    .split("\n")
    .filter((line) => !CREDIT_LINE.test(line.trim()))
    .join("\n")
    .trimEnd();
  const block = quranCreditBlock(reciterCode);
  const combined = kept ? kept + "\n\n" + block : block;
  return combined.slice(0, 5000);
}

async function youtubeAccessToken(): Promise<string> {
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim();
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim();
  const refreshToken = (await getYouTubeUploadRefreshToken())?.trim();
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Repairing published descriptions needs YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET and a stored YouTube refresh token.");
  }
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  const payload = await response.json().catch(() => ({})) as { access_token?: string; error?: string };
  if (!response.ok || !payload.access_token) {
    throw new Error("Google refused the stored YouTube refresh token (HTTP " + response.status + (payload.error ? ", " + payload.error : "") + ").");
  }
  return payload.access_token;
}

function quotaExceeded(body: unknown): boolean {
  const text = JSON.stringify(body ?? {});
  return text.includes("quotaExceeded") || text.includes("dailyLimitExceeded");
}

async function listVideos(accessToken: string, ids: string[]): Promise<YouTubeVideo[]> {
  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "snippet");
  url.searchParams.set("id", ids.join(","));
  url.searchParams.set("maxResults", String(LIST_BATCH_SIZE));
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + accessToken },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const payload = await response.json().catch(() => ({})) as { items?: YouTubeVideo[]; error?: unknown };
  if (!response.ok) {
    throw new Error("YouTube videos.list failed (HTTP " + response.status + "): " + JSON.stringify(payload.error ?? {}).slice(0, 300));
  }
  return payload.items ?? [];
}

async function updateDescription(accessToken: string, video: YouTubeVideo, description: string) {
  const snippet = video.snippet ?? {};
  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "snippet");
  const response = await fetch(url, {
    method: "PUT",
    headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
    body: JSON.stringify({
      id: video.id,
      snippet: {
        title: snippet.title,
        description,
        ...(snippet.categoryId ? { categoryId: snippet.categoryId } : {}),
        ...(snippet.tags ? { tags: snippet.tags } : {}),
      },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error("YouTube videos.update failed (HTTP " + response.status + "): " + JSON.stringify(payload).slice(0, 300));
  }
}

export async function repairQuranCreditDescriptions(options: { apply: boolean; limit?: number }): Promise<Summary> {
  const summary: Summary = {
    dryRun: !options.apply,
    rowsScanned: 0,
    videosRead: 0,
    alreadyCompliant: 0,
    wouldUpdate: 0,
    updated: 0,
    namedCount: 0,
    unnamedCount: 0,
    carriesFoundationTextCredit: 0,
    carriesNeitherCredit: 0,
    unreadable: [],
    failed: [],
    quotaExceeded: false,
  };
  const limit = options.limit ?? boundedNumber("QURAN_CREDIT_REPAIR_LIMIT", 60, 1, 500);
  const rows = (await supabaseServerAdminRequest<QueueRow[]>(
    "/rest/v1/social_publish_queue?content_type=eq.quran_video&status=eq.published&select=id,title,metadata,content_id&order=created_at.asc&limit=" + limit,
  )) ?? [];
  summary.rowsScanned = rows.length;

  const byVideoId = new Map<string, QueueRow>();
  for (const row of rows) {
    const videoId = remoteYouTubeId(row);
    if (!videoId) {
      // "Could not read" and "does not need changing" are different answers; keep it separate.
      summary.unreadable.push({ id: row.id, reason: "no YouTube remote id on the row" });
      continue;
    }
    byVideoId.set(videoId, row);
  }
  if (byVideoId.size === 0) return summary;

  // The evidence the credit needs lives on the generation request, not on the queue row: the
  // code recorded at fetch time and the audio URL that names the reciter. Fetch it once for the
  // batch rather than per row.
  const generationByContentId = new Map<string, Record<string, unknown>>();
  const contentIds = [...new Set(rows.map((row) => row.content_id).filter((id): id is string => Boolean(id)))];
  for (let index = 0; index < contentIds.length; index += LIST_BATCH_SIZE) {
    const batch = contentIds.slice(index, index + LIST_BATCH_SIZE);
    const generationRows = (await supabaseServerAdminRequest<Array<{ id: string; content: Record<string, unknown> | null }>>(
      "/rest/v1/video_generation_requests?id=in.(" + batch.map((id) => encodeURIComponent(id)).join(",") + ")&select=id,content",
    )) ?? [];
    for (const generation of generationRows) {
      if (generation.content && typeof generation.content === "object") {
        generationByContentId.set(generation.id, generation.content);
      }
    }
  }

  const accessToken = await youtubeAccessToken();
  const ids = [...byVideoId.keys()];
  for (let index = 0; index < ids.length; index += LIST_BATCH_SIZE) {
    const batch = ids.slice(index, index + LIST_BATCH_SIZE);
    const videos = await listVideos(accessToken, batch);
    const seen = new Set(videos.map((video) => video.id));
    for (const id of batch) {
      if (!seen.has(id)) summary.unreadable.push({ id: byVideoId.get(id)!.id, reason: "video not returned by YouTube (deleted or private)" });
    }
    for (const video of videos) {
      summary.videosRead += 1;
      const row = byVideoId.get(video.id)!;
      const description = video.snippet?.description ?? "";
      if (!descriptionNeedsCredit(description)) {
        summary.alreadyCompliant += 1;
        continue;
      }
      summary.wouldUpdate += 1;
      // What the live description carries today, so a run reports the states rather than only the total.
      if (/النص والتلاوة\s*[:：]/u.test(description)) summary.carriesFoundationTextCredit += 1;
      else if (!/Tanzil/u.test(description)) summary.carriesNeitherCredit += 1;
      const reciter = reciterCodeForRow(row, row.content_id ? generationByContentId.get(row.content_id) : null);
      if (reciter) summary.namedCount += 1;
      else summary.unnamedCount += 1;
      if (!options.apply) continue;
      const next = withQuranCredit(description, reciter);
      try {
        await updateDescription(accessToken, video, next);
        summary.updated += 1;
        await supabaseServerAdminRequest("/rest/v1/social_publish_queue?id=eq." + encodeURIComponent(row.id), {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify({
            metadata: {
              ...(row.metadata ?? {}),
              creditRepair: {
                appliedAt: new Date().toISOString(),
                platform: "youtube",
                previousDescription: description,
                appliedDescription: next,
              },
            },
          }),
        });
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        if (quotaExceeded(reason)) {
          summary.quotaExceeded = true;
          return summary;
        }
        summary.failed.push({ id: row.id, reason });
      }
    }
  }
  return summary;
}

const invokedDirectly = process.argv[1]?.endsWith("repair-quran-credit-descriptions.ts");
if (invokedDirectly) {
  const apply = process.argv.includes("--apply");
  repairQuranCreditDescriptions({ apply })
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
    })
    .catch((error) => {
      console.error("[quran-credit-repair] failed:", error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
}
