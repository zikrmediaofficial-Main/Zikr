import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  APPROVED_RECITATION_SOURCE_IDS,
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

// Every other content type is untouched: this gate is about films we assemble ourselves, and the
// licensed recitation path keeps its own approval.
for (const contentType of ["quran_video", "hadith_video", "dua_video", "article"]) {
  assert.deepEqual(
    inspectRecitationSource({ contentType, content: {} }),
    { ok: true },
    contentType + " must not be caught by the film recitation gate",
  );
}

assert.equal(isFilmContentType("clay_video"), true);
assert.equal(isFilmContentType("clay_video "), true, "content types are compared trimmed");
assert.equal(isFilmContentType("quran_video"), false);
assert.equal(isFilmContentType(null), false);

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

// The third path: the sidecar beside the film, which is how a handmade row declares itself.
assert.equal(
  recitationSidecarUrl("https://example.supabase.co/storage/v1/object/public/videos/clay-series/nuh-v2.mp4"),
  "https://example.supabase.co/storage/v1/object/public/public-assets/clay-series/nuh-v2.recitation.json",
  "the film bucket refuses JSON, so the sidecar lives at the same path in public-assets",
);
assert.equal(
  recitationSidecarUrl("https://cdn.example.com/films/nuh-v2.mp4"),
  "https://cdn.example.com/films/nuh-v2.recitation.json",
  "a film served from anywhere else keeps the sidecar beside it",
);
assert.equal(
  recitationSidecarUrl("https://example.supabase.co/x/film.mp4?token=abc#t=1"),
  "https://example.supabase.co/x/film.recitation.json",
  "query strings and fragments do not change where the sidecar is",
);
assert.equal(recitationSidecarUrl("https://example.com/not-a-video"), null);
assert.equal(recitationSidecarUrl(null), null);

assert.deepEqual(
  inspectRecitationSource({
    contentType: "clay_video",
    content: null,
    metadata: null,
    sidecar: { source_id: "aqib-azeez-cc0", chapters: [71, 72] },
    sidecarUrl: "https://example/x.recitation.json",
  }),
  { ok: true },
  "a film whose sidecar names an approved source inside the band passes without anyone filling a field",
);
assert.equal(
  inspectRecitationSource({
    contentType: "clay_video",
    content: null,
    metadata: null,
    sidecar: { source_id: "aqib-azeez-cc0", chapters: [11] },
    sidecarUrl: "https://example/x.recitation.json",
  }).ok,
  false,
  "a sidecar is held to the same band as every other path",
);

// The sidecar is found by name, so it can outlive the film it was written for. The hash ties them.
const filmA = "a".repeat(64);
const filmB = "b".repeat(64);
assert.deepEqual(
  inspectRecitationSource({
    contentType: "clay_video",
    content: null,
    metadata: null,
    sidecar: { source_id: "aqib-azeez-cc0", chapters: [71], sha256: filmA },
    filmHashes: [filmA],
  }),
  { ok: true },
  "a sidecar whose hash matches the film the row vouches for passes",
);
const stale = inspectRecitationSource({
  contentType: "clay_video",
  content: null,
  metadata: null,
  sidecar: { source_id: "aqib-azeez-cc0", chapters: [71], sha256: filmB },
  filmHashes: [filmA],
});
assert.equal(stale.ok, false, "a sidecar from a different film must be refused");
assert.match(
  stale.ok === false ? stale.reason : "",
  /sidecar does not match this film/,
  "the stale-pair refusal must say the sidecar does not match, which is a different fix",
);
assert.match(
  inspectRecitationSource({
    contentType: "clay_video",
    content: null,
    metadata: null,
    sidecar: { source_id: "aqib-azeez-cc0", chapters: [71], sha256: filmA },
    filmHashes: [],
  }).ok === false ? "refused" : "",
  /refused/,
  "a sidecar hash with nothing to check it against is cannot-tell, and refuses",
);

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

// The gate has to be on the publish path, not only available to it.
const publishing = readFileSync("src/features/social/services/social-publishing.ts", "utf8");
assert.ok(
  publishing.includes("inspectRecitationSource("),
  "the queue selection must ask the recitation gate before approving a film",
);
assert.match(
  publishing,
  /if \(!recitation\.ok\) \{\s*console\.warn[\s\S]{0,160}continue;/,
  "a refused film must be held, not published with a warning",
);

console.log("recitation publish gate: ok");
