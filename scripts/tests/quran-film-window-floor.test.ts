/**
 * Which quran films the floor applies to, and where the seeder refuses a span it cannot fill.
 *
 * The quran window has a floor of its own (QURAN_MIN_NARRATION_SECONDS, 30) and the render ceiling above it.
 * The floor is a floor on a SPAN - a passage somebody chose out of a chapter - and not on a film, because a
 * whole chapter's length is the surah's: Al-Ikhlas is 25.4 seconds and Al-Kawthar 26.6, and holding those to
 * a thirty-second floor would refuse three of the bundled chapters for being the length they are.
 *
 * So two things have to hold, and both are checked here:
 *   1. the gate tells a span from a whole chapter by reading the row, not by reading the category: a window
 *      writes quranWindow and the two cut points, a chapter writes neither;
 *   2. the seeder refuses a span whose own recitation cannot reach the floor, before a row exists, rather
 *      than letting the render spend three attempts to be refused for the length it was cut to.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  AUTO_FILM_MAX_SECONDS,
  AUTO_FILM_MIN_SECONDS,
  QURAN_FILM_MAX_SECONDS,
  QURAN_FILM_MIN_SECONDS,
} from "../../src/features/videos/services/video-auto-approval";
import {
  decideFromRender,
  factsFromRenderContent,
} from "../../src/features/videos/services/video-auto-approval-wiring";
import { QURAN_MIN_NARRATION_SECONDS } from "../../src/features/videos/services/quran-verse-span";

/** The QA snapshot shape the render writes: the film's own reported length, then the picture numbers. */
const qaFor = (durationSeconds: number) => ({
  media: { durationSeconds },
  measurements: { firstFrameLuma: 41, motionShare: 0.85 },
});

const baseContent = (durationSeconds: number) => ({
  sourceLabel: "Tanzil",
  reciterSource: "aqib-azeez-cc0",
  audioUrl: "bundled-quran://surah/112",
  autoApprovalVerseCheck: { state: "match", detail: "4 of 4 ayahs matched" },
  videoTechnicalQa: qaFor(durationSeconds),
});

// --- the facts the gate reads off the row ---

const spanRow = factsFromRenderContent({
  title: "سورة الإخلاص، الآيات ١-٢",
  description: "سورة الإخلاص، الآيات ١-٢ من مصحف ذِكر.",
  content: {
    ...baseContent(15.367),
    quranWindow: { fromAyah: 1, toAyah: 2 },
    audioStartMs: 0,
    audioEndMs: 14_510,
  },
  renderDurationMs: 15_367,
  templateVersion: "manual-episode-v1",
  category: "quran",
});
assert.equal(spanRow.media.quranSpan, true, "a row that names a window and its cut points is a span");

const chapterRow = factsFromRenderContent({
  title: "سورة الإخلاص — الآيات ١-٤",
  description: "تلاوة كاملة لسورة الإخلاص من مصحف ذِكر.",
  content: baseContent(25.443),
  renderDurationMs: 25_443,
  templateVersion: "manual-episode-v1",
  category: "quran",
});
assert.equal(chapterRow.media.quranSpan, undefined, "a row that names no window is the whole chapter, not a span of it");

// A window that carried no cut points is still a span: the row named the passage it films.
const windowOnly = factsFromRenderContent({
  title: "سورة المسد، الآية ٥",
  description: "سورة المسد، الآية ٥ من مصحف ذِكر.",
  content: { ...baseContent(10), quranWindow: { fromAyah: 5, toAyah: 5 } },
  renderDurationMs: 10_000,
  templateVersion: "manual-episode-v1",
  category: "quran",
});
assert.equal(windowOnly.media.quranSpan, true);

// --- the decisions those rows produce ---

const refusedSpan = decideFromRender(spanRow);
assert.equal(refusedSpan.approved, false, "15.4 seconds of a chosen passage is under the floor");
assert.equal(!refusedSpan.approved && refusedSpan.gate, "media");
assert.match(!refusedSpan.approved ? refusedSpan.reason : "", /15\.4s long/);
const refusedThreshold =
  refusedSpan.record.gates.find((gate) => gate.id === "media")?.threshold ?? "";
// The envelope lost its ceiling on 2027-01-01: a film is not refused for its length, and the one rule the
// owner kept is that a quran film is never under a minute. So the record names the floor and says there is
// no ceiling - and the guard is that it names the rule that produced the refusal, not the spelling of a
// window that no longer exists.
assert.match(
  refusedThreshold,
  new RegExp(`quran span: at least ${QURAN_FILM_MIN_SECONDS}s`),
  "the record names the quran span floor, so the refusal can be re-examined against the rule that produced it",
);
assert.match(
  refusedThreshold,
  /no ceiling/,
  "and says the ceiling is gone rather than leaving a reader to assume the old 135s bound",
);
assert.equal(QURAN_FILM_MIN_SECONDS, QURAN_MIN_NARRATION_SECONDS, "the gate's floor is the recitation floor, not a second number");

// A long-form row is still a quran span, and the span floor is about how much recitation the film carries
// rather than about what length class the row declares. Asked the other way round - the class first - this
// film was approved at 15.4 seconds because "long" hands out a floor of zero.
const longFormSpan = factsFromRenderContent({
  title: "سورة الإخلاص، الآيات ١-٢",
  description: "سورة الإخلاص، الآيات ١-٢ من مصحف ذِكر.",
  content: {
    ...baseContent(15.367),
    longForm: true,
    quranWindow: { fromAyah: 1, toAyah: 2 },
    audioStartMs: 0,
    audioEndMs: 14_510,
  },
  renderDurationMs: 15_367,
  templateVersion: null,
  category: "quran",
});
assert.equal(longFormSpan.media.quranSpan, true, "a long-form row that names a window is still a span");
const refusedLongFormSpan = decideFromRender(longFormSpan);
assert.equal(
  refusedLongFormSpan.approved,
  false,
  "15.4 seconds of a chosen passage is under the floor even when the row declares itself long-form",
);
assert.match(!refusedLongFormSpan.approved ? refusedLongFormSpan.reason : "", /15\.4s long/);

const approvedChapter = decideFromRender(chapterRow);
assert.equal(
  approvedChapter.approved,
  true,
  "Al-Ikhlas filmed whole is 25.4 seconds and is a film: the span floor has nothing to say about it",
);

// The other film from 2026-12-21: the first attempt measured 33.4 seconds, which the shorts envelope refused
// and the quran window used to accept. Since the floor moved to a minute it refuses that too.
const firstAttempt = decideFromRender(
  factsFromRenderContent({
    title: "سورة المسد، الآية ٥",
    description: "سورة المسد، الآية ٥ من مصحف ذِكر.",
    content: {
      ...baseContent(33.4),
      audioUrl: "bundled-quran://surah/111",
      quranWindow: { fromAyah: 5, toAyah: 5 },
      audioStartMs: 34_860,
      audioEndMs: 39_760,
    },
    renderDurationMs: 33_400,
    templateVersion: "manual-episode-v1",
    category: "quran",
  }),
);
// The floor is a minute now: 33.4 seconds is short for a quran span as well, and the refusal names the
// measured length rather than the shorts envelope.
assert.equal(firstAttempt.approved, false, "33.4 seconds is under the one-minute floor and is refused");

// The same span, long enough: a span that clears a minute is approved, so the window still opens.
const longEnough = decideFromRender(
  factsFromRenderContent({
    title: "سورة المسد، الآية ٥",
    description: "سورة المسد، الآية ٥ من مصحف ذِكر.",
    content: {
      ...baseContent(75),
      audioUrl: "bundled-quran://surah/111",
      quranWindow: { fromAyah: 5, toAyah: 5 },
      audioStartMs: 34_860,
      audioEndMs: 109_760,
    },
    renderDurationMs: 75_000,
    templateVersion: "manual-episode-v1",
    category: "quran",
  }),
);
assert.equal(longEnough.approved, true, "a span that clears a minute is inside the quran window");

// The owner's ruling of 2027-01-01 removed the duration rules a film was refused for: what renders
// publishes, and the one length rule he kept is the quran floor asserted above. So a non-quran film of the
// same length is now admitted, and its record says there is no length rule instead of naming an envelope
// that no longer refuses anything. The case is kept, inverted, rather than deleted: it is the half that
// would catch the floor leaking out of quran into every category.
const shortsFilm = decideFromRender(
  factsFromRenderContent({
    title: "ذكر الصباح",
    description: "ذكر الصباح من أذكار الصباح.",
    content: { ...baseContent(33.4), longForm: false },
    renderDurationMs: 33_400,
    templateVersion: "manual-episode-v1",
    category: "adhkar",
  }),
);
assert.equal(shortsFilm.approved, true, "the same 33.4 seconds is admitted for an adhkar film, because no duration rule refuses it now");
const shortsThreshold = shortsFilm.record.gates.find((gate) => gate.id === "media")?.threshold ?? "";
assert.match(shortsThreshold, /^no length rule/, "and the record says there is no length rule rather than naming the old envelope");

// --- the seeder refuses the span at the door ---

const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
const planIndex = worker.indexOf("let filmPlan = planQuranFilm({ window: requestedWindow, verses: surahContent.ayahs });");
assert.ok(planIndex > 0, "the seeder still plans the quran film in one place");
const guardIndex = worker.indexOf('if (filmPlan.kind === "window" && !quranSpanFitsFloor(filmPlan.durationSeconds).ok) {');
assert.ok(guardIndex > planIndex, "the floor is checked on the plan the seeder just made");
const bodyIndex = worker.indexOf("const filmBody = resolveQuranFilmBody({", guardIndex);
assert.ok(
  guardIndex > 0 && bodyIndex > guardIndex,
  "and before the row's body is resolved, so a span that cannot reach the floor never becomes a row",
);
const guard = worker.slice(guardIndex, bodyIndex);
assert.match(
  guard,
  /filmPlan = \{ kind: "chapter" \};/,
  "a span that cannot clear the floor is not seeded as a span: the chapter is filmed whole instead",
);
assert.match(
  guard,
  /filmPlan\.durationSeconds\.toFixed\(1\)/,
  "the refusal names the span's own measured length, the same seconds the render cuts on",
);

console.log(
  "quran-film-window-floor: the floor is a span rule, a whole chapter is measured against the ceiling, and the seeder films the chapter rather than seed a span it cannot fill",
);
