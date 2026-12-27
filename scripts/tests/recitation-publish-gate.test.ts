import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  APPROVED_RECITATION_SOURCE_IDS,
  checkFilmRecitation,
  inspectRecitationSource,
  isFilmContentType,
  recitationSidecarUrl,
} from "../../src/features/videos/services/recitation-approval";

// The list the module reads is the file the builder gate reads. If someone adds a source to one
// and not the other, the two gates disagree about what is allowed, which is worse than one gate.
const fileSources = JSON.parse(
  readFileSync("scripts/clay-series/recitation/approved-sources.json", "utf8"),
) as { sources?: Array<{ id?: string }> };
const fileIds = (fileSources.sources ?? [])
  .map((entry) => entry.id)
  .filter((id): id is string => typeof id === "string" && id.length > 0)
  .sort();
assert.deepEqual(
  [...APPROVED_RECITATION_SOURCE_IDS].sort(),
  fileIds,
  "the publish gate must read the same approved list the builder gate reads",
);
assert.ok(
  fileIds.includes("aqib-azeez-cc0"),
  "the approved list carries the source the rights record names, with that exact id",
);

// A film that names an approved source may publish, and one that names anything else may not.
assert.deepEqual(
  inspectRecitationSource({
    contentType: "clay_video",
    content: { recitationSourceId: "aqib-azeez-cc0", recitationChapters: [1, 2, 71] },
  }),
  { ok: true },
  "a film on an approved source, inside the band, passes",
);

// The source id is half the question: the chapters are the other half.
assert.deepEqual(
  inspectRecitationSource({
    contentType: "clay_video",
    content: { recitationSourceId: "aqib-azeez-cc0", recitationChapters: [71, 11] },
  }),
  {
    ok: false,
    reason:
      "the film recites chapter 11, which source 'aqib-azeez-cc0' is not approved for " +
      "(usable: 1-2, 4-7, 33-66, 68-114)",
  },
  "a film naming an approved source while reciting an excluded chapter must be refused",
);
assert.equal(
  inspectRecitationSource({
    contentType: "clay_video",
    content: { recitationSourceId: "aqib-azeez-cc0" },
  }).ok,
  false,
  "an approved source with no chapter list is cannot-tell, and cannot-tell refuses",
);

// The refusal has to say where each piece was found. The shape that cost three lanes twenty
// minutes: the source id on the row's content, the chapters on its metadata. It stays refused -
// merging them would attach another recording's chapters to this one - but the message names the
// split so an operator can see it without reading this file.
const split = inspectRecitationSource({
  contentType: "clay_video",
  content: { recitationSourceId: "aqib-azeez-cc0" },
  metadata: { recitationChapters: [71] },
});
assert.equal(split.ok, false, "chapters on a different object from the source id still refuse");
assert.ok(
  !split.ok && split.reason.includes("the source id was read from content"),
  "the refusal names the object the source id came from",
);
assert.ok(
  !split.ok && split.reason.includes("metadata: no recitationSourceId; recitationChapters [71]"),
  "the refusal prints the chapters it could see, and where",
);
assert.ok(
  !split.ok && split.reason.includes('content: recitationSourceId "aqib-azeez-cc0"; no recitationChapters'),
  "the refusal prints what the winning object carried",
);

assert.equal(
  inspectRecitationSource({
    contentType: "clay_video",
    content: { recitationSourceId: "aqib-azeez-cc0", recitationChapters: [115] },
  }).ok,
  false,
  "a chapter that is not a surah number is refused",
);
assert.deepEqual(
  inspectRecitationSource({ contentType: "clay_video", content: { recitationSourceId: "not-approved" } }),
  {
    ok: false,
    reason:
      "the film's recitation source 'not-approved' is not in the approved list " +
      "(scripts/clay-series/recitation/approved-sources.json)",
  },
  "a source that is not on the list must be refused, naming the id",
);

// The failure that shipped two blocked episodes: a film that says nothing about its recitation.
const silent = inspectRecitationSource({
  contentType: "clay_video",
  content: { handmadeFilm: true, sourceType: "clay" },
});
assert.equal(silent.ok, false, "a film that declares no recitation source must be refused");
assert.match(
  silent.ok === false ? silent.reason : "",
  /declares no recitation source/,
  "the refusal must say why, not just that it refused",
);
assert.equal(
  inspectRecitationSource({ contentType: "clay_video", content: null }).ok,
  false,
  "a film with no content snapshot at all is cannot-tell, and cannot-tell refuses",
);

// A film that genuinely carries no recitation says so, and that is an answer.
assert.deepEqual(
  inspectRecitationSource({ contentType: "clay_video", content: { hasRecitation: false } }),
  { ok: true },
  "a film that declares it carries no recitation may publish",
);

// Every other content type is untouched: this gate is about films we assemble ourselves.
for (const contentType of ["hadith_video", "dua_video", "article"]) {
  assert.deepEqual(
    inspectRecitationSource({ contentType, content: {} }),
    { ok: true },
    contentType + " must not be caught by the film recitation gate",
  );
}

assert.equal(isFilmContentType("clay_video"), true);
assert.equal(isFilmContentType("clay_video "), true, "content types are compared trimmed");
assert.equal(isFilmContentType(null), false);

// quran_video used to be listed here as "keeps its own approval". It did not: the check on that path
// is a host check in quran-credit.ts, which asks whether a recording came from somewhere we recognise
// rather than whether a licence covers it. Every bundled surah published on that alone.
assert.equal(isFilmContentType("quran_video"), true, "the quran films are ours to assemble, so the gate covers them");
assert.equal(isFilmContentType("quran_video "), true, "and compared trimmed like the others");

// The quran case, through the same function: an approved source inside its band passes, and the
// chapter band is the half that catches a film reciting what the reciter excluded.
assert.deepEqual(
  inspectRecitationSource({
    contentType: "quran_video",
    content: { recitationSourceId: "aqib-azeez-cc0", recitationChapters: [105] },
  }),
  { ok: true },
  "a quran film on the bundled CC0 set, on a chapter the register covers, publishes",
);
assert.equal(
  inspectRecitationSource({
    contentType: "quran_video",
    content: { recitationSourceId: "aqib-azeez-cc0", recitationChapters: [21] },
  }).ok,
  false,
  "chapter 21 is excluded for tajweed and the quran path must refuse it like any other film",
);
assert.equal(
  inspectRecitationSource({ contentType: "quran_video", content: {} }).ok,
  false,
  "a quran film that declares nothing is refused: silence is what let the last films through",
);
assert.equal(
  inspectRecitationSource({
    contentType: "quran_video",
    content: { recitationSourceId: "aqib-azeez-cc0" },
  }).ok,
  false,
  "and a quran film that names a source without its chapters cannot have its band checked",
);

// A handmade film has no generation request behind it, so the row's own metadata is the only
// place its declaration can live. The gate must read it there.
assert.deepEqual(
  inspectRecitationSource({
    contentType: "clay_video",
    content: null,
    metadata: { recitationSourceId: "aqib-azeez-cc0", recitationChapters: [71] },
  }),
  { ok: true },
  "a handmade row that carries the declaration on its own metadata passes",
);
assert.equal(
  inspectRecitationSource({
    contentType: "clay_video",
    content: null,
    metadata: { recitationSourceId: "aqib-azeez-cc0", recitationChapters: [11] },
  }).ok,
  false,
  "the metadata path is held to the same band as the request path",
);

// Exercise the actual fetch-and-hash path, including the v2-row case: a request exists but has
// no recitation declaration. The exact same URL then serves replacement bytes.
const storageUrl = "https://example.supabase.co";
const videoUrl = storageUrl + "/storage/v1/object/public/videos/clay-series/film.mp4";
const sidecarUrl = storageUrl + "/storage/v1/object/public/public-assets/clay-series/film.recitation.json";
assert.equal(recitationSidecarUrl(videoUrl + "?v=1#t=1", storageUrl), sidecarUrl);
assert.equal(recitationSidecarUrl(videoUrl, "https://other.example"), null);
assert.equal(recitationSidecarUrl(storageUrl + "/not-storage/film.mp4", storageUrl), null);
assert.equal(recitationSidecarUrl(null, storageUrl), null);
const input = { contentType: "clay_video", content: { handmadeFilm: true }, metadata: {}, videoUrl, storageUrl };
const original = "original film bytes";
const sha256 = createHash("sha256").update(original).digest("hex");
function mediaFetch(bytes: string, sidecar: object): typeof fetch {
  return async (url, init) => {
    assert.equal(init?.redirect, "error");
    if (url === sidecarUrl) return Response.json(sidecar);
    assert.equal(url, videoUrl);
    return new Response(bytes);
  };
}
const declaration = { source_id: "aqib-azeez-cc0", chapters: [71], sha256 };
assert.deepEqual(await checkFilmRecitation(input, mediaFetch(original, declaration)), { ok: true });
assert.deepEqual(await checkFilmRecitation(input, mediaFetch("replacement film bytes", declaration)), {
  ok: false, reason: "sidecar does not match this film",
});
assert.equal((await checkFilmRecitation(input, mediaFetch(original, { ...declaration, chapters: [11] }))).ok, false);
assert.equal((await checkFilmRecitation(input, mediaFetch(original, { ...declaration, sha256: undefined }))).ok, false);
assert.equal((await checkFilmRecitation({ ...input, videoUrl: videoUrl.replace("example", "other") }, async () => {
  assert.fail("do not fetch from a different host");
})).ok, false);
assert.match(JSON.stringify(await checkFilmRecitation(input, async () => Response.json({ code: "NoSuchKey" }, { status: 400 }))), /no recitation sidecar/);
assert.match(JSON.stringify(await checkFilmRecitation(input, async () => new Response(null, { status: 503 }))), /could not be read/);

// A missing sidecar and an empty row are different failures, and the reason has to say which.
const noSidecar = inspectRecitationSource({
  contentType: "clay_video",
  content: null,
  metadata: null,
  sidecar: null,
  sidecarUrl: "https://example/x.recitation.json",
});
assert.equal(noSidecar.ok, false);
assert.match(
  noSidecar.ok === false ? noSidecar.reason : "",
  /no recitation sidecar beside the film \(looked for https:\/\/example\/x\.recitation\.json\)/,
  "a missing sidecar must say the sidecar is missing, not that nothing was declared",
);
assert.match(
  noSidecar.ok === false ? noSidecar.reason : "",
  /if the recitation is one no approved source covers, no sidecar will make it publishable/,
  "a missing sidecar must also point at the recitation, so nobody builds a sidecar to fix a rights problem",
);

// The automation must put the declaration on the row it creates, or every automated film is held
// for declaring nothing.
const automation = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.match(
  automation,
  /recitationSourceId: typeof content\.recitationSourceId === "string"/,
  "the queue payload must carry the recitation source id",
);
assert.match(
  automation,
  /recitationChapters: Array\.isArray\(content\.recitationChapters\)/,
  "the queue payload must carry the chapters",
);

// Policy 2026-12-27: the owner removed the content gates, so the publish path no longer asks the
// recitation gate. The gate itself still refuses (pinned above); what this pins is that no hold on
// its verdict was left behind in the publisher.
const publishing = readFileSync("src/features/social/services/social-publishing.ts", "utf8");
assert.equal(
  publishing.includes("checkFilmRecitation("),
  false,
  "the publish path must not ask the recitation gate any more (policy 2026-12-27)",
);
assert.equal(
  publishing.includes("hasFilmRecitationApproval"),
  false,
  "and no hold on its verdict may remain",
);

console.log("recitation publish gate: ok");
