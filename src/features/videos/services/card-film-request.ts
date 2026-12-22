/**
 * A request written FOR a card, so the card gets the film's media when it publishes.
 *
 * `catalog-card-link.ts` reads `content.cardSlug` off a generation request and writes the confirmed
 * YouTube id, the media URL and the poster onto the card that names. Nothing wrote that field, so the
 * seven cards seeded on 2026-12-20 stayed empty however many films were generated: a film registers
 * itself as `zikr-<requestId>` and the card it was written for is a different row with its own slug.
 *
 * Why this is a card-driven producer and not a field on the curated entries: an entry is reusable. The
 * automation films entries on rotation and the story branch films one entry as many episodes, so a
 * cardSlug carried on an entry would be claimed by its first film and every later film from that entry
 * would be refused by `cardLinkRefusal` ("the card already carries the film <id>") - a missing link
 * turned into a permanent mislink. A card is one film, so the card is what a request is created from.
 *
 * The producer cannot know a card for every branch, and it does not pretend to: the quran branch films
 * a whole bundled surah and a surah is not a card, and the rotation seeders pick a source rather than a
 * card. This module is the path for the callers that DO know the card - a studio action, or a backfill
 * over the cards that are already published with no media.
 */

import { cardFilmRequestId, cardSlugFromContent } from "./catalog-card-link";
import { createVideoGenerationRequest } from "./video-automation";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * The film's target length, the same number and the same clamp the seeders use.
 *
 * `duration` on a request is the film's length, not a label: the worker takes `payload.duration` as the
 * render length and only falls back to the target when it is absent (template-video-automation.ts, the
 * `Number(payload.duration) || TARGET_VIDEO_SECONDS` pair). The card's own `duration` column is the
 * catalogue's number for a long-form video - 720 for the two story cards, 600 for adhkar, 420 for the
 * general messages - and copying it here would ask the renderer for a twelve-minute film to carry a
 * four-hundred-character script. So the target comes from the same env the seeder reads, clamped the
 * same way, and a caller that wants something else says so.
 */
export function targetFilmSeconds(env: Record<string, string | undefined> = process.env): number {
  const seconds = Number(env.AUTO_VIDEO_SECONDS ?? 18);
  // The seeder clamps a NaN straight through, so a typo in AUTO_VIDEO_SECONDS makes every film NaN long.
  // Here a value that is not a number falls back to the default instead of asking the renderer for NaN.
  return Math.min(45, Math.max(10, Number.isFinite(seconds) ? seconds : 18));
}

export type CardFilmSource = {
  /** A corpus row id (uuid) or a curated entry id (`curated-…`); the two are addressed differently. */
  id: string;
  title: string;
  category: "quran" | "hadith" | "story" | "dua" | "adhkar" | "other";
  sourceUrl?: string | null;
  sourceLabel?: string | null;
  textAr?: string | null;
};

export type CardFilmRequestPlan =
  | { ok: true; payload: Record<string, unknown>; automationKey: string }
  | { ok: false; reason: string };

/**
 * The request body for a film written for one card.
 *
 * Deliberately pure: the caller supplies the card's slug and the source the film narrates, and gets the
 * row back or a refusal that names what is missing. Nothing here reads the database, so a caller cannot
 * create a request for a card it has not looked at.
 */
export function buildCardFilmRequest(input: {
  cardSlug: string;
  source: CardFilmSource;
  automationKey?: string | null;
  description?: string | null;
  durationSeconds?: number | null;
}): CardFilmRequestPlan {
  const slug = cardSlugFromContent({ cardSlug: input.cardSlug });
  if (!slug) {
    return { ok: false, reason: `«${input.cardSlug}» is not a card slug, so no card could be linked to the film` };
  }
  const sourceId = String(input.source?.id ?? "").trim();
  if (!sourceId) {
    return { ok: false, reason: "the request names no source, so the film would have nothing to narrate" };
  }
  const title = String(input.source.title ?? "").trim();
  if (!title) {
    return { ok: false, reason: "the source carries no title, so the card's film would be untitled" };
  }
  const automationKey = (input.automationKey ?? "").trim() || `card:${slug}`;
  const payload = {
    title,
    description: (input.description ?? "").trim() || "فيلم مكتوب لبطاقة منشورة في ذِكر.",
    category: input.source.category,
    content: {
      renderer: "template",
      type: input.source.category,
      sourceType: input.source.category,
      // The same rule the seeders use: a corpus row is addressed by its uuid, a curated entry by its id.
      ...(UUID.test(sourceId) ? { sourceId } : { curatedSourceId: sourceId }),
      ...(input.source.sourceUrl ? { sourceUrl: input.source.sourceUrl } : {}),
      ...(input.source.sourceLabel ? { sourceLabel: input.source.sourceLabel } : {}),
      ...(input.source.textAr ? { textAr: input.source.textAr } : {}),
      // The one field this producer exists to write.
      cardSlug: slug,
      automationKey,
    },
    duration: Number(input.durationSeconds ?? 0) > 0 ? Number(input.durationSeconds) : targetFilmSeconds(),
    status: "pending",
    automation_key: automationKey,
  };
  return { ok: true, payload, automationKey };
}

type RequestFn = <T>(path: string, init?: {
  method?: string;
  headers?: Record<string, string>;
  body?: string | null;
}) => Promise<T>;

/**
 * The surah a card says it is about, read from the card's own `metadata.sources`.
 *
 * The quran branch films a whole bundled surah, and a surah is not a card, so the producer cannot know
 * which card a recitation belongs to. It does not have to guess: the cards seeded from the content pack
 * carry a `sources` array of labels and URLs, and the al-asr card's is
 * `{ label: "سورة العصر — القرآن الكريم", url: "https://quran.com/103" }`. Reading 103 out of that URL is
 * the card declaring what it narrates, not a lookup table invented for it.
 *
 * Null when the card names no quran.com passage, or names a passage that is not a plain surah link
 * (`/103/1-3` is a span and is refused here rather than silently narrowed to the whole surah).
 */
export function surahFromCardSources(metadata: unknown): number | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const sources = (metadata as Record<string, unknown>).sources;
  if (!Array.isArray(sources)) return null;
  for (const source of sources) {
    const url = source && typeof source === "object" ? (source as Record<string, unknown>).url : null;
    if (typeof url !== "string") continue;
    const match = /^https?:\/\/(?:www\.)?quran\.com\/(\d{1,3})\/?$/u.exec(url.trim());
    if (!match) continue;
    const surah = Number(match[1]);
    if (Number.isInteger(surah) && surah >= 1 && surah <= 114) return surah;
  }
  return null;
}

/** The card a request is being made for, or null. Kept apart from the writer so the two reads do not sit
 * next to the insert: `scripts/tests/video-request-writers.test.ts` counts an insert as a table URL with a
 * POST within 500 characters of it, and a read that close to the write reads as a second writer. */
async function readCard(request: RequestFn, slug: string) {
  const rows = await request<Array<{ id: string; slug: string | null; metadata: Record<string, unknown> | null }>>(
    "/rest/v1/videos?slug=eq." + encodeURIComponent(slug) + "&select=id,slug,metadata&limit=1",
  );
  return rows?.[0] ?? null;
}

/** Whether a request with this automation key already exists, so a retry is a no-op. */
async function requestExists(request: RequestFn, automationKey: string): Promise<boolean> {
  const rows = await request<Array<{ id: string }>>(
    "/rest/v1/video_generation_requests?automation_key=eq." + encodeURIComponent(automationKey) + "&select=id&limit=1",
  );
  return Boolean(rows?.length);
}

export type CardFilmRequestOutcome =
  | { status: "created"; cardSlug: string; automationKey: string; requestId: string | null }
  | { status: "exists"; cardSlug: string; automationKey: string }
  | { status: "skipped"; reason: string }
  | { status: "refused"; cardSlug: string; reason: string };

/**
 * Create the request, after looking at the card it names.
 *
 * The card is read first because two refusals cannot be decided from the slug alone: a card that does
 * not exist would leave a request whose film links nothing, and a card that already carries a film must
 * not be re-pointed (`cardLinkRefusal` says the same thing at publish time, and a producer that ignores
 * it would spend a render to be refused later). The automation key makes a second call a no-op rather
 * than a second film for one card.
 */
export async function requestFilmForCard(input: {
  cardSlug: string;
  source: CardFilmSource;
  automationKey?: string | null;
  description?: string | null;
  durationSeconds?: number | null;
  request?: RequestFn;
}): Promise<CardFilmRequestOutcome> {
  const plan = buildCardFilmRequest(input);
  if (!plan.ok) return { status: "skipped", reason: plan.reason };
  const slug = cardSlugFromContent({ cardSlug: input.cardSlug }) as string;
  const request: RequestFn = input.request ?? (async () => {
    throw new Error("requestFilmForCard needs a request function");
  });

  const card = await readCard(request, slug);
  if (!card) return { status: "refused", cardSlug: slug, reason: "the card does not exist" };
  // The duplicate-film guard: a card that already carries a film is not re-pointed. It reads the
  // same field the publish-time refusal reads (cardFilmRequestId), so the two cannot disagree about
  // whether a card is free.
  const existing = cardFilmRequestId(card.metadata);
  if (existing) {
    return { status: "refused", cardSlug: slug, reason: `the card already carries the film ${existing}` };
  }
  if (await requestExists(request, plan.automationKey)) {
    return { status: "exists", cardSlug: slug, automationKey: plan.automationKey };
  }

  // Through the shared writer, not a POST of our own: it applies the studio's checks - the narration
  // ceiling, the duplicate-film guard, the hashes a later reader needs - which a second door into the
  // table would skip. That is why this file no longer appears in video-request-writers.test.ts.
  const created = await createVideoGenerationRequest({
    title: String(plan.payload.title),
    description: String(plan.payload.description),
    category: String(plan.payload.category),
    content: plan.payload.content as Record<string, unknown>,
    options: {
      automationKey: plan.automationKey,
      durationSeconds: Number(plan.payload.duration),
      request: request as never,
    },
  });
  if (!created?.id) {
    return {
      status: "refused",
      cardSlug: slug,
      reason: "the shared writer refused the row: a duplicate film, a narration that does not fit, or a write failure (the service logs which)",
    };
  }
  return { status: "created", cardSlug: slug, automationKey: plan.automationKey, requestId: created.id };
}
