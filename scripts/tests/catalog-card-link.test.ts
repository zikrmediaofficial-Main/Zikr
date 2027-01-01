/**
 * A card gets its film's media when the film publishes, and only its own film.
 *
 * The defect: seven published cards were empty shells. A film registers itself in the catalog under
 * `zikr-<requestId>`; the card it was written for has its own slug and nothing wrote media onto it, so
 * `isPubliclyRenderableVideo` refused every one of them for ever, whatever was generated.
 *
 * These assertions are the rule, not the seven rows: a request that names a card links that card, a
 * request that names none changes nothing, a card that already carries a different film is refused
 * rather than re-pointed, and linking never puts a card live on its own.
 */
import assert from "node:assert/strict";

import {
  buildCardLinkMetadata,
  cardAlreadyLinked,
  cardLinkRefusal,
  cardFilmRequestId,
  cardPosterForYoutube,
  cardSlugFromContent,
  linkPublishedFilmToCard,
  type CardLinkRow,
} from "../../src/features/videos/services/catalog-card-link";

const REQUEST = "1878b2a5-a8fd-4667-b050-d5796f5040f4";
const OTHER = "371f8861-0d3d-49e2-8099-ca156cfed6f1";
const YT = "dQw4w9WgXcQ";

// ── the slug a request names ────────────────────────────────────────────────────────────────
assert.equal(cardSlugFromContent({ cardSlug: "story-yusuf-patience" }), "story-yusuf-patience");
assert.equal(cardSlugFromContent({ cardSlug: "  Quran-Reflection-Al-Asr  " }), "quran-reflection-al-asr");
for (const bad of [undefined, null, "", "   ", "Story Yusuf", "../videos/x", "a".repeat(97), 42, ["x"]]) {
  assert.equal(cardSlugFromContent({ cardSlug: bad }), null, `refused: ${String(bad)}`);
}
assert.equal(cardSlugFromContent(null), null);
assert.equal(cardSlugFromContent("story-yusuf-patience"), null);

// ── one card, one film ──────────────────────────────────────────────────────────────────────
const emptyCard: CardLinkRow = { id: "c1", slug: "story-yusuf-patience", published: true, metadata: {}, updated_at: "2026-12-20T07:00:00.000Z" };
assert.equal(cardLinkRefusal(emptyCard, REQUEST), null);
assert.equal(cardLinkRefusal({ ...emptyCard, metadata: { videoGenerationRequestId: REQUEST } }, REQUEST), null);
assert.match(
  cardLinkRefusal({ ...emptyCard, metadata: { videoGenerationRequestId: OTHER } }, REQUEST) ?? "",
  /already carries the film/,
);
assert.match(cardLinkRefusal(null, REQUEST) ?? "", /does not exist/);

// ── what a linked card carries ─────────────────────────────────────────────────────────────
const link = { requestId: REQUEST, youtubeId: YT, publishedAt: "2026-12-20T08:30:00.000Z" };
const metadata = buildCardLinkMetadata({ content_kind: "verified_story", keep: 1 }, link);
assert.equal(metadata.videoGenerationRequestId, REQUEST);
assert.equal(metadata.youtubePublishedVideoId, YT);
assert.equal(metadata.youtubePublishedUrl, "https://www.youtube.com/watch?v=" + YT);
assert.equal(metadata.cardLinkedAt, link.publishedAt);
assert.equal(metadata.content_kind, "verified_story", "the card keeps what it already said about itself");
assert.equal(metadata.keep, 1);
assert.equal(cardPosterForYoutube(YT), "https://i.ytimg.com/vi/" + YT + "/hqdefault.jpg");

// ── the link itself, over a fake queue store ───────────────────────────────────────────────
type Call = { path: string; method: string; body: Record<string, unknown> | null };
function fakeStore(options: {
  content: Record<string, unknown> | null;
  card: CardLinkRow | null;
  patchRows?: Array<{ id: string }>;
}) {
  const calls: Call[] = [];
  const request = async <T,>(path: string, init?: { method?: string; headers?: Record<string, string>; body?: string | null }): Promise<T> => {
    calls.push({ path, method: init?.method ?? "GET", body: init?.body ? JSON.parse(init.body) : null });
    if (path.startsWith("/rest/v1/video_generation_requests")) {
      return (options.content ? [{ content: options.content }] : []) as unknown as T;
    }
    if (init?.method === "PATCH") {
      return (options.patchRows ?? [{ id: options.card?.id ?? "" }]) as unknown as T;
    }
    return (options.card ? [options.card] : []) as unknown as T;
  };
  return { request, calls };
}

// A request with no card is untouched: every existing film behaves exactly as it did.
{
  const store = fakeStore({ content: { sourceId: "curated-story-musa" }, card: emptyCard });
  const outcome = await linkPublishedFilmToCard({ requestId: REQUEST, youtubeId: YT, request: store.request });
  assert.equal(outcome.status, "skipped");
  assert.equal(store.calls.filter((call) => call.method === "PATCH").length, 0);
}

// A named card gets the publication, and is not put live by the link.
{
  const store = fakeStore({ content: { cardSlug: "story-yusuf-patience" }, card: emptyCard });
  const outcome = await linkPublishedFilmToCard({ requestId: REQUEST, youtubeId: YT, publishedAt: link.publishedAt, request: store.request });
  assert.deepEqual(outcome, { status: "linked", slug: "story-yusuf-patience", cardId: "c1" });
  const patch = store.calls.find((call) => call.method === "PATCH");
  assert.ok(patch, "the card is written");
  assert.equal(patch!.path, "/rest/v1/videos?id=eq.c1&updated_at=eq.2026-12-20T07%3A00%3A00.000Z");
  assert.equal(patch!.body?.youtube_id, YT);
  assert.equal(patch!.body?.thumbnail_url, cardPosterForYoutube(YT));
  assert.equal((patch!.body?.metadata as Record<string, unknown>).videoGenerationRequestId, REQUEST);
  assert.equal("published" in (patch!.body ?? {}), false, "a link is not a publication decision");
}

// Running twice is a retry, not a second link.
{
  const linked: CardLinkRow = {
    ...emptyCard,
    metadata: { videoGenerationRequestId: REQUEST, youtubePublishedVideoId: YT },
  };
  assert.equal(cardAlreadyLinked(linked, link), true);
  const store = fakeStore({ content: { cardSlug: "story-yusuf-patience" }, card: linked });
  const outcome = await linkPublishedFilmToCard({ requestId: REQUEST, youtubeId: YT, request: store.request });
  assert.equal(outcome.status, "already_linked");
  assert.equal(store.calls.filter((call) => call.method === "PATCH").length, 0);
}

// A card that already carries another film is refused, and nothing is written.
{
  const store = fakeStore({
    content: { cardSlug: "story-yusuf-patience" },
    card: { ...emptyCard, metadata: { videoGenerationRequestId: OTHER } },
  });
  const outcome = await linkPublishedFilmToCard({ requestId: REQUEST, youtubeId: YT, request: store.request });
  assert.equal(outcome.status, "refused");
  assert.equal(store.calls.filter((call) => call.method === "PATCH").length, 0);
}

// A concurrent change loses the compare-and-set instead of overwriting it.
{
  const store = fakeStore({ content: { cardSlug: "story-yusuf-patience" }, card: emptyCard, patchRows: [] });
  const outcome = await linkPublishedFilmToCard({ requestId: REQUEST, youtubeId: YT, request: store.request });
  assert.equal(outcome.status, "conflict");
}

// A platform result without a usable id links nothing.
{
  const store = fakeStore({ content: { cardSlug: "story-yusuf-patience" }, card: emptyCard });
  const outcome = await linkPublishedFilmToCard({ requestId: REQUEST, youtubeId: "  ", request: store.request });
  assert.equal(outcome.status, "skipped");
  assert.equal(store.calls.length, 0, "nothing is even read");
}

// The card carries a FILM, and the field that says so is `filmRequestId` from now on.
//
// Every card written before 22 December carries `videoGenerationRequestId`, and the admin lists still
// filter on it (metadata->>videoGenerationRequestId), so both are written and both are read - newest
// name first. A card written today must be visible to the rule that decides whether it is free, and a
// card written yesterday must stay visible to it too.
{
  const written = buildCardLinkMetadata({ cardLinkedAt: "old" }, { requestId: REQUEST, youtubeId: YT, publishedAt: "2026-12-22T00:00:00Z" });
  assert.equal(written.filmRequestId, REQUEST, "the card records the film it carries under the new name");
  assert.equal(written.videoGenerationRequestId, REQUEST, "and keeps the name the admin queries filter on");
  assert.equal(written.cardLinkedAt, "2026-12-22T00:00:00Z", "the rest of the metadata survives");
}
assert.equal(cardFilmRequestId({ filmRequestId: "new", videoGenerationRequestId: "old" }), "new", "the new field wins when both are present");
assert.equal(cardFilmRequestId({ videoGenerationRequestId: "old" }), "old", "a card written before the rename still answers");
assert.equal(cardFilmRequestId({}), "");
assert.equal(cardFilmRequestId(null), "");

// The refusal and the duplicate guard read the same field, so they cannot disagree about a free card.
assert.equal(cardLinkRefusal({ ...emptyCard, metadata: { filmRequestId: OTHER } }, REQUEST), `the card already carries the film ${OTHER}`);
assert.equal(cardLinkRefusal({ ...emptyCard, metadata: { videoGenerationRequestId: OTHER } }, REQUEST), `the card already carries the film ${OTHER}`);
assert.equal(cardLinkRefusal({ ...emptyCard, metadata: { filmRequestId: REQUEST } }, REQUEST), null, "the same film linking twice is a retry, not a conflict");

console.log("catalog card link: a published film links the card it was written for, and only its own");

// ── a film published to Facebook, and the kind of id it carries ─────────────────────────────
// The card used to be linkable only with a YouTube id, so a film published to Facebook alone was skipped
// silently and its card kept no publication at all. The publish step now hands the Facebook id and its kind
// over, and the card records both.
{
  const store = fakeStore({ content: { cardSlug: "story-yusuf-patience" }, card: emptyCard });
  const outcome = await linkPublishedFilmToCard({
    requestId: REQUEST,
    youtubeId: "",
    facebookId: "1234567890_9876543210",
    facebookIdKind: "post",
    publishedAt: link.publishedAt,
    request: store.request,
  });
  assert.equal(outcome.status, "linked", "a Facebook-only publication links the card");
  const patch = store.calls.find((call) => call.method === "PATCH");
  assert.ok(patch, "the card is written");
  assert.equal(patch!.body?.facebook_id, "1234567890_9876543210", "the card carries the platform id");
  assert.equal("youtube_id" in (patch!.body ?? {}), false, "and no empty YouTube id beside it");
  assert.equal("thumbnail_url" in (patch!.body ?? {}), false, "nor a YouTube poster for a film YouTube does not have");
  const metadata = patch!.body?.metadata as Record<string, unknown>;
  assert.equal(metadata.facebookPublishedId, "1234567890_9876543210");
  assert.equal(metadata.facebookPublishedIdKind, "post", "the kind is recorded, so the player can embed it without guessing");
  assert.equal("youtubePublishedVideoId" in metadata, false, "an empty YouTube key reads as a publication that does not exist");
}

// The same card is not re-linked on the next pass: the publication it carries is the one being linked.
{
  const linkedCard: CardLinkRow = {
    ...emptyCard,
    metadata: { videoGenerationRequestId: REQUEST, facebookPublishedId: "1234567890_9876543210", facebookPublishedIdKind: "post" },
  };
  const store = fakeStore({ content: { cardSlug: "story-yusuf-patience" }, card: linkedCard });
  const outcome = await linkPublishedFilmToCard({
    requestId: REQUEST,
    youtubeId: "",
    facebookId: "1234567890_9876543210",
    facebookIdKind: "post",
    request: store.request,
  });
  assert.equal(outcome.status, "already_linked");
  assert.equal(store.calls.filter((call) => call.method === "PATCH").length, 0);
}

// A bare video id is recorded as a video, which is what lets the player embed it.
{
  const store = fakeStore({ content: { cardSlug: "story-yusuf-patience" }, card: emptyCard });
  await linkPublishedFilmToCard({
    requestId: REQUEST,
    youtubeId: "",
    facebookId: "9876543210",
    facebookIdKind: "video",
    request: store.request,
  });
  const metadata = store.calls.find((call) => call.method === "PATCH")!.body?.metadata as Record<string, unknown>;
  assert.equal(metadata.facebookPublishedIdKind, "video");
}
