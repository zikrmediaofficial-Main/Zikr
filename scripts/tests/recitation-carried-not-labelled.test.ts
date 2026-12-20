import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  citesScripture,
  isRecitationAudioUrl,
  recitationSourceFromAudioUrls,
} from "../../src/features/videos/services/recitation-approval";
import { hasApprovedAudioSource } from "../../src/features/social/services/social-publishing";

// The recitation gate used to key on `request.category === "quran"` in three places. On 20 December a
// row carried a verse source, category "other" and TTS narration, and never entered the gate. These
// cases hold the two predicates that replace the label, and the dispatch rule that asks a film citing
// scripture to say whether it carries a recitation.

// 1. Recitation audio is recognised from the audio.
assert.equal(isRecitationAudioUrl("bundled-quran://surah/8"), true, "our own bundled scheme is recitation");
assert.equal(
  isRecitationAudioUrl("https://everyayah.com/data/Abdul_Basit_Murattal_192kbps/008007.mp3"),
  true,
  "a host the register records for an approved source is recitation",
);
assert.equal(
  isRecitationAudioUrl("https://download.quranicaudio.com/qdc/abdul_baset/murattal/8.mp3"),
  true,
  "the QF download host is recitation",
);
assert.equal(
  isRecitationAudioUrl("https://res.cloudinary.com/dcuveyab9/video/upload/v1/zikr/film.mp4"),
  false,
  "the finished film on Cloudinary is not the recitation file",
);
assert.equal(isRecitationAudioUrl(null), false);
assert.equal(isRecitationAudioUrl(""), false);

// 2. Scripture is recognised from the source, not from the category.
assert.equal(citesScripture({ sourceId: "quran:49:6" }), true, "a verse key is scripture");
assert.equal(citesScripture({ surahId: 8, ayahNumber: 7 }), true, "surah and ayah are scripture");
assert.equal(citesScripture({ category: "other" }), false, "a category alone says nothing about the source");
assert.equal(citesScripture({ sourceId: "hadith:bukhari:1" }), false, "a hadith reference is not a verse");

// 3. The render's classification is derived from the audio, and the old category-first branch is gone.
{
  const source = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
  assert.ok(
    source.includes("isRecitationAudioUrl(audioUrl)"),
    "the render classifies recitation audio from the URL",
  );
  const kindBlock = source.slice(source.indexOf("const audioSourceKind"), source.indexOf("const audioSourceKind") + 900);
  assert.ok(
    !/request\.category === "quran"\s*\?\s*"quran_ayah_cdn"/.test(kindBlock),
    "the classification no longer branches on the category first",
  );
  assert.ok(
    kindBlock.includes("audioIsRecitation"),
    "the classification reads the predicate rather than the label",
  );
}

// 4. Dispatch: a film that cites a verse and declares nothing is held; the same film is released the
// moment it says it carries no recitation, and a film with a recitation source is judged by the
// register as before.
{
  const item = { id: "57c0230e" } as never;
  const silent = { content: { sourceId: "quran:49:6" } } as never;
  assert.equal(
    hasApprovedAudioSource(item, silent),
    false,
    "a verse-citing row that declares nothing is held rather than published",
  );
  const declaredNone = { content: { sourceId: "quran:49:6", hasRecitation: false } } as never;
  assert.equal(hasApprovedAudioSource(item, declaredNone), true, "a film that says it carries no recitation passes");
  const covered = { content: { sourceId: "quran:49:6", recitationSourceId: "aqib-azeez-cc0", audioUrl: "bundled-quran://surah/49" } } as never;
  assert.equal(hasApprovedAudioSource(item, covered), true, "an approved source still passes on the register");
  const unapproved = { content: { sourceId: "quran:49:6", recitationSourceId: "not-approved", audioUrl: "bundled-quran://surah/49" } } as never;
  assert.equal(hasApprovedAudioSource(item, unapproved), false, "an unapproved source is still held");
}

console.log("recitation is judged by what the film carries, not by its category: ok");

// 5. Silence the audio can fill is filled. The 33 rows found on 20 December cited scripture and
// declared nothing while their audio named its own source: 4 bundled, 29 verses.quran.com. A rule
// that refused them would strand films that are live and correct, so the declaration is derived.
{
  const { inspectRecitationSource } = await import("../../src/features/videos/services/recitation-approval");
  const qf = inspectRecitationSource({
    contentType: "quran_video",
    content: { sourceId: "quran:49:6", surahId: 49, audioUrl: "https://verses.quran.com/AbdulBaset/Murattal/mp3/049006.mp3" },
  });
  assert.equal(qf.ok, true, "a row whose audio names its own approved source is not refused for silence");

  const bundled = inspectRecitationSource({
    contentType: "clay_video",
    content: { surahId: 105, audioUrl: "bundled-quran://surah/105" },
  });
  assert.equal(bundled.ok, true, "a bundled URL derives the bundled source and its chapter");

  const unknownHost = inspectRecitationSource({
    contentType: "quran_video",
    content: { sourceId: "quran:49:6", surahId: 49, audioUrl: "https://example.invalid/x.mp3" },
  });
  assert.equal(unknownHost.ok, false, "audio the register cannot name is not filled in from a guess");

  // A chapter-level file names its host but not its chapter, and the row carries no surah field:
  // the source is derivable and the chapter is not, so it stays cannot-tell rather than guessed.
  const noChapter = inspectRecitationSource({
    contentType: "quran_video",
    content: { audioUrl: "https://download.quranicaudio.com/qdc/abdul_baset/murattal/49.mp3" },
  });
  assert.equal(noChapter.ok, false, "a derived source with no chapter field is still cannot-tell");
  assert.ok(
    !noChapter.ok && noChapter.reason.includes("the source id was read from the row's audio URL"),
    "and the refusal says the source was derived rather than declared: " + (noChapter.ok ? "" : noChapter.reason),
  );
}

// 6. Where the URL names its chapter, the URL is the evidence. 049006.mp3 is 49:6, and a row that
// names the wrong surah field must not be approved on the weaker field.
{
  const { inspectRecitationSource, chaptersFromAudioUrls } = await import(
    "../../src/features/videos/services/recitation-approval"
  );
  assert.deepEqual(
    chaptersFromAudioUrls(["https://verses.quran.com/AbdulBaset/Murattal/mp3/049006.mp3"]),
    [49],
    "the per-ayah filename names the chapter",
  );
  assert.deepEqual(chaptersFromAudioUrls(["bundled-quran://surah/105"]), [105]);
  assert.equal(chaptersFromAudioUrls(["https://res.cloudinary.com/x.mp4"]), null);

  const wrongField = inspectRecitationSource({
    contentType: "quran_video",
    content: { surahId: 8, audioUrl: "https://verses.quran.com/AbdulBaset/Murattal/mp3/049006.mp3" },
  });
  assert.equal(wrongField.ok, false, "a chapter taken from a field that disagrees with the file is refused");
}

// The register's licence is the provider's, and a reciter is a path under it. On 2026-12-20 the gate
// keyed on the one path in the register's source_url and refused 29 live films playing Alafasy audio:
// it was reading how the provider addresses a file as if it were a statement about whose recitation
// may be used. These assertions hold both halves of the fix - a recorded reciter is admitted, an
// unrecorded one is refused, and a host the register never named is still refused.
assert.equal(
  recitationSourceFromAudioUrls(["https://verses.quran.com/Alafasy/mp3/002013.mp3"]),
  "quran-foundation-abdulbaset-murattal",
  "a reciter the register records resolves to the provider that licenses it",
);
assert.equal(
  recitationSourceFromAudioUrls(["https://verses.quran.com/AbdulBaset/Murattal/mp3/002013.mp3"]),
  "quran-foundation-abdulbaset-murattal",
  "the reciter the register recorded first still resolves",
);
assert.equal(
  recitationSourceFromAudioUrls(["https://verses.quran.com/Ghamdi/mp3/002013.mp3"]),
  null,
  "a reciter no entry records is still refused: the path is the secondary assertion, not decoration",
);
assert.equal(
  recitationSourceFromAudioUrls(["https://example.invalid/Alafasy/mp3/002013.mp3"]),
  null,
  "a host the register never named is refused, whatever path it serves",
);

// 7. The dispatch check reads the register's own host list. On 20 December the publish-side judge
// approved a row playing everyayah.com while assertApprovedAudioSource refused the same row, because
// it derived one allowed host from source_url and the QF entry names four hosts and one source_url.
{
  const { assertApprovedAudioSource } = await import("../../src/features/media/services/video-audio-source");
  const qf = "quran-foundation-abdulbaset-murattal";
  for (const host of ["verses.quran.com", "everyayah.com", "download.quranicaudio.com"]) {
    assert.equal(
      assertApprovedAudioSource({ sourceId: qf, urls: ["https://" + host + "/Abdul_Basit_Murattal_192kbps/008007.mp3"] }).ok,
      true,
      "a host the register records for the source is accepted: " + host,
    );
  }
  const unknown = assertApprovedAudioSource({ sourceId: qf, urls: ["https://example.invalid/008007.mp3"] });
  assert.equal(unknown.ok, false, "a host the register does not record is refused");
  assert.ok(
    !unknown.ok && unknown.reason.includes("example.invalid") && unknown.reason.includes("hosts the register records:"),
    "and the refusal names the host and the hosts that were recorded: " + (unknown.ok ? "" : unknown.reason),
  );
  const bundled = assertApprovedAudioSource({ sourceId: "aqib-azeez-cc0", urls: ["bundled-quran://surah/62"] });
  assert.equal(bundled.ok, true, "our own bundled copy is still accepted without a host check");
}

// 8. The auto-approval wiring passes a source id, not a host. reciterSource is typed as a host, and a
// host passed as a source id was refused as "not in the rights register" for its spelling.
{
  const { resolveDeclaredAudioSourceId } = await import("../../src/features/videos/services/video-auto-approval-wiring");
  assert.equal(
    resolveDeclaredAudioSourceId({ reciterSource: "verses.quran.com" }),
    "quran-foundation-abdulbaset-murattal",
    "a host resolves to the entry that records it",
  );
  assert.equal(
    resolveDeclaredAudioSourceId({ reciterSource: "wikimedia-commons-bundled" }),
    "aqib-azeez-cc0",
    "an older spelling resolves through the aliases",
  );
  assert.equal(
    resolveDeclaredAudioSourceId({ audioSourceId: "quran-foundation-abdulbaset-murattal", reciterSource: "verses.quran.com" }),
    "quran-foundation-abdulbaset-murattal",
    "the id wins when the row carries one",
  );
  assert.equal(
    resolveDeclaredAudioSourceId({ reciterSource: "example.invalid" }),
    "example.invalid",
    "a host no entry records is passed through unchanged so the refusal names it",
  );
}
