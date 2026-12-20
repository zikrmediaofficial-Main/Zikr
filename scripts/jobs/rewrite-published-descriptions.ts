/**
 * Puts the caption standard onto descriptions that are already published on YouTube.
 *
 * Two changes, both of them text-only:
 *   1. remove the labelled affiliate block ("رابط إعلاني خارجي…" + hashtags + the shortener URL)
 *   2. append the app download line, in the wording the channel has already published
 *
 * Measured on 2026-12-20 across the channel's 89 distinct public videos: 24 carried the block,
 * 88 carried no app line. The block was the owner's own, from before, and he stopped using it;
 * nothing published after 9 November carries it, so this repairs a frozen residue.
 *
 * The video ids come from the store, not from a list pasted into the run: the job reads published
 * rows from social_publish_queue and takes each row's own YouTube remote id, so it finds every body
 * the queue knows about rather than whatever a tab listing shows.
 *
 * One class cannot be found that way: a live body whose queue row no longer exists. Those ids are
 * supplied through EXTRA_VIDEO_IDS, and they are supplied only after a dry run has named them,
 * because the dry run reports which measured bodies the queue did not return. An id from that
 * input is still read live and rewritten by the same rule; it simply has no row to record the
 * previous description on, and the summary says so.
 *
 * Safety, in the order it matters:
 *   - dry run by default; `--apply` writes, and the workflow additionally requires a typed word
 *   - each video's snippet is read first and every field it carries (title, categoryId, tags) is
 *     sent back unchanged; only `description` differs. A snippet update that sends fields it did
 *     not read is how descriptions and tags get silently rewritten.
 *   - idempotent: the rule is a fixed point, so a second run changes nothing
 *   - fail-fast: the first write that fails stops the run and is reported, rather than the run
 *     continuing and reporting success
 *   - every write records the previous description on the row, so a revert is a data change
 *
 * YouTube charges 50 quota units per videos.update out of a 10,000 daily budget that uploads also
 * draw on, so the run is bounded by `limit` and stops cleanly when Google reports quotaExceeded.
 */
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { getYouTubeUploadRefreshToken } from "../../src/features/social/services/youtube-oauth-credentials";
import {
  descriptionRewriteRefusal,
  rewritePublishedDescription,
} from "../../src/features/social/services/published-description-rewrite";

type QueueRow = {
  id: string;
  title: string | null;
  content_type: string | null;
  metadata: Record<string, unknown> | null;
};

type YouTubeSnippet = { title?: string; description?: string; categoryId?: string; tags?: string[] };
type YouTubeVideo = { id: string; snippet?: YouTubeSnippet };

type ChangeKind = "removal" | "addition" | "both";

type Change = {
  rowId: string;
  videoId: string;
  title: string | null;
  contentType: string | null;
  removedAffiliate: boolean;
  addedApp: boolean;
  /** What kind of edit this is, so a reviewer can see the risk profile without reading the diff. */
  kind: ChangeKind;
  beforeLength: number;
  afterLength: number;
  /** False for a body supplied through EXTRA_VIDEO_IDS: no row, so no recorded previous description. */
  hasQueueRow: boolean;
  before: string;
  after: string;
};

type Summary = {
  dryRun: boolean;
  rowsScanned: number;
  videosRead: number;
  unchanged: number;
  wouldUpdate: number;
  updated: number;
  changedByKind: Record<ChangeKind, number>;
  changes: Change[];
  unreadable: Array<{ rowId: string; reason: string }>;
  /** Ids supplied through EXTRA_VIDEO_IDS: live bodies the queue no longer has a row for. */
  extraIds: string[];
  /** Bodies rewritten without a queue row, so there is no previous description recorded on a row. */
  writtenWithoutRow: string[];
};

const LIST_BATCH_SIZE = 50;

function boundedNumber(name: string, fallback: number, min: number, max: number) {
  const raw = (process.env[name] ?? "").trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

/** The YouTube id the publishing worker recorded when it published this row. */
/** Ids that have no queue row, passed explicitly. Anything that is not a video id is refused. */
function extraVideoIds(): string[] {
  const raw = (process.env.EXTRA_VIDEO_IDS ?? "").trim();
  if (!raw) return [];
  const ids = raw.split(/[\s,]+/).filter(Boolean);
  for (const id of ids) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) {
      throw new Error("EXTRA_VIDEO_IDS carries something that is not a YouTube video id: " + JSON.stringify(id));
    }
  }
  return [...new Set(ids)];
}

function remoteYouTubeId(row: QueueRow): string | null {
  const results = row.metadata?.platformResults;
  if (!results || typeof results !== "object") return null;
  const youtube = (results as Record<string, unknown>).youtube;
  if (!youtube || typeof youtube !== "object") return null;
  const remoteId = (youtube as Record<string, unknown>).remoteId;
  return typeof remoteId === "string" && remoteId.trim() ? remoteId.trim() : null;
}

async function youtubeAccessToken(): Promise<string> {
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim();
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim();
  const refreshToken = (await getYouTubeUploadRefreshToken())?.trim();
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      "Rewriting published descriptions needs YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET and a stored YouTube refresh token.",
    );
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
  const payload = (await response.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (!response.ok || !payload.access_token) {
    throw new Error(
      "Google refused the stored YouTube refresh token (HTTP " +
        response.status +
        (payload.error ? ", " + payload.error : "") +
        ").",
    );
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
  const payload = (await response.json().catch(() => ({}))) as { items?: YouTubeVideo[]; error?: unknown };
  if (!response.ok) {
    throw new Error(
      "YouTube videos.list failed (HTTP " + response.status + "): " + JSON.stringify(payload.error ?? {}).slice(0, 300),
    );
  }
  return payload.items ?? [];
}

/**
 * Writes the new description, sending back every snippet field that was read.
 *
 * `snippet` is the only part requested, and the body carries the video's own title, category and
 * tags unchanged. Sending a snippet without them is what empties a video's tags.
 */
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
    const error = new Error(
      "YouTube videos.update failed for " + video.id + " (HTTP " + response.status + "): " + JSON.stringify(payload).slice(0, 300),
    );
    (error as Error & { quotaExceeded?: boolean }).quotaExceeded = quotaExceeded(payload);
    throw error;
  }
}

export async function rewritePublishedDescriptions(options: { apply: boolean; limit?: number }): Promise<Summary> {
  const summary: Summary = {
    dryRun: !options.apply,
    rowsScanned: 0,
    videosRead: 0,
    unchanged: 0,
    wouldUpdate: 0,
    updated: 0,
    changedByKind: { removal: 0, addition: 0, both: 0 },
    changes: [],
    unreadable: [],
    extraIds: [],
    writtenWithoutRow: [],
  };
  const limit = options.limit ?? boundedNumber("DESCRIPTION_REWRITE_LIMIT", 1000, 1, 1000);
  const rows =
    (await supabaseServerAdminRequest<QueueRow[]>(
      "/rest/v1/social_publish_queue?status=eq.published&select=id,title,content_type,metadata&order=created_at.asc&limit=" +
        limit,
    )) ?? [];
  summary.rowsScanned = rows.length;

  const byVideoId = new Map<string, QueueRow>();
  for (const row of rows) {
    const videoId = remoteYouTubeId(row);
    if (!videoId) {
      summary.unreadable.push({ rowId: row.id, reason: "no YouTube remote id on the row" });
      continue;
    }
    byVideoId.set(videoId, row);
  }
  const extras = extraVideoIds();
  summary.extraIds = extras;
  for (const id of extras) {
    if (!byVideoId.has(id)) byVideoId.set(id, { id: "", title: null, content_type: null, metadata: null });
  }
  if (byVideoId.size === 0) return summary;

  const accessToken = await youtubeAccessToken();
  const ids = [...byVideoId.keys()];
  for (let index = 0; index < ids.length; index += LIST_BATCH_SIZE) {
    const batch = ids.slice(index, index + LIST_BATCH_SIZE);
    const videos = await listVideos(accessToken, batch);
    const seen = new Set(videos.map((video) => video.id));
    for (const id of batch) {
      if (!seen.has(id)) {
        summary.unreadable.push({ rowId: byVideoId.get(id)!.id || id, reason: "video " + id + " not returned by YouTube (deleted or private)" });
      }
    }
    for (const video of videos) {
      summary.videosRead += 1;
      const row = byVideoId.get(video.id)!;
      const before = video.snippet?.description ?? "";
      const rewrite = rewritePublishedDescription(before);
      if (rewrite.next === before) {
        summary.unchanged += 1;
        continue;
      }
      const refusal = descriptionRewriteRefusal(rewrite.next);
      if (refusal) {
        // A body this rule would damage is not written, and it is not silently skipped either.
        throw new Error("Refusing to rewrite " + video.id + ": " + refusal);
      }
      const kind: ChangeKind =
        rewrite.removedAffiliate && rewrite.addedApp ? "both" : rewrite.removedAffiliate ? "removal" : "addition";
      const change: Change = {
        rowId: row.id,
        videoId: video.id,
        title: row.title,
        contentType: row.content_type,
        removedAffiliate: rewrite.removedAffiliate,
        addedApp: rewrite.addedApp,
        kind,
        beforeLength: before.length,
        afterLength: rewrite.next.length,
        hasQueueRow: Boolean(row.id),
        before,
        after: rewrite.next,
      };
      summary.changedByKind[kind] += 1;
      summary.changes.push(change);
      summary.wouldUpdate += 1;
      if (!options.apply) continue;
      try {
        await updateDescription(accessToken, video, rewrite.next);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        if ((error as Error & { quotaExceeded?: boolean }).quotaExceeded) {
          throw new Error("YouTube quota is exhausted after " + summary.updated + " writes: " + reason);
        }
        // Fail-fast: the first failed write stops the run, because a half-rewritten channel
        // reported as success is worse than a stopped one.
        throw new Error("Stopped at " + video.id + " after " + summary.updated + " writes: " + reason);
      }
      summary.updated += 1;
      if (!row.id) {
        // Supplied through EXTRA_VIDEO_IDS: there is no row to record the previous description on,
        // so the dry run and this summary are the only record of what it carried.
        summary.writtenWithoutRow.push(video.id);
        continue;
      }
      await supabaseServerAdminRequest("/rest/v1/social_publish_queue?id=eq." + encodeURIComponent(row.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({
          metadata: {
            ...(row.metadata ?? {}),
            descriptionRewrite: {
              appliedAt: new Date().toISOString(),
              platform: "youtube",
              removedAffiliate: rewrite.removedAffiliate,
              addedApp: rewrite.addedApp,
              previousDescription: before,
              appliedDescription: rewrite.next,
            },
          },
        }),
      });
    }
  }
  return summary;
}

const invokedDirectly = process.argv[1]?.endsWith("rewrite-published-descriptions.ts");
if (invokedDirectly) {
  const apply = process.argv.includes("--apply");
  rewritePublishedDescriptions({ apply })
    .then((summary) => {
      // The dry run prints every body it would change, before and after, because reviewing the
      // diffs is what makes the live run safe; a count alone does not. They are grouped by risk
      // rather than by id: a body that changes twice is where the two rules could interfere, and
      // a body with no queue row is the only case whose rollback record is this output.
      const groups: Array<{ heading: string; changes: Change[] }> = [
        {
          heading: "bodies that change twice, removal and addition in one write",
          changes: summary.changes.filter((change) => change.kind === "both"),
        },
        {
          heading: "bodies with no queue row, this output is their only rollback record",
          changes: summary.changes.filter((change) => change.kind !== "both" && !change.hasQueueRow),
        },
        {
          heading: "single-change bodies with a queue row",
          changes: summary.changes.filter((change) => change.kind !== "both" && change.hasQueueRow),
        },
      ];
      for (const group of groups) {
        console.log("== " + group.changes.length + " " + group.heading + " ==");
        for (const change of group.changes) {
          console.log(
            JSON.stringify(
              {
                videoId: change.videoId,
                rowId: change.rowId,
                title: change.title,
                contentType: change.contentType,
                kind: change.kind,
                removedAffiliate: change.removedAffiliate,
                addedApp: change.addedApp,
                beforeLength: change.beforeLength,
                afterLength: change.afterLength,
                hasQueueRow: change.hasQueueRow,
                before: change.before,
                after: change.after,
              },
              null,
              2,
            ),
          );
        }
      }
      const { changes, ...rest } = summary;
      console.log(JSON.stringify({ ...rest, changedBodies: changes.length }, null, 2));
    })
    .catch((error) => {
      console.error("[description-rewrite] failed:", error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
}
