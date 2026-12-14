/**
 * The repair names the reciter wherever the row can supply one.
 *
 * A dry run on 2026-12-13 reported 53 published videos it would rewrite and no reciter field on
 * any of them, because the job read one field, `metadata.reciter`, that no published row has.
 * The answer was in each row's own audio URL the whole time. These cases hold the order of
 * evidence, and that a row with no evidence is counted as unnamed rather than as a success.
 */
import assert from "node:assert/strict";
import { reciterCodeForRow } from "../jobs/repair-quran-credit-descriptions";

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

console.log("repair-quran-credit-reciter: all cases pass");
