import assert from "node:assert/strict";
import { createHash } from "node:crypto";

// The publisher's own guard checks the media host; the test states the same configuration the
// deployment has so a Cloudinary URL is judged the way it is judged in production.
process.env.CLOUDINARY_CLOUD_NAME ??= "dcuveyab9";

/**
 * An episode that is finished has to be publishable from the library.
 *
 * The trap this file exists to hold shut: the only placement path before this one refused any film
 * it could not match to a clay-series manifest by sha256, and none of the 71 Manus prophet films has
 * one. So these cases assert three things - the row is written from the episode's own sources, the
 * row carries no fabricated approval or manifest, and a second press does not put the film on the
 * channel twice.
 */

const {
  assertStudioEpisodeSlotFree,
  buildStudioEpisodeQueueRow,
  parseStudioPublishTime,
  placeStudioEpisodeForPublish,
  resolveStudioEpisodeSlot,
  studioEpisodeAutomationKey,
  studioEpisodeCaption,
  studioEpisodeSlotVerdict,
  sectionOf,
  sourceLinksOf,
  StudioEpisodePlacementError,
  STUDIO_EPISODE_CONTENT_TYPE,
  STUDIO_EPISODE_PLACEMENT_KEY,
} = await import("../../src/features/studio/services/studio-episode-placement");

const FILM_SHA = createHash("sha256").update("adam, the cut that shipped").digest("hex");
const FILM_URL =
  "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/prophets-manus_manus-prophet-stories-ep01.mp4";
const EPISODE_ID = "7daa5b61-4c63-4979-a167-187bc30c8743";
const REQUEST_ID = "04ff51c9-480d-41d9-acb3-823c0464b897";

const SCRIPT = [
  "# الحلقة الأولى: آدم عليه السلام",
  "",
  "الموضوع: آدم عليه السلام، أول البشر.",
  "",
  "المصادر القرآنية الأساسية:",
  "",
  "- سورة البقرة 2:30-39",
  " https://quran.com/al-baqarah/30-39",
  "- سورة الأعراف 7:11-27",
  " https://quran.com/al-araf/11-27",
  "",
  "## الوصف المنشور",
  "بسم الله الرحمن الرحيم.",
  "",
  "في الحلقة الأولى من سلسلة قصص الأنبياء والرسل، نتعرف على قصة آدم عليه السلام كما وردت في القرآن.",
  "",
  "المصادر القرآنية:",
  "سورة البقرة 2:30-39",
  "",
  "#قصص_الأنبياء #آدم_عليه_السلام",
  "",
  "## الوسوم",
  "#قصص_الأنبياء #آدم_عليه_السلام",
  "",
  "## روابط المصادر",
  "- https://quran.com/al-baqarah/30-39",
  "- https://quran.com/al-araf/11-27",
].join("\n");

const placement = (over: Record<string, unknown> = {}) => ({
  episode: {
    id: EPISODE_ID,
    partNumber: 1,
    episodeNumber: 1,
    status: "ready",
    scenarioId: "f1f1f1f1-1111-4111-8111-111111111111",
    videoId: "651dc21b-1b02-41bd-9d78-073e9ba9d315",
    requestId: null,
  },
  series: { id: "7daa5b61-4c63-4979-a167-187bc30c8743", slug: "manus-prophet-stories", nameAr: "قصص الأنبياء والرسل" },
  scenario: { id: "f1f1f1f1-1111-4111-8111-111111111111", title: "قصة آدم عليه السلام", body: SCRIPT },
  film: {
    id: "651dc21b-1b02-41bd-9d78-073e9ba9d315",
    title: "قصة آدم عليه السلام | الحلقة الأولى من سلسلة قصص الأنبياء والرسل",
    videoUrl: FILM_URL,
    durationSeconds: 98,
    sha256: FILM_SHA,
    sourceCitation: "سورة الأعراف 7:11-27؛ سورة البقرة 2:30-39؛ سورة طه 20:115-123",
    hashtags: "#قصص_الأنبياء #آدم_عليه_السلام",
    published: false,
  },
  placedBy: "Muhammed Abdulkader",
  placedAt: "2026-12-29T02:00:00.000Z",
  ...over,
});

// 1. The row is a film row the publisher already knows how to claim, and it says what it is.
{
  const row = buildStudioEpisodeQueueRow(placement());
  assert.equal(row.content_type, STUDIO_EPISODE_CONTENT_TYPE, "a studio episode publishes as its own content type");
  assert.ok(row.content_type.endsWith("_video"), "the content type must be one the publisher treats as a film");
  assert.deepEqual(row.target_platforms, ["youtube", "facebook_reels"], "a vertical film reaches YouTube and Reels");
  assert.equal(row.status, "queued", "a placement queues; it does not publish");
  assert.equal(row.video_url, FILM_URL);
  assert.equal(row.metadata.videoFormat, "vertical");
  assert.equal(row.metadata.audience, "general");
  assert.equal(row.metadata.sourceHash, FILM_SHA, "the film's bytes are its identity, so the same film cannot go twice");
  const record = row.metadata[STUDIO_EPISODE_PLACEMENT_KEY] as Record<string, unknown>;
  assert.equal(record.episodeId, EPISODE_ID);
  assert.equal(record.seriesSlug, "manus-prophet-stories");
  assert.equal(record.filmSha256, FILM_SHA);
  assert.equal(record.durationSeconds, 98);
  assert.match(String(record.sourceCitation), /سورة البقرة/u);
  assert.deepEqual(record.sourceLinks, ["https://quran.com/al-baqarah/30-39", "https://quran.com/al-araf/11-27"]);
  assert.equal(record.placedBy, "Muhammed Abdulkader");
}

// 2. No fabricated approval and no clay manifest: the check that never ran is not written as if it had.
{
  const row = buildStudioEpisodeQueueRow(placement());
  assert.equal(row.metadata.manualEpisodeApproval, undefined, "this path must not invent a manual-episode approval");
  const serialized = JSON.stringify(row.metadata);
  assert.ok(!serialized.includes("clay-series/manifests"), "no clay manifest may be named on a studio episode");
}

// 3. The caption is the episode's own published description, sources and hashtags included.
{
  const row = buildStudioEpisodeQueueRow(placement());
  assert.match(row.body, /بسم الله الرحمن الرحيم/u, "the script's published description is the caption");
  assert.match(row.body, /#قصص_الأنبياء/u, "the hashtags travel with it");
  assert.ok(!row.body.includes("## الوسوم"), "the caption stops at the next heading");
  assert.ok(row.body.length <= 5000, "a caption has to fit the platform's limit");
}

// 3b. A script with no published-description section still goes out with its citation, not with nothing.
{
  const caption = studioEpisodeCaption({
    title: "قصة آدم عليه السلام",
    seriesNameAr: "قصص الأنبياء والرسل",
    partNumber: 1,
    episodeNumber: 1,
    scenarioBody: "# الحلقة الأولى\n\nالموضوع: آدم.",
    sourceCitation: "سورة البقرة 2:30-39",
    hashtags: "#قصص_الأنبياء",
  });
  assert.match(caption, /قصص الأنبياء والرسل/u);
  assert.match(caption, /سورة البقرة/u, "the citation is never dropped from a prophet story");
  assert.match(caption, /#قصص_الأنبياء/u);
}

// 3c. The helpers read what they say they read.
{
  assert.equal(sectionOf(SCRIPT, "الوسوم"), "#قصص_الأنبياء #آدم_عليه_السلام");
  assert.equal(sectionOf(SCRIPT, "غير موجود"), null);
  assert.deepEqual(sourceLinksOf("x https://quran.com/yusuf/23-35، y https://quran.com/yusuf/23-35"), [
    "https://quran.com/yusuf/23-35",
  ]);
}

// 4. The refusals: nothing is written for an episode that cannot honestly be placed.
{
  const refusals: Array<[string, Record<string, unknown>]> = [
    ["episode_not_ready", { episode: { ...placement().episode, status: "scenario_ready" } }],
    ["episode_has_no_film", { episode: { ...placement().episode, videoId: null }, film: null }],
    ["film_url_not_publishable", { film: { ...placement().film, videoUrl: "https://example.test/film.mp4" } }],
    ["film_url_not_publishable", { film: { ...placement().film, videoUrl: "http://res.cloudinary.com/dcuveyab9/video/upload/a.mp4" } }],
    ["film_url_missing", { film: { ...placement().film, videoUrl: null } }],
    ["film_sha256_missing", { film: { ...placement().film, sha256: null } }],
    ["duration_invalid", { film: { ...placement().film, durationSeconds: 0 } }],
    ["scenario_missing", { scenario: null }],
    ["sources_missing", {
      film: { ...placement().film, sourceCitation: null },
      scenario: { id: "f1f1f1f1-1111-4111-8111-111111111111", title: "بلا مصدر", body: "# الحلقة\n\nلا مصدر هنا." },
    }],
    ["placed_by_not_a_person", { placedBy: "system" }],
    ["title_too_long", { film: { ...placement().film, title: "ط".repeat(101) } }],
  ];
  for (const [reason, override] of refusals) {
    assert.throws(
      () => buildStudioEpisodeQueueRow(placement(override) as never),
      (error: unknown) => error instanceof StudioEpisodePlacementError && error.reason === reason,
      "expected a refusal named " + reason,
    );
  }
}

// 5. A second press finds the row the first one wrote and writes nothing else.
{
  const writes: Array<{ path: string; init?: RequestInit }> = [];
  const adminRequest = async (path: string, init?: RequestInit): Promise<any> => {
    writes.push({ path, init });
    if (path.startsWith("/rest/v1/social_publish_queue?automation_key=eq.")) {
      return [{ id: "row-1", status: "queued", scheduled_at: "2026-12-29T16:00:00.000Z" }];
    }
    return null;
  };
  const result = await placeStudioEpisodeForPublish(
    placement(),
    adminRequest,
    async () => {
      throw new Error("a press that finds the row must not create a second generation request");
    },
    async () => {
      throw new Error("a press that finds the row must not spend a slot");
    },
  );
  assert.equal(result.status, "already_queued");
  assert.equal(result.queueRowId, "row-1");
  assert.equal(result.scheduledAt, "2026-12-29T16:00:00.000Z");
  assert.equal(writes.filter((write) => write.init?.method === "POST").length, 0, "no second row for an episode already placed");
}

// 6. A first press writes one row, on a slot, pointing at a real generation request.
{
  const writes: Array<{ path: string; init?: RequestInit }> = [];
  const adminRequest = async (path: string, init?: RequestInit): Promise<any> => {
    writes.push({ path, init });
    if (path.startsWith("/rest/v1/social_publish_queue?")) return [];
    if (path === "/rest/v1/social_publish_queue") return [{ id: "row-2", status: "queued", scheduled_at: null }];
    return null;
  };
  const result = await placeStudioEpisodeForPublish(
    placement(),
    adminRequest,
    async () => REQUEST_ID,
    async () => "2026-12-29T16:00:00.000Z",
  );
  assert.equal(result.status, "queued");
  assert.equal(result.queueRowId, "row-2");
  assert.equal(result.scheduledAt, "2026-12-29T16:00:00.000Z");
  assert.equal(result.requestCreated, true);
  const post = writes.find((write) => write.path === "/rest/v1/social_publish_queue" && write.init?.method === "POST");
  assert.ok(post, "the placement writes the queue row");
  const body = JSON.parse(String(post!.init?.body));
  assert.equal(body.content_id, REQUEST_ID, "the row points at the generation request, as the database guard requires");
  assert.equal(body.scheduled_at, "2026-12-29T16:00:00.000Z");
  assert.equal(body.automation_key, studioEpisodeAutomationKey(EPISODE_ID));
}

// 7. A press that cannot get a slot writes nothing at all.
{
  const writes: Array<{ path: string; init?: RequestInit }> = [];
  const adminRequest = async (path: string, init?: RequestInit): Promise<any> => {
    writes.push({ path, init });
    if (path.startsWith("/rest/v1/social_publish_queue?")) return [];
    return null;
  };
  await assert.rejects(
    () =>
      placeStudioEpisodeForPublish(
        placement(),
        adminRequest,
        async () => REQUEST_ID,
        async () => null,
      ),
    (error: unknown) => error instanceof StudioEpisodePlacementError && error.reason === "no_publish_slot",
  );
  assert.equal(
    writes.filter((write) => write.path === "/rest/v1/social_publish_queue" && write.init?.method === "POST").length,
    0,
    "a row with no slot is not written",
  );
}

// 8. The slot comes from the schedule the control centre edits, read against the queue's own rows.
{
  const slotRows = [
    { id: "s1", minute_of_day: 390, days_of_week: [0, 1, 2, 3, 4, 5, 6], enabled: true },
    { id: "s2", minute_of_day: 480, days_of_week: [0, 1, 2, 3, 4, 5, 6], enabled: true },
    { id: "s3", minute_of_day: 1080, days_of_week: [0, 1, 2, 3, 4, 5, 6], enabled: true },
    { id: "s4", minute_of_day: 1200, days_of_week: [0, 1, 2, 3, 4, 5, 6], enabled: true },
  ];
  const adminRequest = async (path: string): Promise<any> => {
    if (path.startsWith("/rest/v1/video_publish_slots")) return slotRows;
    if (path.startsWith("/rest/v1/social_publish_queue")) return [];
    return null;
  };
  const slot = await resolveStudioEpisodeSlot({
    targets: ["youtube", "facebook_reels"],
    request: adminRequest,
    now: new Date("2026-12-29T02:00:00.000Z"), // 04:00 Cairo, before the first slot of the day
  });
  assert.equal(slot, "2026-12-29T04:30:00.000Z", "06:30 Cairo is the first free slot of that day");
}

// 9. An empty schedule is not a default time: it is a refusal to name one.
{
  const adminRequest = async (path: string): Promise<any> => {
    if (path.startsWith("/rest/v1/video_publish_slots")) return [];
    if (path.startsWith("/rest/v1/social_publish_queue")) return [];
    return null;
  };
  await assert.rejects(
    () => resolveStudioEpisodeSlot({ targets: ["youtube"], request: adminRequest, now: new Date("2026-12-29T02:00:00.000Z") }),
    /video_publish_slots has no enabled slots/u,
  );
}

// The schedule every case below reads: the four daily Cairo times, every day of the week.
const SLOT_ROWS = [
  { id: "s1", minute_of_day: 390, days_of_week: [0, 1, 2, 3, 4, 5, 6], enabled: true },
  { id: "s2", minute_of_day: 480, days_of_week: [0, 1, 2, 3, 4, 5, 6], enabled: true },
  { id: "s3", minute_of_day: 1080, days_of_week: [0, 1, 2, 3, 4, 5, 6], enabled: true },
  { id: "s4", minute_of_day: 1200, days_of_week: [0, 1, 2, 3, 4, 5, 6], enabled: true },
];

// 10. A chosen time that is free is written exactly, and the allocator is never asked for one.
{
  const CHOSEN = "2026-12-31T16:00:00.000Z"; // 18:00 Cairo, Thursday
  const writes: Array<{ path: string; init?: RequestInit }> = [];
  const checked: Array<{ at: string; targets: string[] }> = [];
  const adminRequest = async (path: string, init?: RequestInit): Promise<any> => {
    writes.push({ path, init });
    if (path.startsWith("/rest/v1/social_publish_queue?")) return [];
    if (path === "/rest/v1/social_publish_queue") return [{ id: "row-3", status: "queued", scheduled_at: CHOSEN }];
    return null;
  };
  const result = await placeStudioEpisodeForPublish(
    placement({ scheduledAt: CHOSEN }) as never,
    adminRequest,
    async () => REQUEST_ID,
    async () => {
      throw new Error("a chosen time must not be replaced by the allocator's answer");
    },
    async (row, scheduledAt) => {
      checked.push({ at: scheduledAt, targets: [...row.target_platforms] });
    },
  );
  assert.equal(result.scheduledAt, CHOSEN, "the chosen time is the time written");
  assert.deepEqual(
    checked,
    [{ at: CHOSEN, targets: ["youtube", "facebook_reels"] }],
    "the chosen time is checked against the queue before it is written",
  );
  const post = writes.find((write) => write.path === "/rest/v1/social_publish_queue" && write.init?.method === "POST");
  assert.ok(post, "the placement writes the queue row");
  assert.equal(JSON.parse(String(post!.init?.body)).scheduled_at, CHOSEN, "the row carries the minute that was chosen");
}

// 11. A chosen time that is held is refused with the reason, and nothing at all is written.
{
  const HELD = "2026-12-31T16:00:00.000Z";
  const writes: Array<{ path: string; init?: RequestInit }> = [];
  let requestCreated = false;
  const adminRequest = async (path: string, init?: RequestInit): Promise<any> => {
    writes.push({ path, init });
    if (path.startsWith("/rest/v1/social_publish_queue?")) return [];
    return null;
  };
  await assert.rejects(
    () =>
      placeStudioEpisodeForPublish(
        placement({ scheduledAt: HELD }) as never,
        adminRequest,
        async () => {
          requestCreated = true;
          return REQUEST_ID;
        },
        async () => {
          throw new Error("a refused time must not be moved to another slot");
        },
        async () => {
          throw new StudioEpisodePlacementError("slot_taken", "The time is already held.");
        },
      ),
    (error: unknown) => error instanceof StudioEpisodePlacementError && error.reason === "slot_taken",
    "a held time is refused, not written",
  );
  assert.equal(requestCreated, false, "a refused time must not create a generation request");
  assert.equal(
    writes.filter((write) => write.path === "/rest/v1/social_publish_queue" && write.init?.method === "POST").length,
    0,
    "a refused time writes no row",
  );
}

// 12. No time still falls back to the allocator, and there is nothing to check.
{
  const writes: Array<{ path: string; init?: RequestInit }> = [];
  let checked = 0;
  const adminRequest = async (path: string, init?: RequestInit): Promise<any> => {
    writes.push({ path, init });
    if (path.startsWith("/rest/v1/social_publish_queue?")) return [];
    if (path === "/rest/v1/social_publish_queue") return [{ id: "row-4", status: "queued", scheduled_at: null }];
    return null;
  };
  const result = await placeStudioEpisodeForPublish(
    placement(),
    adminRequest,
    async () => REQUEST_ID,
    async () => "2026-12-30T14:00:00.000Z",
    async () => {
      checked += 1;
    },
  );
  assert.equal(result.scheduledAt, "2026-12-30T14:00:00.000Z", "with no chosen time the allocator still decides");
  assert.equal(checked, 0, "there is no chosen time to check");
}

// 13. A chosen time with no check is refused rather than written unchecked: the module accepts any date.
{
  const writes: Array<{ path: string; init?: RequestInit }> = [];
  const adminRequest = async (path: string, init?: RequestInit): Promise<any> => {
    writes.push({ path, init });
    if (path.startsWith("/rest/v1/social_publish_queue?")) return [];
    return null;
  };
  await assert.rejects(
    () =>
      placeStudioEpisodeForPublish(
        placement({ scheduledAt: "2026-12-31T16:00:00.000Z" }) as never,
        adminRequest,
        async () => REQUEST_ID,
        async () => "2026-12-30T14:00:00.000Z",
      ),
    (error: unknown) => error instanceof StudioEpisodePlacementError && error.reason === "slot_check_missing",
    "an unchecked chosen time is refused",
  );
  assert.equal(writes.filter((write) => write.path === "/rest/v1/social_publish_queue").length, 0, "nothing is written");
}

// 14. The check asks the publisher's own reservation rule and names the row that holds the minute.
{
  const now = new Date("2026-12-30T10:00:00.000Z"); // 12:00 Cairo
  const queue = [
    {
      id: "hold-1",
      status: "queued",
      target_platforms: ["youtube", "facebook_reels"],
      scheduled_at: "2026-12-31T16:00:00.000Z",
      published_at: null,
      created_at: "2026-12-29T17:20:00.000Z",
    },
  ];
  const adminRequest = async (path: string): Promise<any> => {
    if (path.startsWith("/rest/v1/video_publish_slots")) return SLOT_ROWS;
    if (path.startsWith("/rest/v1/social_publish_queue")) return queue;
    return null;
  };
  await assert.rejects(
    () =>
      assertStudioEpisodeSlotFree({
        scheduledAt: "2026-12-31T16:00:00.000Z",
        targets: ["youtube", "facebook_reels"],
        request: adminRequest,
        now,
      }),
    (error: unknown) =>
      error instanceof StudioEpisodePlacementError &&
      error.reason === "slot_taken" &&
      error.message.includes("hold-1") &&
      error.message.includes("18:00 Cairo"),
    "a held minute is refused, and the refusal names the row holding it and the time in Cairo",
  );
  const free = await studioEpisodeSlotVerdict({
    scheduledAt: "2026-12-30T16:00:00.000Z", // the same clock on the day before: nothing holds it
    targets: ["youtube", "facebook_reels"],
    request: adminRequest,
    now,
  });
  assert.equal(free.ok, true, "a minute nothing holds is free");
}

// 15. A time inside the publisher's lead is refused by name, not written.
{
  const now = new Date("2026-12-30T10:00:00.000Z");
  const adminRequest = async (path: string): Promise<any> => {
    if (path.startsWith("/rest/v1/video_publish_slots")) return SLOT_ROWS;
    if (path.startsWith("/rest/v1/social_publish_queue")) return [];
    return null;
  };
  const verdict = await studioEpisodeSlotVerdict({
    scheduledAt: "2026-12-30T10:05:00.000Z",
    targets: ["youtube"],
    request: adminRequest,
    now,
  });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.ok === false ? verdict.reason : "", "slot_too_soon");
}

// 16. A typed time is Cairo wall clock; a day that does not exist is refused, not rolled over.
{
  assert.equal(parseStudioPublishTime("2026-12-31T18:00"), "2026-12-31T16:00:00.000Z", "18:00 Cairo in December is 16:00Z");
  assert.equal(parseStudioPublishTime(""), null, "empty means no time chosen");
  assert.equal(parseStudioPublishTime(null), null, "a missing field means no time chosen");
  assert.equal(
    parseStudioPublishTime("2026-12-31T16:00:00.000Z"),
    "2026-12-31T16:00:00.000Z",
    "an instant that carries its zone is taken as written",
  );
  assert.throws(
    () => parseStudioPublishTime("2026-02-31T10:00"),
    (error: unknown) => error instanceof StudioEpisodePlacementError && error.reason === "scheduled_at_invalid",
    "a date that does not exist is refused",
  );
  assert.throws(
    () => parseStudioPublishTime("بكرة الصبح"),
    (error: unknown) => error instanceof StudioEpisodePlacementError && error.reason === "scheduled_at_invalid",
    "a time that is not a date is refused",
  );
}

console.log("studio-episode-placement: all cases passed");
