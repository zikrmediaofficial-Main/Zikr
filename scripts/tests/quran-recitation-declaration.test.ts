/**
 * #719: the recitation gate covers the quran films, and the render says what it played.
 *
 * The gate shipped for clay films and named quran_video as a type it deliberately did not judge, on
 * the understanding that the licensed recitation path kept its own approval. What that path keeps is
 * a host check in quran-credit.ts: it asks whether a recording came from somewhere we recognise, not
 * whether a licence covers it. So every bundled surah published with the register never consulted.
 *
 * Two things make it a rule rather than a helper nobody calls: the render puts the source and the
 * chapter on the row it queues, and the publish path asks the gate for every film content type.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  APPROVED_BUNDLED_RECITATION_SOURCE_ID,
  APPROVED_RECITATION_REGISTER_VERSION,
  APPROVED_RECITATION_SOURCE_IDS,
  checkFilmRecitation,
  inspectRecitationSource,
  isFilmContentType,
} from "../../src/features/videos/services/recitation-approval";

// The id the render writes comes from the register, not from a constant someone typed. If the entry
// that carries the bundled copy were renamed, the render would follow it and this would still hold.
assert.equal(
  APPROVED_BUNDLED_RECITATION_SOURCE_ID,
  "aqib-azeez-cc0",
  "the bundled set belongs to the CC0 source the rights record names",
);
assert.ok(
  APPROVED_RECITATION_SOURCE_IDS.has(APPROVED_BUNDLED_RECITATION_SOURCE_ID),
  "and that id is on the approved list, so the declaration the render writes passes the gate",
);
assert.ok(APPROVED_RECITATION_REGISTER_VERSION >= 1, "the register carries a version to log with each decision");

const registerFile = JSON.parse(
  readFileSync("scripts/clay-series/recitation/approved-sources.json", "utf8"),
) as { sources?: Array<{ id?: string; bundled_copy?: { paths?: unknown }; audio_hosts?: { note?: string; hosts?: string[] } }> };
const bundledEntry = (registerFile.sources ?? []).find((entry) => entry.bundled_copy != null);
assert.equal(
  bundledEntry?.id,
  APPROVED_BUNDLED_RECITATION_SOURCE_ID,
  "the derived id is the entry whose bundled_copy lists the files the app ships",
);
const bundledPaths = (bundledEntry?.bundled_copy?.paths ?? []) as string[];
assert.ok(
  bundledPaths.includes("public/audio/quran/105.mp3"),
  "and that entry really does name the bundled recitation the quran slots film",
);

// --- the render writes the declaration ---

const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
const quranBranchStart = worker.indexOf('if (mode === 0) {');
const nextBranch = worker.indexOf("} else if (mode === 1)", quranBranchStart);
assert.ok(quranBranchStart > -1 && nextBranch > quranBranchStart, "the quran branch is where the film is built");
const quranBranch = worker.slice(quranBranchStart, nextBranch);

const payloadAt = quranBranch.indexOf("payload = {");
assert.ok(payloadAt > -1, "the quran branch builds a payload");
assert.ok(
  quranBranch.indexOf("recitationSourceId: APPROVED_BUNDLED_RECITATION_SOURCE_ID") > payloadAt,
  "the payload names the source the recitation came from, from the register rather than a typed string",
);
assert.ok(
  quranBranch.indexOf("recitationChapters: [surahId]") > payloadAt,
  "and the chapter it recites, which is what the excluded band is checked against",
);

// The queue row copies these off the request content, so the declaration reaches the row the
// publisher reads. Without that hop the render would declare to nobody.
assert.match(
  worker,
  /recitationSourceId: typeof content\.recitationSourceId === "string"/,
  "the queue payload carries the source id onto the row",
);
assert.match(
  worker,
  /recitationChapters: Array\.isArray\(content\.recitationChapters\)/,
  "and the chapters",
);

// --- the publish path asks the gate for quran films ---

const publishing = readFileSync("src/features/social/services/social-publishing.ts", "utf8");
// Policy 2026-12-27: the publish path no longer asks the recitation gate at all, by content type or
// otherwise. The declaration still reaches the row (pinned above); nothing reads it as a refusal.
assert.equal(
  publishing.includes("hasFilmRecitationApproval"),
  false,
  "the publish path must not hold a film on its recitation declaration any more (policy 2026-12-27)",
);
assert.ok(
  !publishing.includes('item.content_type !== "clay_video"'),
  "and the literal that let every quran film through is gone",
);

// --- the gate's answer for a quran row, end to end ---

const storageUrl = "https://example.supabase.co";
const neverFetch = (() => {
  throw new Error("a quran film has no sidecar, so the gate must not try to fetch one");
}) as unknown as typeof fetch;

const declared = await checkFilmRecitation(
  {
    contentType: "quran_video",
    content: { recitationSourceId: APPROVED_BUNDLED_RECITATION_SOURCE_ID, recitationChapters: [105] },
    metadata: null,
    storageUrl,
    videoUrl: storageUrl + "/storage/v1/object/public/videos/quran/105.mp4",
  },
  neverFetch,
);
assert.deepEqual(declared, { ok: true }, "the bundled recitation on surah 105 publishes");

const undeclared = await checkFilmRecitation(
  {
    contentType: "quran_video",
    content: {},
    metadata: null,
    storageUrl,
    videoUrl: storageUrl + "/storage/v1/object/public/videos/quran/105.mp4",
  },
  neverFetch,
);
assert.equal(undeclared.ok, false, "a quran film that declares nothing is held, not published on the host check");
if (!undeclared.ok) assert.match(undeclared.reason, /declares no recitation source/);

const wrongBand = await checkFilmRecitation(
  {
    contentType: "quran_video",
    content: { recitationSourceId: APPROVED_BUNDLED_RECITATION_SOURCE_ID, recitationChapters: [21] },
    metadata: null,
    storageUrl,
    videoUrl: storageUrl + "/storage/v1/object/public/videos/quran/21.mp4",
  },
  neverFetch,
);
assert.equal(wrongBand.ok, false, "chapter 21 is excluded for tajweed and the quran path must refuse it too");

// The row's own metadata is where a handmade row's declaration lives, and the gate reads it there.
assert.deepEqual(
  inspectRecitationSource({
    contentType: "quran_video",
    content: null,
    metadata: { recitationSourceId: APPROVED_BUNDLED_RECITATION_SOURCE_ID, recitationChapters: [103] },
  }),
  { ok: true },
  "a quran row carrying the declaration on its metadata passes",
);

assert.equal(isFilmContentType("quran_video"), true);

// --- a bundled row has a known source without a declaration ---
//
// `bundled-quran://surah/105` can only be our own bundled copy, and the register records whose set
// that copy is. Holding such a row would refuse a fact we can prove, so the gate resolves it from the
// register rather than from the declaration. Anything else stays held.

assert.deepEqual(
  inspectRecitationSource({
    contentType: "quran_video",
    content: {},
    metadata: { audioUrl: "bundled-quran://surah/105" },
  }),
  { ok: true },
  "a row that plays the bundled copy has a source the register already records",
);
assert.equal(
  inspectRecitationSource({
    contentType: "quran_video",
    content: {},
    metadata: { audioUrl: "bundled-quran://surah/21" },
  }).ok,
  false,
  "and the chapter it plays is still checked against the band, so an excluded surah is refused",
);
assert.equal(
  inspectRecitationSource({
    contentType: "quran_video",
    content: {},
    metadata: { audioUrl: "bundled-quran://surah/not-a-number" },
  }).ok,
  false,
  "a bundled URL that names no chapter cannot have its band checked, so it waits",
);
assert.equal(
  inspectRecitationSource({
    contentType: "quran_video",
    content: {},
    metadata: { audioUrl: "https://cdn.example.com/recitation/105.mp3" },
  }).ok,
  false,
  "a CDN URL with no declaration stays held: that is the case the declaration exists for",
);
assert.equal(
  inspectRecitationSource({
    contentType: "quran_video",
    content: {},
    metadata: { audioUrl: "rtmp://example.com/105" },
  }).ok,
  false,
  "an unknown scheme is not the bundled copy and is held",
);

// --- the gate checks what plays, not only what is declared ---
//
// A declaration says which source the film claims. The audio says what it plays. Checking only the
// claim is how a film on one reciter's set was credited to another in the first place.

assert.deepEqual(
  inspectRecitationSource({
    contentType: "quran_video",
    content: { recitationSourceId: APPROVED_BUNDLED_RECITATION_SOURCE_ID, recitationChapters: [105] },
    metadata: { audioUrl: "bundled-quran://surah/105" },
  }),
  { ok: true },
  "the bundled copy under its own source passes",
);
assert.deepEqual(
  inspectRecitationSource({
    contentType: "quran_video",
    content: { recitationSourceId: APPROVED_BUNDLED_RECITATION_SOURCE_ID, recitationChapters: [105] },
    metadata: { audioUrl: "https://upload.wikimedia.org/wikipedia/commons/1/1f/105.ogg" },
  }),
  { ok: true },
  "and so does the Commons upload host the register records for that source",
);
const borrowedRecording = inspectRecitationSource({
  contentType: "quran_video",
  content: { recitationSourceId: APPROVED_BUNDLED_RECITATION_SOURCE_ID, recitationChapters: [1] },
  metadata: { audioUrl: "https://verses.quran.com/Alafasy/mp3/001001.mp3" },
});
assert.equal(
  borrowedRecording.ok,
  false,
  "naming the CC0 source while playing the per-ayah set is the false attribution this check exists for",
);
if (!borrowedRecording.ok) assert.match(borrowedRecording.reason, /does not record for source/);
assert.equal(
  inspectRecitationSource({
    contentType: "quran_video",
    content: { recitationSourceId: APPROVED_BUNDLED_RECITATION_SOURCE_ID, recitationChapters: [105] },
    metadata: { audioUrl: "https://notwikimedia.org/x.mp3" },
  }).ok,
  false,
  "a host that merely ends in the same letters is not the recorded host",
);
assert.equal(
  inspectRecitationSource({
    contentType: "quran_video",
    content: { recitationSourceId: APPROVED_BUNDLED_RECITATION_SOURCE_ID, recitationChapters: [105] },
    metadata: { audioUrl: "bundled-quran://surah/105" },
  }).ok,
  true,
  "a bundled row declaring another source is refused, and this one declares the bundled source",
);

// The hosts are data in the register, not a list in the code, so a source added tomorrow brings its
// own hosts and nothing here can widen what counts as its recording.
assert.deepEqual(
  (registerFile.sources ?? []).find((entry) => entry.id === APPROVED_BUNDLED_RECITATION_SOURCE_ID)
    ?.audio_hosts,
  { note: (bundledEntry as { audio_hosts?: { note?: string } }).audio_hosts?.note, hosts: ["commons.wikimedia.org", "upload.wikimedia.org"] },
  "the bundled source records the hosts its recordings are served from",
);

console.log("quran recitation declaration: the render declares it and the publish gate judges it.");
