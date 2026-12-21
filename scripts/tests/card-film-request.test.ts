/**
 * A request made for a card carries that card's slug, and one card is one film.
 *
 * The defect this closes: `catalog-card-link.ts` reads `content.cardSlug` and writes the publication
 * onto the card, and nothing ever wrote `cardSlug`. Six of the seven cards seeded on 2026-12-20 already
 * had a script and still could not receive a film. These assertions are the rule rather than the seven
 * rows: the request names the card it was written for, a corpus row and a curated entry are addressed
 * differently, a card that does not exist or already carries a film is refused before a render is spent,
 * and a second call for the same card is a no-op rather than a second film.
 */
import assert from "node:assert/strict";

import { buildCardFilmRequest, requestFilmForCard, surahFromCardSources, targetFilmSeconds, type CardFilmSource } from "../../src/features/videos/services/card-film-request";

// A request's `duration` is the film's length, not the catalogue's. The card rows carry 720/600/420 as
// their catalogue duration; copying that onto a request would ask for a twelve-minute film to carry a
// 457-character script. The default is the seeder's own target and clamp.
assert.equal(targetFilmSeconds({}), 18);
assert.equal(targetFilmSeconds({ AUTO_VIDEO_SECONDS: "30" }), 30);
assert.equal(targetFilmSeconds({ AUTO_VIDEO_SECONDS: "600" }), 45, "the seeder clamps to 45, so this does too");
assert.equal(targetFilmSeconds({ AUTO_VIDEO_SECONDS: "1" }), 10);
assert.equal(targetFilmSeconds({ AUTO_VIDEO_SECONDS: "not a number" }), 18, "a bad env value falls back rather than producing NaN");
{
  const plan = buildCardFilmRequest({ cardSlug: "story-yusuf-patience", source: { id: "curated-story-yusuf", title: "يوسف", category: "story" } });
  assert.ok(plan.ok);
  if (plan.ok) assert.ok(Number(plan.payload.duration) <= 45, "a card film is never asked to be twelve minutes long by default");
}

// The al-asr card declares the surah it narrates in its own sources, so the quran branch does not need a
// mapping table invented for it.
assert.equal(
  surahFromCardSources({ sources: [{ label: "سورة العصر — القرآن الكريم", url: "https://quran.com/103" }] }),
  103,
  "a card that names quran.com/103 narrates surah 103",
);
assert.equal(surahFromCardSources({ sources: [{ url: "https://quran.com/12/4-18" }] }), null, "a span is not a whole surah");
assert.equal(surahFromCardSources({ sources: [{ url: "https://sunnah.com/bukhari:6306" }] }), null, "a hadith link names no surah");
assert.equal(surahFromCardSources({ sources: [] }), null);
assert.equal(surahFromCardSources({}), null);
assert.equal(surahFromCardSources(null), null);

const STORY: CardFilmSource = {
  id: "curated-story-yusuf",
  title: "يوسف عليه السلام: الصبر الذي لا يبرر الخطأ",
  category: "story",
  sourceUrl: "https://quran.com/12/4-18",
  sourceLabel: "سورة يوسف — الآيات ٤–١٨",
};

// ── the plan ──────────────────────────────────────────────────────────────────────────────────
{
  const plan = buildCardFilmRequest({ cardSlug: "  Story-Yusuf-Patience  ", source: STORY });
  assert.ok(plan.ok, "a slug and a source are enough to plan a request");
  if (plan.ok) {
    const content = plan.payload.content as Record<string, unknown>;
    assert.equal(content.cardSlug, "story-yusuf-patience", "the card slug is normalised the way the reader normalises it");
    assert.equal(content.curatedSourceId, "curated-story-yusuf", "a curated entry is addressed by its id");
    assert.equal("sourceId" in content, false, "a curated id must not be written as a corpus uuid");
    assert.equal(plan.payload.status, "pending");
    assert.equal(plan.payload.automation_key, "card:story-yusuf-patience", "the default key names the card, so a retry is a no-op");
  }
}

// A corpus row is a uuid, and it is written to sourceId the way every seeder writes it.
{
  const plan = buildCardFilmRequest({
    cardSlug: "adhkar-after-prayer",
    source: { id: "c6693c4f-9cf1-4462-803a-23543f1b415f", title: "الأذكار بعد الصلاة", category: "adhkar" },
  });
  assert.ok(plan.ok);
  if (plan.ok) {
    const content = plan.payload.content as Record<string, unknown>;
    assert.equal(content.sourceId, "c6693c4f-9cf1-4462-803a-23543f1b415f");
    assert.equal("curatedSourceId" in content, false);
  }
}

// A slug that is not a slug, a source with no id, a source with no title: each refused by name.
for (const bad of ["Story Yusuf", "../videos/x", "", "   "]) {
  const plan = buildCardFilmRequest({ cardSlug: bad, source: STORY });
  assert.equal(plan.ok, false, `refused: ${String(bad)}`);
  if (!plan.ok) assert.match(plan.reason, /not a card slug/);
}
{
  const noSource = buildCardFilmRequest({ cardSlug: "story-yusuf-patience", source: { ...STORY, id: "" } });
  assert.equal(noSource.ok, false);
  if (!noSource.ok) assert.match(noSource.reason, /names no source/);
  const noTitle = buildCardFilmRequest({ cardSlug: "story-yusuf-patience", source: { ...STORY, title: "  " } });
  assert.equal(noTitle.ok, false);
  if (!noTitle.ok) assert.match(noTitle.reason, /no title/);
}

// ── the producer, over a fake store ───────────────────────────────────────────────────────────
type Call = { path: string; method: string; body: Record<string, unknown> | null };
function fakeStore(options: {
  card: { id: string; slug: string; metadata: Record<string, unknown> | null } | null;
  existingRequest?: { id: string } | null;
}) {
  const calls: Call[] = [];
  const request = async <T,>(path: string, init?: { method?: string; headers?: Record<string, string>; body?: string | null }): Promise<T> => {
    calls.push({ path, method: init?.method ?? "GET", body: init?.body ? JSON.parse(init.body) : null });
    if (path.startsWith("/rest/v1/videos")) return (options.card ? [options.card] : []) as unknown as T;
    if (path.startsWith("/rest/v1/video_generation_requests?automation_key")) {
      return (options.existingRequest ? [options.existingRequest] : []) as unknown as T;
    }
    if (init?.method === "POST") return [{ id: "req-1" }] as unknown as T;
    return [] as unknown as T;
  };
  return { request, calls };
}

// The happy path: one POST, and it carries the card.
{
  const store = fakeStore({ card: { id: "c1", slug: "story-yusuf-patience", metadata: {} } });
  const outcome = await requestFilmForCard({ cardSlug: "story-yusuf-patience", source: STORY, request: store.request });
  assert.deepEqual(outcome, { status: "created", cardSlug: "story-yusuf-patience", automationKey: "card:story-yusuf-patience", requestId: "req-1" });
  const post = store.calls.find((call) => call.method === "POST");
  assert.ok(post, "the request is created");
  assert.equal((post!.body?.content as Record<string, unknown>).cardSlug, "story-yusuf-patience");
  // The row the shared writer posts, not one of our own: the idempotency key, the film's length, and
  // the hashes a later reader needs all come from createVideoGenerationRequest.
  assert.equal(post!.body?.automation_key, "card:story-yusuf-patience", "the key reaches the column through the shared writer");
  assert.equal(post!.body?.duration, 18, "the film's length reaches the column through the shared writer");
  assert.equal(typeof post!.body?.film_hash, "string", "the shared writer stamps the film hash");
}

// A card that does not exist is refused before a request is created.
{
  const store = fakeStore({ card: null });
  const outcome = await requestFilmForCard({ cardSlug: "story-yusuf-patience", source: STORY, request: store.request });
  assert.equal(outcome.status, "refused");
  assert.equal(store.calls.filter((call) => call.method === "POST").length, 0);
}

// A card that already carries a film is refused: one card is one film, and the publish path would refuse
// the link anyway, so creating the request would spend a render to be refused later.
{
  const store = fakeStore({ card: { id: "c1", slug: "story-yusuf-patience", metadata: { videoGenerationRequestId: "other-request" } } });
  const outcome = await requestFilmForCard({ cardSlug: "story-yusuf-patience", source: STORY, request: store.request });
  assert.equal(outcome.status, "refused");
  if (outcome.status === "refused") assert.match(outcome.reason, /already carries the film other-request/);
  assert.equal(store.calls.filter((call) => call.method === "POST").length, 0);
}

// A second call with the same automation key is a no-op rather than a second film for one card.
{
  const store = fakeStore({ card: { id: "c1", slug: "story-yusuf-patience", metadata: {} }, existingRequest: { id: "req-1" } });
  const outcome = await requestFilmForCard({ cardSlug: "story-yusuf-patience", source: STORY, request: store.request });
  assert.equal(outcome.status, "exists");
  assert.equal(store.calls.filter((call) => call.method === "POST").length, 0);
}

console.log("card film request: names its card, refuses a missing or already-claimed card, and is idempotent.");
