/**
 * Placing a finished studio episode on the publish queue.
 *
 * An episode that reached `ready` has a film and nothing that could publish it. The only studio
 * action generates an episode (`generateSeriesEpisodeAction`), and the only path that put a film in
 * the social queue was the manual-episode route - which refuses any film it cannot match to a
 * clay-series manifest under `scripts/clay-series/manifests/`, keyed by the film's sha256. None of
 * the Manus prophet films has such a manifest: they were cut outside the clay pipeline, and
 * inventing 71 manifests to satisfy a check that never ran would be fabricating evidence. So this
 * module is the placement path for a studio episode, and it carries the episode's own sources - its
 * scenario's citation and the quran.com references - in place of a manifest.
 *
 * What a press does, and does not do: it writes one `social_publish_queue` row for one episode. It
 * does not upload, publish, or touch a channel. The publisher claims the row at the slot the
 * schedule gives it, which is what keeps quota, rate limits, the purge lock and the retry accounting
 * in the one place they already live.
 *
 * Everything here is pure except `placeStudioEpisodeForPublish` and `resolveStudioEpisodeSlot`,
 * which take the admin request function as an argument so the rules can be exercised without a
 * database.
 */

import { assertCloudinaryVideoUrl } from "@/features/videos/services/video-media-url";
import { defaultTargetPlatformsFor, type FilmFormat } from "@/features/social/services/social-target-platform-defaults";
import {
  resolveNextVideoPublishAt,
  type VideoPublishScheduleRow,
  type VideoPublishSlot,
} from "@/features/social/services/video-publishing-schedule";
import { loadVideoPublishSlots } from "@/features/social/services/video-publish-slots";

/**
 * The content type a studio episode publishes as.
 *
 * It ends in `_video`, so every existing reader treats it as a film: the publisher's selection gate,
 * the format resolution, the YouTube audience disclosure and the queue's own slot matcher. It is not
 * `clay_video`, because it is not a clay film and nothing may look for a clay manifest on it.
 */
export const STUDIO_EPISODE_CONTENT_TYPE = "studio_video";

/**
 * The films this path places are vertical. Measured, not assumed: ep01 of the Manus set is
 * 720x1280 (ffprobe, 29 Dec 2026), and the whole set came out of one Manus run at that size. The
 * format decides the target set - a vertical film reaches Reels, a landscape one the page - so it is
 * written on the row as a declaration the publisher can read back.
 */
export const STUDIO_EPISODE_FORMAT: FilmFormat = "vertical";

/** The metadata key this placement writes, and the only one the panel reads to know a row exists. */
export const STUDIO_EPISODE_PLACEMENT_KEY = "studioEpisode";

/**
 * The template version a placed film declares. A studio episode is not a template render, and this
 * string says so where the writer would otherwise claim one.
 */
export const STUDIO_EPISODE_TEMPLATE_VERSION = "studio-episode-manual-v1";

const MAX_TITLE_LENGTH = 200;
/** YouTube refuses a title over 100 characters; a longer one is refused here, not at the upload. */
const MAX_PUBLISH_TITLE_LENGTH = 100;
const MAX_DESCRIPTION_LENGTH = 5000;
const MAX_DURATION_SECONDS = 60 * 60;
const MIN_DURATION_SECONDS = 1;
const SHA256 = /^[a-f0-9]{64}$/;

export class StudioEpisodePlacementError extends Error {
  readonly reason: string;
  constructor(reason: string, message: string) {
    super(message);
    this.name = "StudioEpisodePlacementError";
    this.reason = reason;
  }
}

export type StudioEpisodeTargets = ("youtube" | "facebook" | "facebook_reels")[];

/** The platforms a studio episode reaches: the film is vertical, so YouTube and Reels. */
export function studioEpisodeTargets(): StudioEpisodeTargets {
  const targets = defaultTargetPlatformsFor(STUDIO_EPISODE_CONTENT_TYPE, null, STUDIO_EPISODE_FORMAT);
  return targets as StudioEpisodeTargets;
}

/**
 * The row's idempotency key: one episode, one row, for as long as the queue keeps it.
 *
 * It does not include the generation request, because the request is created by the same press and
 * the key has to be computable before it exists. A second press finds the row this key wrote and
 * reports it rather than queueing a second copy of the film - including after the first has
 * published, because publishing the same episode twice is the thing this key exists to prevent.
 */
export function studioEpisodeAutomationKey(episodeId: string): string {
  return "studio-episode:" + episodeId + ":" + studioEpisodeTargets().slice().sort().join("+");
}

export type StudioEpisodeFilm = {
  id: string;
  title: string;
  /** The master the publisher will upload. */
  videoUrl: string | null;
  durationSeconds: number | null;
  /** The sha256 the import lane measured from the release bytes, when it recorded one. */
  sha256: string | null;
  sourceCitation: string | null;
  hashtags: string | null;
  /** True once the catalog row is live on the site. A placed film does not have to be live. */
  published: boolean;
};

export type StudioEpisodePlacement = {
  episode: {
    id: string;
    partNumber: number;
    episodeNumber: number;
    status: string;
    scenarioId: string | null;
    videoId: string | null;
    /** The generation request this episode already points at, if a previous press made one. */
    requestId: string | null;
  };
  series: { id: string; slug: string; nameAr: string };
  scenario: { id: string; title: string; body: string | null } | null;
  film: StudioEpisodeFilm | null;
  /** Who pressed, and when. A person's name, never "auto" or "system". */
  placedBy: string;
  placedAt: string;
  /** Null means "let the schedule decide", which is what the caller does by allocating a slot. */
  scheduledAt?: string | null;
  /** The generation request the queue row points at. Created by the caller when it is null. */
  requestId?: string | null;
  targets?: StudioEpisodeTargets;
};

export type StudioEpisodeQueueRow = {
  content_type: string;
  content_id: string | null;
  title: string;
  body: string;
  video_url: string;
  target_platforms: StudioEpisodeTargets;
  status: "queued";
  scheduled_at: string | null;
  metadata: Record<string, unknown>;
  automation_key: string;
};

function requireText(value: unknown, field: string, max: number): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) {
    throw new StudioEpisodePlacementError(field + "_missing", "The placement is missing " + field + ".");
  }
  if (text.length > max) {
    throw new StudioEpisodePlacementError(field + "_too_long", field + " is longer than " + max + " characters.");
  }
  return text;
}

/**
 * The section of a scenario body under one markdown heading, without the heading.
 *
 * The scripts in `content/studio/series/` carry a `## الوصف المنشور` section: the caption the
 * episode was written to be published with, sources and hashtags included. Using it is the whole
 * point of placing a studio episode rather than a nameless film - the words were written for this
 * film, and nobody has to type them again here.
 */
export function sectionOf(body: string | null | undefined, heading: string): string | null {
  const text = String(body ?? "").replace(/\r\n/gu, "\n");
  if (!text.trim()) return null;
  const lines = text.split("\n");
  const wanted = heading.trim();
  const start = lines.findIndex((line) => {
    const match = /^##\s+(.+?)\s*$/u.exec(line);
    return match ? match[1].trim() === wanted : false;
  });
  if (start < 0) return null;
  const rest: string[] = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^##\s+/u.test(lines[index])) break;
    rest.push(lines[index]);
  }
  const section = rest.join("\n").trim();
  return section ? section : null;
}

/** Every quran.com reference the script carries, in the order it carries them. */
export function sourceLinksOf(body: string | null | undefined): string[] {
  const text = String(body ?? "");
  const links = text.match(/https:\/\/quran\.com\/[A-Za-z0-9/#?&._=-]+/gu) ?? [];
  return [...new Set(links.map((link) => link.replace(/[.,؛]+$/u, "")))];
}

/**
 * The caption the film goes out with: the episode's own published description when the script has
 * one, and a caption built from what the row does know when it does not.
 *
 * A caption is never invented silently. The fallback names the series, the episode and the citation
 * the episode's spec carries, so a film whose script has no published-description section still goes
 * out with its sources rather than with nothing.
 */
export function studioEpisodeCaption(input: {
  title: string;
  seriesNameAr: string;
  partNumber: number;
  episodeNumber: number;
  scenarioBody: string | null;
  sourceCitation: string | null;
  hashtags: string | null;
}): string {
  const written = sectionOf(input.scenarioBody, "الوصف المنشور");
  if (written) return written.slice(0, MAX_DESCRIPTION_LENGTH);

  const parts: string[] = [input.title];
  parts.push("سلسلة «" + input.seriesNameAr + "» — الحلقة " + input.episodeNumber + ".");
  if (input.sourceCitation) parts.push("المصادر: " + input.sourceCitation);
  if (input.hashtags) parts.push(input.hashtags);
  return parts.join("\n\n").slice(0, MAX_DESCRIPTION_LENGTH);
}

/**
 * The queue row for one finished episode, or a refusal.
 *
 * Refused rather than repaired, because every refusal here is a case where writing the row would
 * put something on the channel that the library does not actually hold: an episode with no film, a
 * film with no playable master, a film whose bytes were never measured, an episode with no script
 * and so no sources to carry.
 */
export function buildStudioEpisodeQueueRow(placement: StudioEpisodePlacement): StudioEpisodeQueueRow {
  const { episode, series, film } = placement;

  if (episode.status !== "ready") {
    throw new StudioEpisodePlacementError(
      "episode_not_ready",
      "The episode is at «" + episode.status + "», not «ready»: there is no finished film to place.",
    );
  }
  if (!episode.videoId || !film) {
    throw new StudioEpisodePlacementError(
      "episode_has_no_film",
      "The episode has no film attached, so there is nothing to publish.",
    );
  }

  const videoUrl = requireText(film.videoUrl, "film_url", 2000);
  try {
    assertCloudinaryVideoUrl(videoUrl, "A studio episode");
  } catch {
    throw new StudioEpisodePlacementError(
      "film_url_not_publishable",
      "The publisher only uploads media from the project's Cloudinary host or its own media release, over HTTPS.",
    );
  }

  const sha256 = String(film.sha256 ?? "").trim().toLowerCase();
  if (!SHA256.test(sha256)) {
    throw new StudioEpisodePlacementError(
      "film_sha256_missing",
      "The film's bytes were never measured, so the row cannot say which film it is placing.",
    );
  }

  const durationSeconds = Number(film.durationSeconds);
  if (!Number.isFinite(durationSeconds) || durationSeconds < MIN_DURATION_SECONDS || durationSeconds > MAX_DURATION_SECONDS) {
    throw new StudioEpisodePlacementError(
      "duration_invalid",
      "The film's duration is outside the range a queue row accepts.",
    );
  }

  if (!placement.scenario) {
    throw new StudioEpisodePlacementError(
      "scenario_missing",
      "The episode has no scenario, so it carries no title and no sources.",
    );
  }

  const title = requireText(film.title || placement.scenario.title, "title", MAX_TITLE_LENGTH);
  if (title.length > MAX_PUBLISH_TITLE_LENGTH) {
    throw new StudioEpisodePlacementError(
      "title_too_long",
      "The film's title is longer than the " + MAX_PUBLISH_TITLE_LENGTH + " characters YouTube accepts.",
    );
  }

  const placedBy = requireText(placement.placedBy, "placed_by", 120);
  if (/^(auto|system|default|any|all|\*)$/i.test(placedBy)) {
    throw new StudioEpisodePlacementError("placed_by_not_a_person", "The placement must name the person who pressed it.");
  }
  const placedAt = requireText(placement.placedAt, "placed_at", 40);
  if (!Number.isFinite(Date.parse(placedAt))) {
    throw new StudioEpisodePlacementError("placed_at_invalid", "The placement time is not a date.");
  }

  const sourceCitation = typeof film.sourceCitation === "string" ? film.sourceCitation.trim() : "";
  const sourceLinks = sourceLinksOf(placement.scenario.body);
  if (!sourceCitation && sourceLinks.length === 0) {
    throw new StudioEpisodePlacementError(
      "sources_missing",
      "Neither the film nor its script names a source, and a prophet story is not published without one.",
    );
  }

  const caption = studioEpisodeCaption({
    title,
    seriesNameAr: series.nameAr,
    partNumber: episode.partNumber,
    episodeNumber: episode.episodeNumber,
    scenarioBody: placement.scenario.body,
    sourceCitation: sourceCitation || null,
    hashtags: film.hashtags,
  });

  const targets = placement.targets ?? studioEpisodeTargets();
  if (targets.length === 0) {
    throw new StudioEpisodePlacementError("targets_missing", "The placement names no platform to publish to.");
  }

  const scheduledAt = placement.scheduledAt ?? null;
  if (scheduledAt !== null && !Number.isFinite(Date.parse(scheduledAt))) {
    throw new StudioEpisodePlacementError("scheduled_at_invalid", "The scheduled time is not a date.");
  }

  const requestId = typeof placement.requestId === "string" && placement.requestId.trim() ? placement.requestId.trim() : null;
  const automationKey = studioEpisodeAutomationKey(episode.id);

  return {
    content_type: STUDIO_EPISODE_CONTENT_TYPE,
    content_id: requestId,
    title,
    body: caption,
    video_url: videoUrl,
    target_platforms: targets,
    status: "queued",
    scheduled_at: scheduledAt,
    metadata: {
      automationKey,
      placement: "studio-episode",
      audience: "general",
      platformAudience: "general",
      videoFormat: STUDIO_EPISODE_FORMAT,
      aspectRatio: "9:16",
      authBlocked: false,
      attempts: 0,
      maxAttempts: 5,
      nextRetryAt: null,
      // The film's own bytes are its identity. The publisher's duplicate-source check compares this
      // against what it published last, so the same film cannot go out twice from two rows.
      sourceHash: sha256,
      [STUDIO_EPISODE_PLACEMENT_KEY]: {
        episodeId: episode.id,
        seriesId: series.id,
        seriesSlug: series.slug,
        seriesNameAr: series.nameAr,
        partNumber: episode.partNumber,
        episodeNumber: episode.episodeNumber,
        scenarioId: placement.scenario.id,
        videoId: film.id,
        filmTitle: title,
        filmSha256: sha256,
        durationSeconds: Math.round(durationSeconds),
        sourceCitation: sourceCitation || null,
        sourceLinks,
        placedBy,
        placedAt,
      },
    },
    automation_key: automationKey,
  };
}

export type AdminRequestFn = <T>(path: string, init?: RequestInit) => Promise<T | null>;

/**
 * The first publish slot the schedule offers this row, or null when the next 60 days hold none.
 *
 * The allocation is the publisher's own (`resolveNextVideoPublishAt`), read against the same table
 * the control centre edits and the same queue the publisher claims from. That is what makes the
 * press a placement rather than a publish: the film takes a place in the schedule, next to whatever
 * else is queued, and the scheduler decides when that place arrives.
 */
export async function resolveStudioEpisodeSlot(input: {
  targets: readonly string[];
  request: AdminRequestFn;
  now?: Date;
}): Promise<string | null> {
  const slots: VideoPublishSlot[] = await loadVideoPublishSlots(
    (path) => input.request<unknown>(path, { method: "GET" }),
  );
  const now = input.now ?? new Date();
  const cutoff = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000).toISOString();
  const rows = await input.request<VideoPublishScheduleRow[]>(
    "/rest/v1/social_publish_queue?content_type=like.*_video&status=in.(queued,partial,processing,published)&created_at=gte." +
      encodeURIComponent(cutoff) +
      "&select=id,status,target_platforms,scheduled_at,published_at,created_at&order=created_at.desc&limit=1000",
  );
  return resolveNextVideoPublishAt({
    now,
    rows: Array.isArray(rows) ? rows : [],
    targetPlatforms: [...input.targets],
    slots,
    minimumLeadMinutes: 15,
    searchDays: 60,
  });
}

export type StudioEpisodePlacementResult = {
  status: "queued" | "already_queued";
  queueRowId: string | null;
  scheduledAt: string | null;
  targets: StudioEpisodeTargets;
  /** True when this press created the generation request the row points at. */
  requestCreated: boolean;
};

type ExistingRow = { id: string; status: string | null; scheduled_at: string | null };

/**
 * Write the queue row, or report the one that is already there.
 *
 * The order matters. The row is looked up by its automation key before anything else is written, so
 * a second press - a retry, a double click, a refresh - costs one read and creates no request, no
 * row and no second copy of the film. The generation request is created only by the press that is
 * about to insert the row, and the request id is written back on the episode so a later read can see
 * which request this episode belongs to.
 */
export async function placeStudioEpisodeForPublish(
  placement: StudioEpisodePlacement,
  adminRequest: AdminRequestFn,
  ensureRequest: (placement: StudioEpisodePlacement, row: StudioEpisodeQueueRow) => Promise<string | null>,
  resolveSlot: (row: StudioEpisodeQueueRow) => Promise<string | null>,
): Promise<StudioEpisodePlacementResult> {
  const row = buildStudioEpisodeQueueRow(placement);

  const existing = await adminRequest<ExistingRow[]>(
    "/rest/v1/social_publish_queue?automation_key=eq." + encodeURIComponent(row.automation_key) + "&select=id,status,scheduled_at&limit=1",
  );
  if (!Array.isArray(existing)) {
    throw new StudioEpisodePlacementError("queue_lookup_failed", "The social queue could not be read, so nothing was written.");
  }
  if (existing.length > 0 && existing[0]?.id) {
    return {
      status: "already_queued",
      queueRowId: existing[0].id,
      scheduledAt: existing[0].scheduled_at ?? null,
      targets: row.target_platforms,
      requestCreated: false,
    };
  }

  let requestCreated = false;
  if (!row.content_id) {
    const requestId = await ensureRequest(placement, row);
    if (!requestId) {
      throw new StudioEpisodePlacementError(
        "generation_request_unconfirmed",
        "The film's generation request row was not confirmed, so the queue row cannot point at it.",
      );
    }
    row.content_id = requestId;
    requestCreated = true;
  }

  // The slot is allocated after the request, because a row that cannot be queued must not spend a
  // slot. A schedule that offers nothing in 60 days is a refusal, not a row with no time on it.
  const scheduledAt = row.scheduled_at ?? (await resolveSlot(row));
  if (!scheduledAt) {
    throw new StudioEpisodePlacementError(
      "no_publish_slot",
      "The publish schedule offers no free slot in the next 60 days for these platforms.",
    );
  }
  row.scheduled_at = scheduledAt;

  const inserted = await adminRequest<ExistingRow[]>("/rest/v1/social_publish_queue", {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify(row),
  });
  if (!Array.isArray(inserted) || inserted.length !== 1 || !inserted[0]?.id) {
    // A concurrent press can lose the race on the automation-key unique index. That is the same
    // answer as finding the row: the film is placed, once, by whichever press won.
    const raced = await adminRequest<ExistingRow[]>(
      "/rest/v1/social_publish_queue?automation_key=eq." + encodeURIComponent(row.automation_key) + "&select=id,status,scheduled_at&limit=1",
    );
    if (Array.isArray(raced) && raced[0]?.id) {
      return {
        status: "already_queued",
        queueRowId: raced[0].id,
        scheduledAt: raced[0].scheduled_at ?? scheduledAt,
        targets: row.target_platforms,
        requestCreated,
      };
    }
    throw new StudioEpisodePlacementError("queue_insert_unconfirmed", "The queue row was not confirmed, so the film is not placed.");
  }

  return {
    status: "queued",
    queueRowId: inserted[0].id,
    scheduledAt,
    targets: row.target_platforms,
    requestCreated,
  };
}
