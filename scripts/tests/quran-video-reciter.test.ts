import assert from "node:assert/strict";
import {
  DEFAULT_QURAN_VIDEO_RECITER,
  QURAN_VIDEO_RECITERS,
  pickNextQuranReciter,
  quranAyahAudioUrl,
  quranReciterArabicNameForCode,
  quranVideoReciterLabel,
  quranReciterAttribution,
  quranReciterAuditTrail,
  resolveQuranVideoReciter,
} from "../../src/features/videos/services/quran-reciter";

assert.equal(resolveQuranVideoReciter(undefined).code, DEFAULT_QURAN_VIDEO_RECITER);
assert.equal(resolveQuranVideoReciter("nonsense").code, DEFAULT_QURAN_VIDEO_RECITER, "an unknown reciter falls back to the verified default");
assert.equal(resolveQuranVideoReciter("Sudais").nameAr, "عبد الرحمن السديس");
assert.equal(resolveQuranVideoReciter("Shuraym").code, "Shuraym");

assert.equal(
  quranAyahAudioUrl(resolveQuranVideoReciter("Alafasy"), 1, 1),
  "https://verses.quran.com/Alafasy/mp3/001001.mp3",
);
assert.equal(
  quranAyahAudioUrl(resolveQuranVideoReciter("Sudais"), 4, 10),
  "https://verses.quran.com/Sudais/mp3/004010.mp3",
);
assert.equal(
  quranAyahAudioUrl(resolveQuranVideoReciter("Shuraym"), 114, 6),
  "https://verses.quran.com/Shuraym/mp3/114006.mp3",
);
assert.throws(() => quranAyahAudioUrl(resolveQuranVideoReciter("Alafasy"), 115, 1));
assert.throws(() => quranAyahAudioUrl(resolveQuranVideoReciter("Alafasy"), 1, 0));

assert.equal(quranReciterAttribution(resolveQuranVideoReciter("Alafasy")), "تلاوة: مشاري راشد العفاسي");

// Database rows store the code in lower case; the label is an Arabic sentence and must
// never fall back to the slug when the code differs only in case.
assert.equal(quranReciterArabicNameForCode("alafasy"), "مشاري راشد العفاسي");
assert.equal(quranReciterArabicNameForCode("Alafasy"), "مشاري راشد العفاسي");
assert.equal(quranReciterArabicNameForCode("  HUSARY "), quranReciterArabicNameForCode("Husary"));
assert.equal(quranReciterArabicNameForCode("not-a-reciter"), null);
assert.equal(quranReciterArabicNameForCode(undefined), null);

// The label is an Arabic sentence and reaches the published caption; a reciter code
// must never appear in it, even when the database row has no Arabic name.
assert.equal(
  quranVideoReciterLabel({ configuredCode: "alafasy", databaseName: null, databaseCode: "alafasy" }),
  "تلاوة مشاري راشد العفاسي",
);
assert.ok(
  !quranVideoReciterLabel({ configuredCode: "alafasy", databaseName: null, databaseCode: "alafasy" }).includes("alafasy"),
  "The Arabic label must not contain the reciter code.",
);
assert.equal(
  quranVideoReciterLabel({ configuredCode: "custom-code", databaseName: "تلاوة مرتلة", databaseCode: "custom-code" }),
  "تلاوة مرتلة",
);
assert.equal(
  quranVideoReciterLabel({ configuredCode: "custom-code", databaseName: "some-slug", databaseCode: "custom-code" }),
  "تلاوة مرتلة",
);
assert.equal(
  quranVideoReciterLabel({ configuredCode: "custom-code", databaseName: "محمود خليل الحصري", databaseCode: "custom-code" }),
  "تلاوة محمود خليل الحصري",
);

// The verified registry: every entry is addressable per ayah and attributed.
assert.ok(QURAN_VIDEO_RECITERS.length >= 14, "the verified reciter list should cover the popular reciters");
assert.equal(new Set(QURAN_VIDEO_RECITERS.map((r) => r.code)).size, QURAN_VIDEO_RECITERS.length, "reciter codes are unique");
for (const reciter of QURAN_VIDEO_RECITERS) {
  assert.ok(reciter.nameAr.trim().length > 0);
  assert.ok(reciter.nameEn.trim().length > 0);
  if (reciter.source === "wikimedia-commons-bundled") {
    // The CC0 set is chapter-level and ships in the checkout, so its base is a scheme rather
    // than a host and no per-ayah URL can be built from it. Both halves are asserted: the
    // address it does have, and the ayah URL it must refuse.
    assert.equal(reciter.baseUrl, "bundled-quran://surah", `${reciter.code} must address the bundled chapter files`);
    assert.throws(() => quranAyahAudioUrl(reciter, 2, 255), /chapter files, not per-ayah/);
  } else {
    assert.ok(
      reciter.baseUrl.startsWith("https://verses.quran.com/") || reciter.baseUrl.startsWith("https://mirrors.quranicaudio.com/everyayah/"),
      `${reciter.code} must come from a verified per-ayah CDN`,
    );
    assert.equal(quranAyahAudioUrl(reciter, 2, 255).endsWith("/002255.mp3"), true);
  }
  assert.ok(quranReciterAuditTrail(reciter).includes(reciter.source));
}

// Rotation: consecutive Quran videos never repeat the same voice.
const codes: string[] = [];
let last: string | null = null;
for (let i = 0; i < QURAN_VIDEO_RECITERS.length * 2; i += 1) {
  const next = pickNextQuranReciter(last);
  codes.push(next.code);
  last = next.code;
}
assert.equal(new Set(codes.slice(0, QURAN_VIDEO_RECITERS.length)).size, QURAN_VIDEO_RECITERS.length, "a full cycle covers every reciter");
for (let i = 1; i < codes.length; i += 1) assert.notEqual(codes[i], codes[i - 1], "no back-to-back repeat");
assert.equal(pickNextQuranReciter(null).code, QURAN_VIDEO_RECITERS[0].code, "an empty history starts the rotation at the top");
assert.equal(pickNextQuranReciter("unknown-code").code, QURAN_VIDEO_RECITERS[0].code, "an unknown last reciter restarts cleanly");

console.log("quran video reciter contracts passed");
