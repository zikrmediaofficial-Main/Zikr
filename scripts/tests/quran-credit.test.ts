import assert from "node:assert/strict";
import { describeMissingQuranCredit, isQuranContentType, repairQuranCredit } from "../../src/features/social/services/quran-credit";

const tanzil = "النص: Tanzil Quran Text (Uthmani) 1.1 — https://tanzil.net — CC BY 3.0";
const both = "التلاوة: Quran data provided by Quran Foundation (quran.com). القارئ: مشاري راشد العفاسي\n" + tanzil;

assert.equal(describeMissingQuranCredit(both, "quran_video"), null, "both credits pass");
assert.equal(
  describeMissingQuranCredit(
    "التلاوة: Quran data provided by Quran Foundation (quran.com). القارئ: مشاري راشد العفاسي",
    "quran_video",
  ),
  "caption does not credit Tanzil Quran Text (Uthmani) for the text, which CC BY 3.0 requires",
  "the recitation credits alone leave the TEXT unattributed, and the text is Tanzil's under CC BY 3.0",
);
assert.equal(
  describeMissingQuranCredit(
    "التلاوة: Quran data provided by Quran Foundation (quran.com). القارئ: مشاري راشد العفاسي\nالنص: تنزيل",
    "quran_video",
  ),
  null,
  "naming Tanzil in Arabic is the same attribution as naming it in Latin script",
);
assert.equal(
  describeMissingQuranCredit("التلاوة: Quran data provided by quran.com. القارئ: مشاري راشد العفاسي\n" + tanzil, "quran_video"),
  "caption does not credit Quran Foundation",
  "naming quran.com is the product name, not the party the terms name",
);
assert.equal(
  describeMissingQuranCredit("النص القرآني: quran.com", "quran_video"),
  "caption does not credit Quran Foundation",
);
assert.equal(
  describeMissingQuranCredit("التلاوة: Quran data provided by Quran Foundation (quran.com).\n" + tanzil, "quran_video"),
  "caption does not credit the reciter",
  "an organisation credit with no reciter is half the obligation",
);
assert.equal(describeMissingQuranCredit("", "quran_video"), "caption is empty");
assert.equal(
  describeMissingQuranCredit("المصدر: https://sunnah.com", "adhkar_video"),
  null,
  "adhkar, hadith and dua videos cite sunnah.com and are outside these terms",
);
assert.equal(isQuranContentType("quran_video"), true);
assert.equal(isQuranContentType("quran_video "), true);
assert.equal(isQuranContentType("QURAN_VIDEO"), false, "the content type is matched exactly, not loosely");

console.log("Quran credit guard: both credits required on quran_video rows, and nothing else checked.");
// --- the assertion the guard was missing: the name must be the audio's name ---

import { describeReciterMismatch, reciterCodeFromAudioUrl } from "../../src/features/social/services/quran-credit";

const alafasyAudio = "https://verses.quran.com/Alafasy/mp3/001001.mp3";
const abdulBasetAudio = "https://verses.quran.com/AbdulBaset/Murattal/mp3/002005.mp3";

assert.equal(reciterCodeFromAudioUrl(alafasyAudio), "Alafasy");
assert.equal(reciterCodeFromAudioUrl(abdulBasetAudio), "AbdulBasetMurattal", "the catalogue code, not the first path segment");
assert.equal(
  reciterCodeFromAudioUrl("https://mirrors.quranicaudio.com/everyayah/Husary_64kbps/001001.mp3"),
  "Husary",
);
assert.equal(reciterCodeFromAudioUrl("https://cdn.example.com/Alafasy/mp3/001001.mp3"), null, "another host is not Quran Foundation audio");
assert.equal(reciterCodeFromAudioUrl(null), null);

const alafasyCaption =
  "التلاوة: Quran data provided by Quran Foundation (quran.com). القارئ: مشاري راشد العفاسي\n" + tanzil;

assert.equal(
  describeReciterMismatch({ caption: alafasyCaption, audioUrls: [alafasyAudio], metadataReciter: "Alafasy" }),
  null,
  "the caption names the reciter the audio plays",
);
assert.equal(
  describeReciterMismatch({ caption: alafasyCaption, audioUrls: [abdulBasetAudio], metadataReciter: "Alafasy" }),
  "the caption does not name the reciter on the audio (عبد الباسط عبد الصمد (مرتل))",
  "a caption naming Alafasy over AbdulBaset audio is the defect this exists to catch",
);
assert.equal(
  describeReciterMismatch({ caption: alafasyCaption, audioUrls: [alafasyAudio], metadataReciter: "AbdulBasetMurattal" }),
  'the row says reciter "AbdulBasetMurattal" but the audio is Alafasy',
  "the row's own code must agree with the audio too, which catches the fifteen at build time",
);
assert.equal(
  describeReciterMismatch({ caption: alafasyCaption, audioUrls: [] }),
  "the audio URL names no known Quran Foundation host, so the credit cannot be tied to the audio",
);
assert.equal(
  describeReciterMismatch({ caption: alafasyCaption, audioUrls: [alafasyAudio, abdulBasetAudio] }),
  "the audio URLs name more than one reciter (Alafasy, AbdulBasetMurattal)",
);
assert.equal(
  describeReciterMismatch({
    caption: "النص والتلاوة: Quran data provided by Quran Foundation (quran.com). القارئ: مشاري العفاسي",
    audioUrls: [alafasyAudio],
  }),
  "the caption does not name the reciter on the audio (مشاري راشد العفاسي)",
  "a short form holds the row rather than passing it: a hold is visible, a wrong name is not",
);

// --- the repair: fix what the row can answer, escalate what it cannot ---

import { readFileSync } from "node:fs";
import { repairQuranCredit } from "../../src/features/social/services/quran-credit";

const canonical = `تدبر في الآية\n\n${alafasyCaption}`;

assert.deepEqual(
  repairQuranCredit({ caption: canonical, audioUrls: [alafasyAudio], metadataReciter: "Alafasy" }),
  { status: "ok", caption: canonical },
  "a row that is already right is left alone",
);

// A row that credits the recitation and the organisation but not the TEXT is repaired, not passed:
// every published quran film before 2026-12-18 is in this state, because the text credit did not exist.
const noTextCredit = repairQuranCredit({
  caption:
    "تدبر في الآية\n\nالنص والتلاوة: Quran data provided by Quran Foundation (quran.com). القارئ: مشاري راشد العفاسي",
  audioUrls: [alafasyAudio],
  metadataReciter: "Alafasy",
});
assert.equal(noTextCredit.status, "repaired", "the text credit is added to a row that was missing it");
if (noTextCredit.status === "repaired") {
  assert.match(noTextCredit.caption, /Tanzil/, "the repair names the source of the text");
  assert.match(noTextCredit.caption, /CC BY 3\.0/, "and the licence");
  assert.ok(noTextCredit.caption.startsWith("تدبر في الآية"), "the video's own text is untouched");
  assert.ok(noTextCredit.reason.includes("Tanzil"), "and the reason says what was missing");
}

// A bundled film's audio is not Quran Foundation's, so the recitation half of the guard has nothing to
// compare against - but the text it renders is Tanzil's under CC BY 3.0, and that obligation does not
// depend on who recorded the audio. This is the path the factory's own films take.
const bundled = repairQuranCredit({
  caption: "سورة قريش، الآيات ١-٤\n\nالتلاوة: عاقب عزيز — CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/)",
  audioUrls: ["bundled-quran://surah/106"],
  metadataReciter: null,
});
assert.equal(bundled.status, "repaired", "a bundled film missing the text credit is repaired, not waved through");
if (bundled.status === "repaired") {
  assert.match(bundled.caption, /Tanzil/, "the text credit is added");
  assert.match(bundled.caption, /عاقب عزيز/, "the recitation credit the row already had is kept");
  assert.ok(!/Quran Foundation/.test(bundled.caption), "and no credit is invented for a party that is not on the recording");
  assert.ok(bundled.reason.includes("Tanzil"), "the reason names what was missing");
  // Repairing the repaired caption changes nothing.
  assert.equal(repairQuranCredit({ caption: bundled.caption, audioUrls: ["bundled-quran://surah/106"] }).status, "ok");
}

const wrongName = repairQuranCredit({
  caption:
    "تدبر في الآية\n\nالتلاوة: Quran data provided by Quran Foundation (quran.com). القارئ: عبد الباسط عبد الصمد (مرتل)\n" +
    tanzil,
  audioUrls: [alafasyAudio],
  metadataReciter: "AbdulBasetMurattal",
});
assert.equal(wrongName.status, "repaired");
if (wrongName.status === "repaired") {
  assert.ok(wrongName.caption.includes("القارئ: مشاري راشد العفاسي"), "the repair names the reciter the audio plays");
  assert.ok(!wrongName.caption.includes("عبد الباسط"), "and drops the name the audio does not support");
  assert.ok(wrongName.caption.startsWith("تدبر في الآية"), "the video's own text is untouched");
  assert.equal(wrongName.metadataReciter, "Alafasy", "the row's code is corrected to the audio's");
  assert.ok(
    wrongName.reason.includes("does not name the reciter on the audio"),
    `the reason records what was wrong, in words: ${wrongName.reason}`,
  );
  // A repair cannot accumulate: repairing the repaired caption changes nothing.
  assert.deepEqual(
    repairQuranCredit({ caption: wrongName.caption, audioUrls: [alafasyAudio], metadataReciter: "Alafasy" }),
    { status: "ok", caption: wrongName.caption },
  );
}

const noCredit = repairQuranCredit({ caption: "تدبر في الآية", audioUrls: [alafasyAudio] });
assert.equal(noCredit.status, "repaired", "a caption with no credit at all is repaired, not held");
if (noCredit.status === "repaired") {
  assert.equal(noCredit.caption, `تدبر في الآية\n\n${alafasyCaption}`);
}

assert.equal(
  repairQuranCredit({ caption: alafasyCaption, audioUrls: [null] }).status,
  "ok",
  "a row with no recorded audio URL publishes unchanged: holding it would stop the pipeline on a caption nobody has shown to be wrong",
);
const uncovered = repairQuranCredit({
  caption: alafasyCaption,
  audioUrls: ["https://cdn.example.com/Alafasy/mp3/001001.mp3"],
});
assert.equal(uncovered.status, "ok", "and so does a row whose URL is off-registry, for the same reason");
if (uncovered.status === "ok") {
  assert.ok(uncovered.unverified?.includes("no Quran Foundation audio URL"), "the gap is recorded rather than silent");
}
assert.equal(
  repairQuranCredit({ caption: alafasyCaption, audioUrls: [alafasyAudio, abdulBasetAudio] }).status,
  "escalate",
  "a row that mixes two reciters is a data problem, not a caption problem",
);

// The order inside the publish path is the whole design: repair runs before any hold. If a
// repairable row throws first, every quran slot stops on a caption the pipeline could have fixed.
const publishing = readFileSync("src/features/social/services/social-publishing.ts", "utf8");
const youtubeSection = publishing.slice(publishing.indexOf("async function publishYoutubeItem"));
const repairAt = youtubeSection.indexOf("repairQuranCredit({");
const captionAt = youtubeSection.indexOf("const caption = withPublicUrl(");
const throwAt = youtubeSection.indexOf("Quran credit escalated");
assert.ok(repairAt > -1 && captionAt > -1 && throwAt > -1, "the publish path carries the repair, the caption and the escalation");
assert.ok(repairAt < captionAt, "the repair runs before the caption is built from the body");
assert.ok(repairAt < throwAt, "and before anything can hold the row");

// --- the preflight: never spend a slot on a row that would waste it ---

import { preflightSlot } from "../../src/features/social/services/quran-credit";

assert.deepEqual(
  preflightSlot({ contentType: "quran_video", audioUrls: [alafasyAudio], sourceHash: "aaa", lastPublishedSourceHash: "bbb" }),
  { status: "publish" },
  "the default is publish: a held slot is a stopped publish",
);
assert.deepEqual(
  preflightSlot({ contentType: "quran_video", audioUrls: [alafasyAudio] }),
  { status: "publish" },
  "a row with no hashes publishes: the check reports nothing rather than guessing",
);
assert.deepEqual(
  preflightSlot({ contentType: "quran_video", audioUrls: [alafasyAudio], sourceHash: "same", lastPublishedSourceHash: "same" }),
  {
    status: "defer",
    kind: "render_unchanged",
    reason: "the rendered file is unchanged from the last publish of this source (same)",
  },
  "the same source rendered again is the repeat that went out three times on 2026-12-12",
);
assert.equal(
  preflightSlot({ contentType: "quran_video", audioUrls: ["https://cdn.example.com/x.mp3"] }).status,
  "defer",
  "quran audio on an uncovered host defers the slot rather than spending it on a render that must be redone",
);
const uncoveredAudio = preflightSlot({ contentType: "quran_video", audioUrls: ["https://cdn.example.com/x.mp3"] });
assert.equal(
  uncoveredAudio.status === "defer" ? uncoveredAudio.kind : "published",
  "audio_needs_refetch",
  "an uncovered host still defers for the audio reason: widening the covered list must not turn this into a pass",
);
assert.deepEqual(
  preflightSlot({ contentType: "quran_video", audioUrls: ["bundled-quran://surah/103"] }),
  { status: "publish" },
  "a bundled asset publishes: it was bundled from Wikimedia Commons under CC0 and the row carries the reciter and the licence",
);
assert.deepEqual(
  preflightSlot({ contentType: "quran_video", audioUrls: ["https://upload.wikimedia.org/wikipedia/commons/1/1f/Example.ogg"] }),
  { status: "publish" },
  "and so does the Wikimedia Commons host the bundle was fetched from",
);
assert.deepEqual(
  preflightSlot({ contentType: "quran_video", audioUrls: ["bundled-quran://surah/103", "https://cdn.example.com/x.mp3"] }),
  { status: "publish" },
  "one covered source among the row's audio is enough: the credit can be built from it",
);
assert.equal(
  preflightSlot({ contentType: "quran_video", audioUrls: ["https://notwikimedia.org/x.mp3"] }).status,
  "defer",
  "a host that merely ends in the same letters as a covered one is still uncovered",
);
assert.deepEqual(
  preflightSlot({ contentType: "quran_video", audioUrls: [null] }),
  { status: "publish" },
  "a quran row that records no audio URL publishes: deferring it would stop every slot queued before the row carried one",
);
assert.deepEqual(
  preflightSlot({ contentType: "adhkar_video", audioUrls: ["https://cdn.example.com/x.mp3"] }),
  { status: "publish" },
  "a non-Quran row is not held over its audio host",
);

// A row whose audio provenance cannot be resolved still carries the combined line, «النص والتلاوة: Quran
// data provided by Quran Foundation (quran.com)»: one sentence, two claims, one false. It is split, not
// deleted - the recitation claim survives word for word and the text claim becomes Tanzil's line - and
// the source citation stays, because it is true and a reader can use it.
const combinedOnly = repairQuranCredit({
  caption:
    "آية اليوم — الرعد 13:10\n\nالمصدر: https://quran.com/13/10\n\nالنص والتلاوة: Quran data provided by Quran Foundation (quran.com).",
  audioUrls: [],
});
assert.equal(combinedOnly.status, "repaired");
assert.match(combinedOnly.caption, /^التلاوة: Quran data provided by Quran Foundation \(quran\.com\)\.$/mu);
assert.doesNotMatch(combinedOnly.caption, /النص والتلاوة/);
assert.match(combinedOnly.caption, /^النص: Tanzil Quran Text \(Uthmani\) 1\.1/mu);
assert.match(combinedOnly.caption, /^المصدر: https:\/\/quran\.com\/13\/10$/mu, "the source citation is kept");

// A Quran Foundation recording keeps its recitation claim and its citation; only the text line changes.
const foundationRow = repairQuranCredit({
  caption: "آية اليوم — الإسراء 17:75\n\nالنص والتلاوة: Quran data provided by Quran Foundation (quran.com). القارئ: مشاري راشد العفاسي.\n\nالمصدر: https://quran.com/17/75",
  audioUrls: ["https://verses.quran.com/Alafasy/mp3/017075.mp3"],
});
assert.equal(foundationRow.status, "repaired");
assert.match(foundationRow.caption, /القارئ: مشاري راشد العفاسي/);
assert.match(foundationRow.caption, /^المصدر: https:\/\/quran\.com\/17\/75$/mu, "the source citation is kept");
