/**
 * Placing a handmade film and queueing it are one act.
 *
 * The clay series is not rendered by the factory worker. Its films are cut by hand, approved by
 * hand, and then placed in the catalog by hand, and until this module existed nothing in that
 * path wrote a `social_publish_queue` row at all. The only writer of that table is the factory
 * worker (`scripts/jobs/template-video-automation.ts`), so a handmade film sat in the catalog,
 * approved and published on the site, and the publisher never saw it: on 2026-12-17 a film was
 * ready at 14:17 and archived at 14:47 and was still not on the channel at 22:20, and the run
 * that was supposed to publish it reported zero processed, zero succeeded, zero failed. The row
 * that finally published it was typed into the database by hand.
 *
 * So placement is where the row is written, in the same request, from the same inputs: the file
 * URL, the hash of the bytes the approver signed off, and the per-platform title and description.
 * The publisher's selection gate already verifies a handmade film this way
 * (`approveManualEpisodeQueueItems` reads `metadata.manualEpisodeApproval` and re-hashes the
 * media), so the row this module writes is exactly the row that gate expects.
 *
 * Everything here is pure except `placeManualEpisodeForPublish`, which takes the admin request
 * function as an argument so the rules can be tested without a database.
 */

import { createVideoGenerationRequest } from "@/features/videos/services/video-automation";
import { declaredLengthClass } from "@/features/videos/services/video-auto-approval";
import { defaultTargetPlatformsFor } from "@/features/social/services/social-target-platform-defaults";

export type ManualEpisodeTargets = "youtube" | "facebook" | "facebook_reels";

/**
 * What this route will place. A Reel and a page video are different targets, not different names
 * for one target: "facebook" publishes to the page and "facebook_reels" to the Reels player.
 */
const PLACEMENT_TARGETS: readonly ManualEpisodeTargets[] = ["youtube", "facebook", "facebook_reels"];

export type ManualEpisodePlacement = {
  /** The generation-request row this film belongs to, when there is one. */
  requestId?: string | null;
  /** The Cloudinary master the publisher will upload. */
  videoUrl: string;
  title: string;
  description: string;
  durationSeconds: number;
  /** The manifest the film was built from. The publish-time verse gate reads the cards from it. */
  manifestPath: string;
  /** Who approved the episode, and when. A person's name, never "auto" or "system". */
  approver: string;
  approvedAt: string;
  fileSha256: string;
  /** General audience only: this path never places a kids film. */
  audience: "general";
  privacyStatus?: "public" | "unlisted" | "private";
  containsSyntheticMedia?: boolean;
  targets?: ManualEpisodeTargets[];
  /**
   * "vertical" or "landscape". It decides the target set when the caller names none, so the person
   * placing a film does not have to know that a vertical one goes to Reels.
   */
  videoFormat?: "vertical" | "landscape";
  /** Null means "the next publisher tick", which is how the queue treats an unscheduled row. */
  scheduledAt?: string | null;
  publicPath?: string | null;
  /**
   * Place a film whose bytes are already on the channel.
   *
   * The guard is per film, keyed on the file's sha256, so a corrected master - different bytes - is
   * a different film and needs nothing. This flag exists for the one case the bytes cannot express:
   * placing the same file again on purpose, after a deletion or a wrong target set. It must carry a
   * reason, and the reason is recorded on the row, because an override nobody can read afterwards is
   * indistinguishable from a guard that failed.
   */
  allowReupload?: boolean;
  reuploadReason?: string;
};

export type ManualEpisodeQueueRow = {
  content_type: string;
  content_id: string | null;
  title: string;
  body: string;
  video_url: string;
  target_platforms: ManualEpisodeTargets[];
  status: "queued";
  scheduled_at: string | null;
  metadata: Record<string, unknown>;
  automation_key: string;
};

import { assertCloudinaryVideoUrl } from "@/features/videos/services/video-media-url";

/**
 * The metadata key the publisher reads to recognise a handmade film. It is repeated here rather
 * than imported so this module stays free of runtime dependencies and can be tested on its own;
 * manual-episode-placement.test.ts fails if the two ever disagree.
 */
export const MANUAL_EPISODE_APPROVAL_KEY = "manualEpisodeApproval";
const SHA256 = /^[a-f0-9]{64}$/;
const MAX_DURATION_SECONDS = 60 * 60;
const MAX_FUTURE_SKEW_MS = 5 * 60_000;

export class ManualEpisodePlacementError extends Error {
  readonly reason: string;
  constructor(reason: string, message: string) {
    super(message);
    this.name = "ManualEpisodePlacementError";
    this.reason = reason;
  }
}

function requireText(value: unknown, field: string, max = 5000): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new ManualEpisodePlacementError(field + "_missing", field + " is required to place a film.");
  if (text.length > max) throw new ManualEpisodePlacementError(field + "_too_long", field + " is longer than " + max + " characters.");
  return text;
}

/**
 * The queue row for one handmade film, or a refusal.
 *
 * Refused rather than repaired: a kids film, a URL that is not the project's own Cloudinary host or
 * its own release asset,
 * a hash that is not a hash, a duration outside a film's range, or an approval timestamp in the
 * future are all cases where writing the row would publish something nobody approved.
 */
export function buildManualEpisodeQueueRow(placement: ManualEpisodePlacement): ManualEpisodeQueueRow {
  if (placement.audience !== "general") {
    throw new ManualEpisodePlacementError(
      "kids_audience",
      "Handmade kids films are not placed by this path: kids publication runs through the automated child-safety QA chain.",
    );
  }

  let url: URL;
  try {
    url = new URL(placement.videoUrl);
  } catch {
    throw new ManualEpisodePlacementError("video_url_invalid", "The film's media URL is not a valid absolute URL.");
  }
  // One rule, one instrument. The publisher's own guard (assertCloudinaryVideoUrl) is the thing that
  // decides which hosts a social upload may fetch bytes from, and it accepts both the configured
  // Cloudinary cloud and a master copied to our own media release. This module used to carry a
  // second, stricter copy of that rule - a hardcoded res.cloudinary.com - so a film whose master
  // lived on the release was refused here with video_url_not_cloudinary while the publisher would
  // have accepted it, and a handoff note described the guard that should have run instead of the
  // check that did. Calling the guard is what keeps the two from drifting again.
  try {
    assertCloudinaryVideoUrl(url.toString(), "A handmade film");
  } catch {
    throw new ManualEpisodePlacementError(
      "video_url_not_cloudinary",
      "The publisher only uploads media from the project's Cloudinary host or its own media release, over HTTPS.",
    );
  }

  const title = requireText(placement.title, "title", 200);
  const description = requireText(placement.description, "description");
  const approver = requireText(placement.approver, "approver", 120);
  if (/^(auto|system|default|any|all|\*)$/i.test(approver)) {
    throw new ManualEpisodePlacementError("approver_not_a_person", "The approval must name the person who gave it.");
  }

  const approvedAt = requireText(placement.approvedAt, "approved_at", 40);
  const approvedMs = Date.parse(approvedAt);
  if (!Number.isFinite(approvedMs)) {
    throw new ManualEpisodePlacementError("approved_at_invalid", "The approval time is not a date.");
  }
  if (approvedMs > Date.now() + MAX_FUTURE_SKEW_MS) {
    throw new ManualEpisodePlacementError("approved_at_in_the_future", "The approval time is in the future.");
  }

  const fileSha256 = String(placement.fileSha256 ?? "").trim().toLowerCase();
  if (!SHA256.test(fileSha256)) {
    throw new ManualEpisodePlacementError("file_sha256_invalid", "The approval must name the file by its sha256.");
  }

  const manifestPath = typeof placement.manifestPath === "string" ? placement.manifestPath.trim() : "";
  if (!manifestPath || !/^scripts\/clay-series\/manifests\/[A-Za-z0-9._-]+\.json$/.test(manifestPath)) {
    throw new ManualEpisodePlacementError(
      "manifest_missing",
      "The placement does not name the manifest the film was built from, so its verse cards cannot be checked at publish.",
    );
  }
  const durationSeconds = Number(placement.durationSeconds);
  if (!Number.isFinite(durationSeconds) || durationSeconds < 1 || durationSeconds > MAX_DURATION_SECONDS) {
    throw new ManualEpisodePlacementError("duration_invalid", "The film's duration is outside the range a queue row accepts.");
  }

  // A placement names where the film goes, and this route used to insist that the caller name it -
  // because an empty list is worse than an error when it reaches the row: the publisher claims the
  // row, publishes to nothing, and the rebalance pass will not move it, so the row sits there looking
  // queued forever.
  //
  // The rule is now the opposite, and the reason is the bug it caused: this route accepted only
  // "youtube" and "facebook", while social-target-platform-defaults.ts already says a vertical film
  // goes to ["youtube", "facebook_reels"]. The two disagreed, so every film placed through the panel
  // carried "facebook" and published to the page as an ordinary video, never as a Reel - the opposite
  // of what the two published clay films did. A target list typed here is a second opinion about a
  // question that file already answers, so an unnamed list is now answered there instead of refused
  // here, and the answer follows the film's own format.
  const namedTargets = Array.isArray(placement.targets) ? [...new Set(placement.targets)] : [];
  if (namedTargets.some((target) => !PLACEMENT_TARGETS.includes(target))) {
    throw new ManualEpisodePlacementError(
      "target_unknown",
      "Only youtube, facebook and facebook_reels are placement targets here.",
    );
  }
  const targets: ManualEpisodeTargets[] = namedTargets.length > 0
    ? namedTargets
    : (defaultTargetPlatformsFor("clay_video", { videoFormat: placement.videoFormat ?? "vertical" }) as ManualEpisodeTargets[]);
  if (targets.length === 0) {
    throw new ManualEpisodePlacementError(
      "targets_missing",
      "A placement must name at least one target (youtube, facebook, facebook_reels), or say whether the film is vertical.",
    );
  }

  const privacyStatus = placement.privacyStatus ?? "public";
  if (privacyStatus !== "public" && privacyStatus !== "unlisted" && privacyStatus !== "private") {
    throw new ManualEpisodePlacementError("privacy_status_invalid", "The privacy status is not one the publishers accept.");
  }

  const requestId = typeof placement.requestId === "string" && placement.requestId.trim() ? placement.requestId.trim() : null;
  const scheduledAt = placement.scheduledAt ?? null;
  if (scheduledAt !== null && !Number.isFinite(Date.parse(scheduledAt))) {
    throw new ManualEpisodePlacementError("scheduled_at_invalid", "The scheduled time is not a date.");
  }

  // The key is the film and the target set - never the request id.
  //
  // It used to be `requestId ?? fileSha256`, and that is how the Ibrahim episode went out twice: the
  // same file placed under two request ids produced two keys, two rows, two uploads. A request id is
  // an accident of how the film was placed; the bytes are the film.
  if (placement.allowReupload === true && !String(placement.reuploadReason ?? "").trim()) {
    throw new ManualEpisodePlacementError(
      "reupload_reason_missing",
      "Placing the same film again needs a reason, because a guard that stops a second upload cannot tell an override from a mistake without one.",
    );
  }
  const automationKey = "manual-episode:" + fileSha256 + ":" + targets.slice().sort().join("+");

  return {
    content_type: "clay_video",
    content_id: requestId,
    title,
    body: description,
    video_url: url.toString(),
    target_platforms: targets,
    status: "queued",
    scheduled_at: scheduledAt,
    metadata: {
      automationKey,
      placement: "manual",
      // The film, by its bytes. This is the field the placement guard reads: a queue row that does
      // not carry it cannot be found by the next placement of the same file.
      fileSha256,
      ...(placement.allowReupload === true
        ? { reuploadOverride: { reason: String(placement.reuploadReason ?? "").trim(), at: new Date().toISOString() } }
        : {}),
      publicPath: placement.publicPath ?? null,
      audience: "general",
      authBlocked: false,
      attempts: 0,
      maxAttempts: 5,
      nextRetryAt: null,
      [MANUAL_EPISODE_APPROVAL_KEY]: {
        approver,
        approvedAt,
        fileSha256,
        manifestPath,
        durationSeconds: Math.round(durationSeconds),
        title: Object.fromEntries(targets.map((target) => [target, title])),
        description: Object.fromEntries(targets.map((target) => [target, description])),
        privacyStatus,
        platformAudience: "general",
        containsSyntheticMedia: placement.containsSyntheticMedia === true,
      },
    },
    automation_key: automationKey,
  };
}

/**
 * The generation-request row a handmade film needs in order to be queued at all.
 *
 * `guard_social_queue_video_generation_request_reference` fires on any content_type that is
 * `video`, `video_generation` or ends in `_video` - which `clay_video` does - and it raises
 * VIDEO_REFERENCE_REQUEST_ID_REQUIRED when content_id is null. So a row without a request id is
 * rejected by the database, and that guard is right: a queue row should point at something real
 * rather than at nothing. The fix is to make it real, not to rename the content type out from under
 * the rule.
 *
 * The shape follows scripts/upload-promo-library.mjs, which writes the same row for films that no
 * pipeline produced: what the placement actually knows, and nothing it does not. No render timing
 * and no template render's hash - those would be read downstream as a measurement. What it does
 * know is the sha256 of the film a person approved, and that is the identity the approval
 * fingerprint is built from; without it the publisher refuses the film for having no complete
 * fingerprint, which is how Badr's film was blocked on 2026-12-20.
 */
/** The template version a placed film declares, so nothing reads it as a template render. */
export const MANUAL_EPISODE_TEMPLATE_VERSION = "manual-episode-v1";

/**
 * The length class of a manually placed film, from its measured duration.
 *
 * The same rule the studio route and the worker apply through declaredLengthClass, so one ceiling
 * decides for every writer. It refuses rather than guessing: a placement with no usable duration is
 * a placement whose film nobody measured, and defaulting it to "short" would put a several-minute
 * episode back under the 30-second envelope behind a value that looks deliberate.
 */
export function manualEpisodeLongForm(durationSeconds: unknown): boolean {
  const seconds = Number(durationSeconds);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    throw new Error(
      "manual episode placement: the film's durationSeconds is missing or not a positive number (" +
        String(durationSeconds) + "), so its length class cannot be stated. A film with no measured " +
        "duration is not placed; record the duration and try again.",
    );
  }
  return declaredLengthClass(seconds, "other") === "long";
}

async function createGenerationRequest(
  adminRequest: AdminRequestFn,
  placement: ManualEpisodePlacement,
  fileSha256: string,
): Promise<string> {
  // Through the one writer, not around it. createVideoGenerationRequest is the insert every studio
  // submission ends in, and a second door into video_generation_requests is how a row arrived on
  // 18 December that no in-repo path wrote. The options are opt-in and this call sets all of them:
  // completed, because the film is already cut; its own video_url and provider; and no derived
  // measurements, because a template version or a source hash here would read downstream as a
  // measurement nobody made. The admin request function still comes from the caller, so this
  // module's rules stay testable without a database.
  const created = await createVideoGenerationRequest({
    title: placement.title,
    description: placement.description,
    category: "other",
    content: {
      placement: "manual",
      fileSha256,
      // The film's own bytes are its identity: the publish gate's fingerprint is built from these
      // two hashes, and a handmade film has no words a template rendered. `filmSha256` says which
      // kind of identity this is, so the writer derives the hashes from the file rather than from
      // the description, and `templateVersion` is a declared value so nothing downstream reads it
      // as a template render.
      filmSha256: fileSha256,
      templateVersion: MANUAL_EPISODE_TEMPLATE_VERSION,
      durationSeconds: Math.round(Number(placement.durationSeconds) || 0),
      // The length class, stated by the writer that knows the film's measured length.
      //
      // The studio route (create/route.ts:787) and the worker (template-video-automation.ts:4796)
      // both declare it; this path calls createVideoGenerationRequest directly and never did, so a
      // several-minute episode placed by hand carried no class at all. renderLengthClass reads an
      // absent key as "unknown" and measures the film against the STRICTER envelope, which is how a
      // 200-second episode fails a 135-second limit nobody applied to it.
      //
      // From durationSeconds, because that is the number this path has: a measured film, not a
      // narration estimate. Absent and false are the same lie in different words, so the key is
      // always written - and a placement with no usable duration is refused by
      // manualEpisodeLongForm rather than defaulted to "short".
      longForm: manualEpisodeLongForm(placement.durationSeconds),
      approvedBy: placement.approver,
      approvedAt: placement.approvedAt,
      record:
        "Records a handmade film placed through the manual-episode route. Not produced by the video " +
        "pipeline: no template version, render timing or source hash is claimed.",
    },
    options: {
      status: "completed",
      videoUrl: placement.videoUrl,
      provider: "clay-series-manual",
      deriveMeasurements: false,
      request: adminRequest,
    },
  });
  const id = created?.id ?? null;
  if (!id) {
    throw new ManualEpisodePlacementError(
      "generation_request_unconfirmed",
      "The film's generation request row was not confirmed, so the queue row cannot point at it.",
    );
  }
  return id;
}

export type AdminRequestFn = <T>(path: string, init?: RequestInit) => Promise<T | null>;

export type ManualEpisodePlacementResult = {
  status: "queued" | "already_queued";
  queueRowId: string | null;
  scheduledAt: string | null;
  targets: ManualEpisodeTargets[];
};

type ExistingRow = { id: string; status: string | null };

/**
 * Write the queue row, or report the one that is already there.
 *
 * Idempotent on purpose. A second placement of the same film - a retried request, a second admin
 * clicking twice, a rerun after a timeout - must not put a second copy of the film on the channel,
 * and the check is by content id when there is one and by media URL when there is not, which is
 * how the admin screens already look a row up.
 */
export async function placeManualEpisodeForPublish(
  placement: ManualEpisodePlacement,
  adminRequest: AdminRequestFn,
): Promise<ManualEpisodePlacementResult> {
  const row = buildManualEpisodeQueueRow(placement);

  // The film first, then the row.
  //
  // The old lookup was by content id when the caller named a request and by media URL when it did
  // not, so the same bytes reached the queue twice whenever the request id differed - which is
  // exactly what a re-placement does. The film is its sha256, and a queue row that carries it is the
  // same film, whatever request id either of them names.
  const filmSha = String(placement.fileSha256 ?? "").trim().toLowerCase();
  const filmFilter = "metadata->>fileSha256=eq." + encodeURIComponent(filmSha);
  const placedFilm = await adminRequest<ExistingRow[]>(
    "/rest/v1/social_publish_queue?" + filmFilter + "&select=id,status&limit=5",
  );
  if (!Array.isArray(placedFilm)) {
    throw new ManualEpisodePlacementError("queue_lookup_failed", "The social queue could not be read, so nothing was written.");
  }
  const liveFilm = placedFilm.find((candidate) => candidate.id && String(candidate.status ?? "") !== "failed");
  if (liveFilm && placement.allowReupload !== true) {
    return { status: "already_queued", queueRowId: liveFilm.id, scheduledAt: row.scheduled_at, targets: row.target_platforms };
  }
  if (liveFilm && placement.allowReupload === true) {
    console.log(
      `[manual-episode] placing ${filmSha.slice(0, 12)} again over queue row ${liveFilm.id} on purpose: ` +
        `${String(placement.reuploadReason ?? "").trim()}`,
    );
  }

  const filter = row.content_id
    ? "content_id=eq." + encodeURIComponent(row.content_id)
    : "video_url=eq." + encodeURIComponent(row.video_url);
  const existing = await adminRequest<ExistingRow[]>(
    "/rest/v1/social_publish_queue?" + filter + "&select=id,status&limit=1",
  );
  if (!Array.isArray(existing)) {
    throw new ManualEpisodePlacementError("queue_lookup_failed", "The social queue could not be read, so nothing was written.");
  }
  if (existing.length > 0 && existing[0]?.id) {
    return { status: "already_queued", queueRowId: existing[0].id, scheduledAt: row.scheduled_at, targets: row.target_platforms };
  }

  // The queue row must point at a real generation request: the database guard rejects a null
  // content_id for any content_type ending in _video, and clay_video does. A handmade film has no
  // request row until one is made for it, so it is made here, from what the placement knows.
  if (!row.content_id) {
    const requestId = await createGenerationRequest(adminRequest, placement, String(placement.fileSha256).trim().toLowerCase());
    row.content_id = requestId;
    // The request id is written on the row as content_id; the key stays the film, so a second
    // placement of the same bytes still finds this row.
    row.automation_key = "manual-episode:" + filmSha + ":" + row.target_platforms.slice().sort().join("+");
    row.metadata.automationKey = row.automation_key;
  }

  const inserted = await adminRequest<ExistingRow[]>("/rest/v1/social_publish_queue", {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify(row),
  });
  if (!Array.isArray(inserted) || inserted.length !== 1 || !inserted[0]?.id) {
    throw new ManualEpisodePlacementError("queue_insert_unconfirmed", "The queue row was not confirmed, so the film is not placed.");
  }

  return { status: "queued", queueRowId: inserted[0].id, scheduledAt: row.scheduled_at, targets: row.target_platforms };
}
