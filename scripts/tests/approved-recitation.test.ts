// Only an approved recitation may reach a render, and the approval is a licence record rather
// than a list of hosts. Alafasy is the reason this file exists: his performance is not covered
// by the Quran Foundation terms, his claimant has already blocked one film and claimed another,
// and every check that read a reciterCode column said the films were fine.
import assert from "node:assert/strict";

import {
  APPROVED_PER_AYAH_RECITATIONS,
  QURAN_FOUNDATION_ABDULBASET,
  approvedAyahAudioUrl,
  approvedAyahFileName,
  approvedPerAyahRecitationFor,
  approvedRecitationCredit,
  approvedReciterCodeForUrl,
  isApprovedAyahAudioUrl,
} from "../../src/features/videos/services/approved-recitation";
import {
  resolveQuranVideoReciter,
  writableQuranReciterSource,
} from "../../src/features/videos/services/quran-reciter";

// The file name shape the source uses: surah then ayah, both three digits.
assert.equal(approvedAyahFileName(2, 7), "002007.mp3");
assert.equal(approvedAyahFileName(17, 104), "017104.mp3");
assert.equal(approvedAyahFileName(114, 6), "114006.mp3");

// The URL is built from the register entry, not from a row.
const url = approvedAyahAudioUrl(2, 7, "AbdulBasetMurattal");
assert.equal(url, "https://verses.quran.com/AbdulBaset/Murattal/mp3/002007.mp3");
assert.equal(approvedReciterCodeForUrl(url), "AbdulBasetMurattal");

// Anything that is not an approved recitation gets null, which the caller must treat as a refusal.
for (const refused of ["Alafasy", "MinshawiMurattal", "Sudais", "AaqibAzeez", "", null, undefined, "abdulbasetmurattal"]) {
  assert.equal(approvedAyahAudioUrl(2, 7, refused), null, `${String(refused)} is not an approved per-ayah source`);
}
assert.equal(approvedAyahAudioUrl(0, 1, "AbdulBasetMurattal"), null);
assert.equal(approvedAyahAudioUrl(115, 1, "AbdulBasetMurattal"), null);
assert.equal(approvedAyahAudioUrl(2, 0, "AbdulBasetMurattal"), null);

// The URL check is the fetch-time guard, so it has to be strict about everything but the path.
assert.equal(isApprovedAyahAudioUrl(url), true);
for (const rejected of [
  "http://verses.quran.com/AbdulBaset/Murattal/mp3/002007.mp3",
  "https://verses.quran.com/Alafasy/mp3/002007.mp3",
  "https://mirrors.quranicaudio.com/everyayah/Husary_64kbps/002007.mp3",
  "https://verses.quran.com.evil.example/AbdulBaset/Murattal/mp3/002007.mp3",
  "https://verses.quran.com/AbdulBaset/Murattal/mp3/002007.mp3?redirect=1",
  "https://user:pass@verses.quran.com/AbdulBaset/Murattal/mp3/002007.mp3",
  "not a url",
  "",
  null,
]) {
  assert.equal(isApprovedAyahAudioUrl(rejected), false, `${String(rejected)} must be refused at fetch time`);
}

// The credit is part of the licence: the Foundation and the reciter, wherever the audio plays.
const credit = approvedRecitationCredit("AbdulBasetMurattal");
assert.match(credit, /Quran Foundation/);
assert.match(credit, /عبد الباسط/);
assert.equal(approvedRecitationCredit("Alafasy"), "");

// The source the row is stamped with has to be writable, and the legacy CDN values must not be.
const abdulBaset = resolveQuranVideoReciter("AbdulBasetMurattal");
assert.equal(abdulBaset.source, "quranfoundation-verses");
assert.equal(writableQuranReciterSource(abdulBaset), "quranfoundation-verses");
assert.throws(
  () => writableQuranReciterSource(resolveQuranVideoReciter("Alafasy")),
  /Refusing to write reciter source/,
  "a legacy CDN reciter must never be stamped on a new row",
);

// The register has one per-ayah entry, and it is the Foundation's AbdulBaset set.
assert.equal(APPROVED_PER_AYAH_RECITATIONS.length, 1);
assert.equal(approvedPerAyahRecitationFor("AbdulBasetMurattal")?.id, QURAN_FOUNDATION_ABDULBASET.id);

console.log("approved recitation: one licensed per-ayah source, and everything else refused");
