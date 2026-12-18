/**
 * The repair names the reciter wherever the row can supply one.
 *
 * A dry run on 2026-12-13 reported 53 published videos it would rewrite and no reciter field on
 * any of them, because the job read one field, `metadata.reciter`, that no published row has.
 * The answer was in each row's own audio URL the whole time. These cases hold the order of
 * evidence, and that a row with no evidence is counted as unnamed rather than as a success.
 */
import assert from "node:assert/strict";
import { audioUrlsForRow, reciterCodeForRow } from "../jobs/repair-quran-credit-descriptions";
import { repairQuranCredit } from "../../src/features/social/services/quran-credit";

// 1. What the row declares wins.
assert.equal(reciterCodeForRow({ metadata: { reciter: "Alafasy" } }, { reciterAudioCode: "Ayyoub" }), "Alafasy");

// 2. Then the code recorded when the audio was fetched.
assert.equal(
  reciterCodeForRow({ metadata: {} }, { reciterAudioCode: "AbdulBasetMurattal", audioUrl: "https://verses.quran.com/Alafasy/mp3/002012.mp3" }),
  "AbdulBasetMurattal",
);

// 3. Then the code the row's own audio URL names - the population of 24 that had no code.
assert.equal(
  reciterCodeForRow({ metadata: null }, { audioUrl: "https://verses.quran.com/AbdulBaset/Murattal/mp3/002012.mp3" }),
  "AbdulBasetMurattal",
);
assert.equal(
  reciterCodeForRow({ metadata: null }, { audioUrl: "https://verses.quran.com/Alafasy/mp3/002012.mp3" }),
  "Alafasy",
);

// 4. No evidence at all resolves no name, and the caller counts it as unnamed.
assert.equal(reciterCodeForRow({ metadata: null }, null), null);
assert.equal(reciterCodeForRow({ metadata: {} }, {}), null);
assert.equal(reciterCodeForRow({ metadata: null }, { audioUrl: "https://example.invalid/other.mp3" }), null);

// 5. An empty declared string is not evidence.
assert.equal(reciterCodeForRow({ metadata: { reciter: "   " } }, { audioUrl: "https://verses.quran.com/Alafasy/mp3/002012.mp3" }), "Alafasy");

// 6. The recitation credit is decided by AUDIO PROVENANCE, not by a name field. A bundled chapter
// owes the CC0 attribution, and it must not be credited to Quran Foundation just because the row
// carries no reciter name.
const bundledProvenance = audioUrlsForRow({ metadata: { audioUrl: "bundled-quran://surah/103" } }, null);
assert.deepEqual(bundledProvenance, ["bundled-quran://surah/103"]);
const bundledRepair = repairQuranCredit({
  caption: "سورة العصر\n\nالنص والتلاوة: Quran data provided by Quran Foundation",
  audioUrls: bundledProvenance,
});
assert.equal(bundledRepair.status, "repaired");
assert.match(bundledRepair.caption, /CC0/);
assert.doesNotMatch(bundledRepair.caption, /Quran data provided by Quran Foundation/);

// 7. A Quran Foundation recording keeps its recitation credit, which was never the false half.
const foundationRepair = repairQuranCredit({
  caption: "سورة العصر",
  audioUrls: ["https://verses.quran.com/Alafasy/mp3/002012.mp3"],
});
assert.equal(foundationRepair.status, "repaired");
assert.doesNotMatch(foundationRepair.caption, /CC0/);

// 8. Provenance that cannot be resolved invents no recitation credit: the text credit is corrected,
// because the text is Tanzil's on every film, and the recitation half is left exactly as it stood.
const unresolved = repairQuranCredit({ caption: "سورة العصر", audioUrls: ["https://example.invalid/other.mp3"] });
assert.equal(unresolved.status, "repaired");
assert.match(unresolved.caption, /^النص: Tanzil Quran Text \(Uthmani\) 1\.1/mu);
assert.doesNotMatch(unresolved.caption, /التلاوة/, "no recitation credit is invented for audio it cannot identify");

console.log("repair-quran-credit-reciter: all cases pass");
