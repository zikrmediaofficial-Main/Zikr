/**
 * A card that names the film it was made for gets that film's media when the film publishes.
 *
 * The defect this closes: a published video card is a row in `videos` with its own slug, and a film
 * is a row in `video_generation_requests` that registers itself in the catalog under a different
 * slug (`zikr-<requestId>`). Nothing joined the two. So a card seeded from a content pack - seven of
 * them on 2026-12-20 - stayed unrenderable for good: `isPubliclyRenderableVideo` needs a media URL or
 * a YouTube id on the card, and no code path ever wrote one there. Generating a film for such a card
 * produced a second, unrelated catalog row and left the card exactly as empty as before.
 *
 * The link is a property of the REQUEST, not of the seven rows: a request that carries
 * `content.cardSlug` says which card it was written for, and the publish path writes the confirmed
 * YouTube id, the media URL and the poster onto that card. A request with no `cardSlug` is untouched,
 * so every existing film behaves exactly as it did.
 *
 * Why the publish path and not the render: the card's public playback is the published video, and a
 * YouTube id that is written before the upload is confirmed would be a link to nothing. The render
 * registers the film's own catalog row as it always has; this runs where the platform result is known.
 */

import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_SLUG_LENGTH = 96;

/**
 * The card a request names, or null.
 *
 * Deliberately strict. A slug that is not a slug would either match nothing (a silent no-op that looks
 * like a link) or match the wrong row, and the caller cannot tell those apart afterwards.
 */
export function cardSlugFromContent(content: unknown): string | null {
  if (!content || typeof content !== "object" || Array.isArray(content)) return null;
  const raw = (content as Record<string, unknown>).cardSlug;
  if (typeof raw !== "string") return null;
  const slug = raw.trim().toLowerCase();
  if (!slug || slug.length > MAX_SLUG_LENGTH || !SLUG.test(slug)) return null;
  return slug;
}

export type CardLinkInput = {
  /** The Facebook id this film was published under, when it was published to Facebook. */
  facebookId?: string;
  /** Which kind of id that is, so the player can embed it without guessing. */
  facebookIdKind?: "video" | "post" | null;
  requestId: string;
  youtubeId: string;
  publishedAt: string;
};

export type CardLinkRow = {
  id: string;
  slug: string | null;
  published: boolean | null;
  metadata: Record<string, unknown> | null;
  updated_at: string | null;
};

/**
 * Why this card must not be linked to this film, or null when it may be.
 *
 * A card is one film. Re-pointing a card that already carries a different film would silently replace
 * a published video's identity with another's, so the refusal is explicit and the caller logs it. The
 * same request linking twice is not a conflict: it is a retry, and it is a no-op.
 */
export function cardFilmRequestId(metadata: Record<string, unknown> | null | undefined): string {
  // `filmRequestId` is the field this rule reads; `videoGenerationRequestId` is what every card
  // written before 22 December carries, and what the admin queries still filter on. Reading both,
  // newest name first, is what lets the new field be written without a migration that has to land
  // before the code does.
  for (const key of ["filmRequestId", "videoGenerationRequestId"]) {
    const value = metadata?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

export function cardLinkRefusal(row: CardLinkRow | null, requestId: string): string | null {
  if (!row) return "the card named by the request does not exist";
  const existingId = cardFilmRequestId(row.metadata);
  if (existingId && existingId !== requestId) {
    return `the card already carries the film ${existingId}`;
  }
  return null;
}

/** True when the card already describes this film's publication, so the write can be skipped. */
export function cardAlreadyLinked(row: CardLinkRow, input: CardLinkInput): boolean {
  if (cardFilmRequestId(row.metadata) !== input.requestId) return false;
  // A film can be published to either platform, so the card is linked when the publication it is being
  // linked for is already on it. Checking only YouTube left a Facebook publication re-writing the card on
  // every pass.
  if (input.youtubeId.trim()) return row.metadata?.youtubePublishedVideoId === input.youtubeId;
  const facebookId = (input.facebookId ?? "").trim();
  return Boolean(facebookId) && row.metadata?.facebookPublishedId === facebookId;
}

/**
 * Which kind of Facebook id a film's record carries.
 *
 * Facebook hands back two: a video `id` from the video_reels endpoint and a `post_id` of the form
 * "<pageId>_<postId>", and the two need different embed URLs. A record that says which one it stored lets the
 * player embed every film; without it the page has to guess, and a guess renders an empty frame. So the
 * writer states it, and the player reads it.
 */
export type FacebookIdKind = "video" | "post";

/** The metadata a linked card carries: which film it is, and where that film plays. */
export function buildCardLinkMetadata(
  existing: Record<string, unknown> | null | undefined,
  input: CardLinkInput & { facebookId?: string | null; facebookIdKind?: FacebookIdKind | null },
): Record<string, unknown> {
  const facebookId = typeof input.facebookId === "string" ? input.facebookId.trim() : "";
  return {
    ...(existing ?? {}),
    // The card carries a FILM. `filmRequestId` is the name the rule reads from now on; the older
    // key stays written because the admin queries filter on it (metadata->>videoGenerationRequestId)
    // and a card that stopped carrying it would vanish from every one of those lists.
    filmRequestId: input.requestId,
    videoGenerationRequestId: input.requestId,
    // A film published to Facebook alone carries no YouTube id, and writing an empty one would put a
    // player with no video behind a key that reads as a publication.
    ...(input.youtubeId.trim()
      ? {
          youtubePublishedVideoId: input.youtubeId,
          youtubePublishedUrl: "https://www.youtube.com/watch?v=" + input.youtubeId,
          youtubePublishedAt: input.publishedAt,
        }
      : {}),
    mediaFallbackAvailable: true,
    cardLinkedAt: input.publishedAt,
    // Facebook where it is what carries the film, with the kind of id it is: the player cannot tell a video
    // id from a page post id, and guessing is how a film falls back to our master for no reason.
    ...(facebookId
      ? {
          facebookPublishedId: facebookId,
          facebookPublishedIdKind: input.facebookIdKind ?? (facebookId.includes("_") ? "post" : "video"),
        }
      : {}),
  };
}

/** The poster for a confirmed YouTube publication, which is what the card shows before playback. */
export function cardPosterForYoutube(youtubeId: string): string {
  return "https://i.ytimg.com/vi/" + youtubeId + "/hqdefault.jpg";
}

export type CardLinkOutcome =
  | { status: "linked"; slug: string; cardId: string }
  | { status: "already_linked"; slug: string; cardId: string }
  | { status: "skipped"; reason: string }
  | { status: "refused"; slug: string; reason: string }
  | { status: "conflict"; slug: string; reason: string };

type RequestFn = <T>(path: string, init?: {
  method?: string;
  headers?: Record<string, string>;
  body?: string | null;
}) => Promise<T>;

/**
 * Write a confirmed publication onto the card its request names.
 *
 * `published` is deliberately not written: giving a card its media is not the same decision as
 * putting the card live, and an editor who unpublished a card did so for a reason this function
 * cannot see. The card becomes renderable the moment it has media; whether it is listed stays theirs.
 */
export async function linkPublishedFilmToCard(input: {
  requestId: string;
  youtubeId: string;
  facebookId?: string;
  facebookIdKind?: "video" | "post" | null;
  publishedAt?: string;
  request?: RequestFn;
}): Promise<CardLinkOutcome> {
  // The caller may pass its own reader (the tests do); the default is the same admin client every
  // other queue and catalog writer uses, imported statically so no bundler has to resolve a specifier
  // that only exists at runtime.
  const request: RequestFn = input.request ?? ((path, init) => supabaseServerAdminRequest(path, init));

  const youtubeId = input.youtubeId.trim();
  const youtubeOk = /^[A-Za-z0-9_-]{6,20}$/.test(youtubeId);
  const facebookId = (input.facebookId ?? "").trim();
  // A film published to Facebook alone is a published film, and its card must carry the publication it
  // has. Requiring a YouTube id here skipped every Facebook-only publication silently.
  if (!youtubeOk && !facebookId) {
    return { status: "skipped", reason: "the platform result carries no usable YouTube or Facebook id" };
  }
  if (!input.requestId) return { status: "skipped", reason: "the queue item names no generation request" };

  const requestRows = await request<Array<{ content: Record<string, unknown> | null }>>(
    "/rest/v1/video_generation_requests?id=eq." + encodeURIComponent(input.requestId) + "&select=content&limit=1",
  );
  const slug = cardSlugFromContent(requestRows?.[0]?.content ?? null);
  if (!slug) return { status: "skipped", reason: "the request names no card" };

  const rows = await request<CardLinkRow[]>(
    "/rest/v1/videos?slug=eq." + encodeURIComponent(slug) +
      "&select=id,slug,published,metadata,updated_at&limit=1",
  );
  const row = rows?.[0] ?? null;
  const refusal = cardLinkRefusal(row, input.requestId);
  if (refusal) {
    return row
      ? { status: "refused", slug, reason: refusal }
      : { status: "skipped", reason: refusal };
  }
  const card = row as CardLinkRow;
  if (typeof card.updated_at !== "string" || !Number.isFinite(Date.parse(card.updated_at))) {
    return { status: "conflict", slug, reason: "the card has no valid updated_at, so the write cannot be versioned" };
  }

  const publishedAt = input.publishedAt ?? new Date().toISOString();
  const link: CardLinkInput = {
    requestId: input.requestId,
    youtubeId: youtubeOk ? youtubeId : "",
    publishedAt,
    ...(facebookId ? { facebookId, facebookIdKind: input.facebookIdKind ?? null } : {}),
  };
  if (cardAlreadyLinked(card, link)) {
    return { status: "already_linked", slug, cardId: card.id };
  }

  const updated = await request<Array<{ id: string }>>(
    "/rest/v1/videos?id=eq." + encodeURIComponent(card.id) +
      "&updated_at=eq." + encodeURIComponent(card.updated_at),
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({
        ...(youtubeOk ? { youtube_id: youtubeId, thumbnail_url: cardPosterForYoutube(youtubeId) } : {}),
        ...(facebookId ? { facebook_id: facebookId } : {}),
        metadata: buildCardLinkMetadata(card.metadata, link),
        updated_at: publishedAt,
      }),
    },
  );
  if (!updated?.length) {
    return { status: "conflict", slug, reason: "the card changed while it was being linked" };
  }
  return { status: "linked", slug, cardId: card.id };
}
